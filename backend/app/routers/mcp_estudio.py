"""Servidor MCP `hsos-estudio-cora`: a Cora edita vídeo (#2801).

Molde do `mcp_recado`: HMAC de `"estudio:" + id` na URL, `GUARDRAILS_API_TOKEN`
no cabeçalho, quem pede sai do crachá do turno.

⚠️ **O motor não sabe de quem é cada projeto.** Quem separa uma pessoa da outra
é esta rota, e só ela:
- ação só da lista `ACOES_DA_CORA`; campo só do esquema (o motor tem campos
  internos que pulam etapa ou se passam pela tela);
- toda ação sobre projeto confere `estudio_pode_ver` antes, com a mesma recusa
  para "não é seu" e "não existe";
- projeto novo ganha id e dono aqui, antes de o motor saber dele;
- turno que o próprio motor abriu (`hsos-estudio-`) vale só para o projeto dele
  e só em `ACOES_AUTOMATICAS`: não gasta, não apaga e não aprova pela pessoa;
- mídia: anexo que a pessoa alcança, ou link https de fora. Caminho de arquivo,
  nunca.
"""
from __future__ import annotations

import copy
import hmac
import json
import logging
import re
from datetime import datetime, timezone
from ipaddress import ip_address
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse

from app import anexos as ax
from app import armazenamento as arm
from app.database import sessao
from app.dependencies import normalizar_agent_id
from app.estudio import guias, servico, turnos
from app.estudio.catalogo import aparar
from app.estudio.acesso import novo_id, pode_usar, pode_ver, projeto_valido
from app.integracoes import exige_segredo, ler_segredo
from app.routers.anexos import buscar_anexo, membro_do_canal
from app.routers.mcp_anexos import assinatura_do_agente
from app.routers.mcp_email import _Recusa as RecusaDoCracha
from app.routers.mcp_email import ler_cracha
from app.routers.mcp_recado import SQL_RUN_DA_PESSOA

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/mcp", tags=["mcp"])

_PROTOCOLO = "2024-11-05"
FERRAMENTA = "editar_video"
GUIA = "guia_de_edicao"
# Um passo do motor (revisar, olhar) pode levar mais de um minuto. A entrada no
# gateway tem `requestTimeoutMs` acima disto.
ESPERA_S = 110
VALIDADE_DO_ANEXO_S = 4 * 3600

ACOES_DA_CORA = frozenset({
    "listar", "catalogo", "novo", "estado", "parar", "ler", "momentos", "montar", "revisar", "examinar",
    "operar", "legenda", "retranscrever", "anexar", "ver", "olhar", "tirar_fundo", "estilo_de_edicao",
    "som", "sons_automaticos", "tirar_sons_automaticos", "batidas", "propor", "gerar", "conferir"})
# `propor` fica de fora: propor a etapa seguinte dá a anterior por aprovada.
ACOES_AUTOMATICAS = frozenset({
    "catalogo", "estado", "ler", "momentos", "olhar", "ver", "montar", "revisar", "conferir"})
_SEM_PROJETO = frozenset({"listar", "catalogo", "novo"})

_CAMPOS = frozenset({
    "acao", "projeto", "trabalho", "esperar", "nome", "briefing", "midias", "so_motion", "termos", "estilo",
    "cenas", "operacoes", "etapa", "presets", "kit", "propostas", "conferido", "problemas", "confirmar",
    "receita", "busca", "animacao", "categoria", "trocar", "som", "sons", "tempo", "volume", "tempos", "efeito",
    "quadros", "mudancas", "grade", "midia", "de", "ate", "retranscrever", "modo"})

ANEXO_RECUSADO = ("Não achei esse anexo entre os desta pessoa. Peça para ela anexar o vídeo aqui na conversa e use o "
                  "id que vem na linha do anexo.")
_PROJETO_RECUSADO = "Projeto não encontrado entre os desta pessoa. Use a acao \"listar\" para ver os vídeos dela."
_LINK_RECUSADO = ("Mande em midias o anexo da conversa (url \"anexo:<id>\") ou um link https público de vídeo, sem "
                  "endereço interno nem caminho de arquivo.")
_FORA = "O HS.Estúdio está fora do ar ou demorou demais. Diga isso em uma linha; tente de novo em alguns minutos."

SQL_VISIVEIS = """
    SELECT projeto_id FROM public.estudio_projetos
     WHERE public.estudio_pode_ver($1::uuid, projeto_id)
"""
SQL_CRIAR = """
    INSERT INTO public.estudio_projetos (projeto_id, dono_id, atualizado_por) VALUES ($1, $2::uuid, $2::uuid)
"""
SQL_DESFAZER = "DELETE FROM public.estudio_projetos WHERE projeto_id = $1"
SQL_ANOTAR = """
    INSERT INTO public.estudio_turnos AS t (turn_id, user_id, projeto_id, tipo, session_key, visto_em)
    VALUES ($1::uuid, $2::uuid, $3, 'pessoa', $4, $5)
    ON CONFLICT (turn_id) DO UPDATE
       SET projeto_id = COALESCE(EXCLUDED.projeto_id, t.projeto_id), visto_em = EXCLUDED.visto_em
     WHERE t.user_id = EXCLUDED.user_id AND t.tipo = 'pessoa'
"""
SQL_VISTO = "UPDATE public.estudio_turnos SET visto_em = $2 WHERE turn_id = $1::uuid"
# O turno automático deste run, ou do run que ele substituiu depois de compactar.
SQL_AUTOMATICO = """
    SELECT t.turn_id::text AS turn_id, t.projeto_id FROM public.estudio_turnos t
     WHERE t.tipo = 'automatico' AND t.user_id = $2::uuid
       AND ('hsos-estudio-' || t.turn_id = $1
            OR EXISTS (SELECT 1 FROM public.agent_runs r
                        WHERE r.run_id = 'hsos-estudio-' || t.turn_id AND r.redireciona_para = $1))
"""
# A mensagem da pessoa que chegou durante este run: o gateway a junta ao turno em
# andamento, em vez de abrir outro (24/12/2026: "não achei esse vídeo entre os seus").
SQL_PESSOA_NO_MEIO = """
    SELECT p.run_id FROM public.agent_runs p
      JOIN public.agent_runs a ON a.run_id = $1 AND a.user_id = p.user_id AND a.session_key = p.session_key
     WHERE p.user_id = $2::uuid AND p.criado_em >= a.criado_em AND p.message_id IS NULL
       AND p.run_id ~ '^hsos-[0-9a-f]{8}-'
     ORDER BY p.criado_em DESC LIMIT 1
"""

_DESCRICAO = (
    "HS.Estúdio: edita vídeo da empresa. Recebe os vídeos brutos, transcreve, corta pela fala, põe legenda, efeitos e "
    "som, e gera prévia, amostra e final. Leia o guia_de_edicao, parte edicao, antes da primeira edição da conversa. "
    "O caminho: novo (midias) → estado com esperar=50 até a análise ficar pronta → ler → montar, e PARE para a pessoa "
    "aprovar o corte → propor etapa 2 (visual), PARE → propor etapa 3 (som e acabamento), PARE → gerar final. O vídeo que "
    "a pessoa anexou na conversa entra em midias como url \"anexo:<id>\", com o id da linha do anexo. Para ver como está, "
    "use olhar (fotos na hora); não gere vídeo só para conferir. Quando a resposta trouxer o campo cartao, cole o bloco "
    "inteiro, sem mudar nada. listar mostra os vídeos da pessoa. Para trechos longos de espera, encerre a resposta: você "
    "é chamada de novo quando a análise terminar.")

_MARCA = ((re.compile(r"(?:\ba )?(?:\bskill )?\bdnos-estudio-(?:video|edicao)\b"), "guia_de_edicao (parte edicao)"),
          (re.compile(r"(?:\ba )?(?:\bskill )?\bdnos-estudio-direcao\b"), "guia_de_edicao (parte direcao)"),
          (re.compile(r"\bdn\.ia, Rock, CRM\b"), "Health & Safety, NR-35, calibração"),
          (re.compile(r"\bdn\.estudio\b"), "HS.Estúdio"),
          (re.compile(r"\bdn\.os\b"), "HS.OS"))


def _sem_marca(texto: str) -> str:
    for de, para in _MARCA:
        texto = de.sub(para, texto)
    return texto


def _montar_ferramenta() -> dict:
    """O esquema do motor, só com o que a Cora pode usar."""
    arquivo = Path(__file__).parents[1] / "estudio" / "ferramenta.json"
    params = copy.deepcopy(json.loads(_sem_marca(arquivo.read_text(encoding="utf-8")))["parametros"])
    props = {k: v for k, v in params["properties"].items() if k in _CAMPOS}
    props["acao"]["enum"] = sorted(ACOES_DA_CORA)
    props["receita"]["description"] = ("catalogo: motion = as cenas animadas com o código (mande busca com o id); "
                                       "animacoes = as animações prontas (mande busca com o que a fala precisa)")
    props["busca"]["description"] = ("catalogo: ids separados por vírgula, para ver os campos de cada um. "
                                     "legenda: nomes e termos a procurar, separados por vírgula")
    props["midias"] = {
        "type": "array", "description": "novo / anexar: os arquivos, na ordem",
        "items": {"type": "object", "additionalProperties": False, "required": ["url"], "properties": {
            "url": {"type": "string", "description": "\"anexo:<id>\" (o id vem na linha [anexo: … id=…] da conversa) ou "
                                                     "link https público (arquivo ou pasta do Drive compartilhada, Higgsfield)"},
            "nome": {"type": "string", "description": "nome do arquivo, se quiser trocar"}}}}
    return {"name": FERRAMENTA, "description": _DESCRICAO,
            "inputSchema": {"type": "object", "additionalProperties": False,
                            "properties": props, "required": ["acao"]}}


FERRAMENTAS = [_montar_ferramenta(), {
    "name": GUIA,
    "description": "O manual de edição de vídeo da casa. edicao: como operar o HS.Estúdio, do vídeo bruto ao final (leia "
                   "antes da primeira edição da conversa). direcao: o que entra, onde e por quê (leia antes de propor o "
                   "visual e antes de gerar).",
    "inputSchema": {"type": "object", "additionalProperties": False, "required": ["parte"],
                    "properties": {"parte": {"type": "string", "enum": list(guias.PARTES)}}}}]


class _Recusa(Exception):
    pass


def assinatura_estudio(segredo: str, agent_id: str) -> str:
    """Separação de domínio: a assinatura de outro servidor `hsos-*` não abre este."""
    return assinatura_do_agente(segredo, "estudio:" + normalizar_agent_id(agent_id))


async def _quem_pede(conn, agent_id: str, cr) -> tuple[str, str, str | None]:
    """`(pessoa, turno, projeto_fixo)`. `projeto_fixo` só no turno automático."""
    turno = turnos.turno_do_run(cr.run) if cr else None
    if not cr or not cr.pessoa or not turno or normalizar_agent_id(cr.agente) != agent_id \
            or not await conn.fetchval(SQL_RUN_DA_PESSOA, cr.run, cr.pessoa, agent_id):
        raise _Recusa("Só mexo em vídeo numa conversa com uma pessoa, e não consegui confirmar quem está pedindo.")
    if not await pode_usar(conn, cr.pessoa):
        raise _Recusa("Esta pessoa não tem acesso ao HS.Estúdio. Diga em uma linha que quem libera é o administrador.")
    if not cr.run.startswith(turnos.PREFIXO_RUN):
        return cr.pessoa, turno, None
    if dela := turnos.turno_do_run(await conn.fetchval(SQL_PESSOA_NO_MEIO, cr.run, cr.pessoa)):
        return cr.pessoa, dela, None
    t = await conn.fetchrow(SQL_AUTOMATICO, cr.run, cr.pessoa)
    if not t or not t["projeto_id"]:
        raise _Recusa("Não consegui confirmar de que vídeo é este aviso.")
    return cr.pessoa, t["turn_id"], t["projeto_id"]


def _link_de_fora(url: str) -> bool:
    """Primeira barreira; a que vale para nome e redirecionamento é a do motor
    (`estudio-video/buscar.mjs`), na hora de ligar."""
    try:
        u = urlsplit(url)
        nome, porta = u.hostname or "", u.port
    except ValueError:
        return False
    if u.scheme != "https" or u.username or u.password or porta not in (None, 443):
        return False
    try:
        return ip_address(nome).is_global
    except ValueError:
        return "." in nome.strip(".") and not nome.rstrip(".").endswith(
            (".local", ".internal", ".localhost", ".lan", ".home", ".arpa"))


async def _midias(conn, pessoa: str, itens) -> list[dict]:
    if not isinstance(itens, list) or not 1 <= len(itens) <= 50:
        raise _Recusa(_LINK_RECUSADO)
    prontas = []
    for item in itens:
        url = item.get("url") if isinstance(item, dict) else None
        nome = item.get("nome") if isinstance(item, dict) else None
        if not isinstance(url, str):
            raise _Recusa(_LINK_RECUSADO)
        if url.startswith("anexo:"):
            anexo = await buscar_anexo(conn, url[6:].strip())
            membro = bool(anexo and anexo.contexto == "canal"
                          and await membro_do_canal(conn, anexo.channel_id, pessoa, "user"))
            if not anexo or not ax.pessoa_pode_ler(anexo, pessoa, membro):
                raise _Recusa(ANEXO_RECUSADO)
            url = await arm.url_get(arm.chave("anexos", anexo.caminho), VALIDADE_DO_ANEXO_S)
            nome = nome or anexo.nome
        elif not _link_de_fora(url):
            raise _Recusa(_LINK_RECUSADO)
        prontas.append({"url": url, **({"nome": str(nome)[:120]} if nome else {})})
    return prontas


async def _listar(conn, pessoa: str) -> str:
    visiveis = {l["projeto_id"] for l in await conn.fetch(SQL_VISIVEIS, pessoa)}
    todos = (await servico.chamar("listar", {})).get("projetos") or []
    return json.dumps({"ok": True, "projetos": [
        {k: p.get(k) for k in ("projeto", "nome", "etapa", "duracao", "atualizado")}
        for p in todos if p.get("projeto") in visiveis][:60]}, ensure_ascii=False)


def _catalogo_curto(pedido: dict, conteudo: list) -> list:
    try:
        curto = aparar(pedido, json.loads(conteudo[0]["text"]))
    except (KeyError, IndexError, TypeError, ValueError):
        logger.warning("Estúdio: catálogo em formato inesperado; foi como veio")
        return conteudo
    return [{"type": "text", "text": json.dumps(curto, ensure_ascii=False)}]


async def _executar(agent_id: str, args: dict) -> tuple[list, bool]:
    inicio = datetime.now(timezone.utc)
    args, cr = await ler_cracha(args, agent_id)
    acao = args.get("acao")
    if not isinstance(acao, str) or acao not in ACOES_DA_CORA:
        raise _Recusa("Essa acao não existe aqui. Use uma destas: " + ", ".join(sorted(ACOES_DA_CORA)) + ".")
    pedido = {k: v for k, v in args.items() if k in _CAMPOS}
    projeto = pedido.get("projeto")
    trabalho = pedido.get("trabalho")
    if trabalho and not re.fullmatch(r"[a-z0-9]{1,40}", str(trabalho)):
        raise _Recusa("trabalho inválido: use o id que o gerar ou o novo devolveu.")

    async with sessao(role="service_role") as conn:
        pessoa, turno, fixo = await _quem_pede(conn, agent_id, cr)
        if fixo is not None and acao not in ACOES_AUTOMATICAS:
            raise _Recusa("Este turno é um aviso automático do HS.Estúdio, não um pedido da pessoa: aqui só dá para "
                          "conferir e montar a primeira versão. Mostre a ela e espere a resposta.")
        if acao not in _SEM_PROJETO and (
                not projeto_valido(projeto) or (fixo is not None and projeto != fixo)
                or not await pode_ver(conn, pessoa, projeto)):
            raise _Recusa(_PROJETO_RECUSADO)
        if acao in _SEM_PROJETO:
            pedido.pop("projeto", None)
            projeto = None
        if acao == "listar":
            return [{"type": "text", "text": await _listar(conn, pessoa)}], False
        if "midias" in pedido:
            if acao in ("novo", "anexar") and pedido["midias"]:
                pedido["midias"] = await _midias(conn, pessoa, pedido["midias"])
            else:
                pedido.pop("midias")
        if acao == "novo":
            projeto = pedido["id"] = novo_id(pedido.get("nome"))
            await conn.execute(SQL_CRIAR, projeto, pessoa)
        if fixo is None:
            await conn.execute(SQL_ANOTAR, turno, pessoa, projeto, cr.sessao, inicio)
        else:
            await conn.execute(SQL_VISTO, turno, inicio)

    try:
        conteudo, erro = await servico.chamar_ferramenta(
            {**pedido, "turn_id": turno, "autor": agent_id}, espera=ESPERA_S)
    except servico.EstudioRecusou:
        conteudo, erro = None, True
    if erro and acao == "novo":
        async with sessao(role="service_role") as conn:
            await conn.execute(SQL_DESFAZER, projeto)
    if conteudo is None:
        raise _Recusa(_FORA)
    if acao == "catalogo" and not erro:
        conteudo = _catalogo_curto(pedido, conteudo)
    logger.info("Estúdio: %s em %s (pessoa=%s, erro=%s)", acao, projeto or "—", pessoa, erro)
    return [{**c, "text": _sem_marca(c["text"])} if c.get("type") == "text" else c for c in conteudo], erro


async def executar(agent_id: str, nome: str, args: dict) -> tuple[list, bool]:
    """Nunca levanta: erro volta como texto (`isError`)."""
    try:
        if nome == GUIA:
            parte = (args or {}).get("parte")
            if parte not in guias.PARTES:
                raise _Recusa("parte: use edicao ou direcao.")
            return [{"type": "text", "text": guias.guia(parte)}], False
        if nome != FERRAMENTA:
            raise _Recusa(f"Ferramenta desconhecida: {nome}")
        return await _executar(normalizar_agent_id(agent_id), args or {})
    except (_Recusa, RecusaDoCracha) as e:
        mensagem = str(e)
    except (servico.EstudioFora, servico.EstudioRecusou):
        mensagem = _FORA
    except Exception:  # noqa: BLE001
        logger.exception("Estúdio: %s falhou", (args or {}).get("acao"))
        mensagem = "Falha interna no HS.Estúdio. Tente de novo em instantes; se repetir, avise o administrador."
    return [{"type": "text", "text": mensagem}], True


def _resposta(ident, resultado=None, erro=None):
    corpo = {"jsonrpc": "2.0", "id": ident}
    corpo["error" if erro else "result"] = erro or resultado
    return JSONResponse(corpo)


@router.post("/estudio/{agent_id}/{assinatura}")
async def mcp_estudio(agent_id: str, assinatura: str, request: Request,
                      _: None = Depends(exige_segredo("GUARDRAILS_API_TOKEN"))):
    segredo = await ler_segredo("ANEXOS_MCP_SEGREDO") or ""
    if not segredo or normalizar_agent_id(agent_id) != turnos.AGENTE or not hmac.compare_digest(
            assinatura_estudio(segredo, agent_id).encode(), (assinatura or "").encode()):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")
    try:
        corpo = await request.json()
    except Exception:  # noqa: BLE001
        return _resposta(None, erro={"code": -32700, "message": "JSON inválido."})
    if not isinstance(corpo, dict):
        return _resposta(None, erro={"code": -32600, "message": "Requisição inválida."})
    metodo, ident, params = corpo.get("method"), corpo.get("id"), corpo.get("params") or {}
    if ident is None:
        return JSONResponse({}, status_code=status.HTTP_202_ACCEPTED)
    if metodo == "initialize":
        return _resposta(ident, {"protocolVersion": _PROTOCOLO, "capabilities": {"tools": {}},
                                 "serverInfo": {"name": "hsos-estudio", "version": "1.0.0"}})
    if metodo == "tools/list":
        return _resposta(ident, {"tools": FERRAMENTAS})
    if metodo == "tools/call":
        conteudo, erro = await executar(agent_id, str(params.get("name") or ""), params.get("arguments") or {})
        return _resposta(ident, {"content": conteudo, "isError": erro})
    return _resposta(ident, erro={"code": -32601, "message": f"Método não suportado: {metodo}"})
