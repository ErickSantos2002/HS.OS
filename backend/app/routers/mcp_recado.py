"""Servidor MCP `hsos-recado-<agente>` — o especialista PREPARA um recado.

Spec: `docs/superpowers/specs/2026-12-08-recado-pelo-guardi-design.md`. Molde do
`mcp_email`: uma entrada por agente, HMAC de `"recado:" + id` na URL, o
`GUARDRAILS_API_TOKEN` no cabeçalho.

⚠️ **Fronteiras, todas no servidor:**
- quem pede vem do crachá do turno (o plugin carimba `hsos-recado-*`), nunca de
  argumento; sem crachá = recusa — aqui não há a dedução por `agent_runs`;
- o run do crachá tem de ser um envio da tela (`hsos-<uuid>`) com linha em
  `agent_runs` daquela pessoa: os turnos automáticos usam a MESMA sessão (o
  setor do Midas e o vigia do Radar rodam na do Erick);
- a pessoa tem de estar em `app_settings.recados.remetentes` e poder ver o agente;
- nada sai daqui: o envio é o clique no cartão (`POST /recados/{id}/enviar`).
"""
from __future__ import annotations

import hmac
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse

from app import recados
from app.database import sessao
from app.dependencies import normalizar_agent_id
from app.integracoes import exige_segredo, ler_segredo
from app.routers.mcp_anexos import assinatura_do_agente
from app.routers.mcp_email import ler_cracha

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/mcp", tags=["mcp"])

_PROTOCOLO = "2024-11-05"

FERRAMENTA = "preparar_recado"
FERRAMENTAS = [{
    "name": FERRAMENTA,
    "description": (
        "Prepara um recado para colaboradores da empresa, entregue pelo Guardi (agente "
        "pessoal) de cada um. Use quando quem conversa com você pedir para mandar, avisar "
        "ou perguntar algo a alguém. NÃO envia: aparece um cartão para quem pediu conferir "
        "e clicar em Enviar. Escreva o texto PARA o destinatário, completo (ele não viu "
        "esta conversa). Marque pede_resposta quando quem pediu quer saber o que a pessoa "
        "responder (\"pergunta a ela\", \"me diz o que ele achar\")."),
    "inputSchema": {"type": "object", "properties": {
        "destinatarios": {"type": "array", "items": {"type": "string"},
                          "description": "Nomes ou e-mails (1 a 10). Na dúvida entre duas pessoas, pergunte antes."},
        "assunto": {"type": "string", "description": "Uma linha, até 200 caracteres."},
        "texto": {"type": "string", "description": "O recado, até 4.000 caracteres."},
        "pede_resposta": {"type": "boolean"},
    }, "required": ["destinatarios", "assunto", "texto"], "additionalProperties": False},
}]

SQL_RUN_DA_PESSOA = """
    SELECT EXISTS (SELECT 1 FROM public.agent_runs
                    WHERE run_id = $1 AND user_id = $2::uuid
                      AND regexp_replace(lower(btrim(agent_id)), '^openclaw:', '') = $3)
"""

# `_pode_ver` em SQL: admin passa; senão access_type (all | admins_only | specific_users).
SQL_PODE_VER = """
    SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = $2::uuid AND role = 'administrador')
        OR COALESCE((SELECT CASE COALESCE(ap.access_type, 'all')
                              WHEN 'all' THEN true
                              WHEN 'admins_only' THEN false
                              WHEN 'specific_users' THEN $2::uuid = ANY(COALESCE(ap.allowed_user_ids, '{}'))
                              ELSE true END
                       FROM public.agent_profiles ap WHERE ap.agent_id = $1), false)
"""


def assinatura_recado(segredo: str, agent_id: str) -> str:
    """Separação de domínio: a assinatura de anexos, e-mail ou bot não abre esta."""
    return assinatura_do_agente(segredo, "recado:" + normalizar_agent_id(agent_id))


def conferir_agente(agent_id: str) -> None:
    if normalizar_agent_id(agent_id) not in recados.AGENTES_COM_RECADO:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")


class _Recusa(Exception):
    pass


async def _autorizar(conn, agent_id: str, cr) -> str:
    """Devolve o remetente, ou recusa. A ordem importa só para a mensagem."""
    if cr is None or not cr.pessoa:
        raise _Recusa("Só preparo recado numa conversa com uma pessoa.")
    if normalizar_agent_id(cr.agente) != agent_id:
        raise _Recusa("Não consegui confirmar de quem é esta conversa; não preparo o recado.")
    if not recados.run_de_pessoa(cr.run) or not await conn.fetchval(
            SQL_RUN_DA_PESSOA, cr.run, cr.pessoa, agent_id):
        raise _Recusa("Recado só a pedido de alguém nesta conversa — não num turno automático.")
    if cr.pessoa not in await recados.remetentes(conn) or not await conn.fetchval(
            SQL_PODE_VER, agent_id, cr.pessoa):
        raise _Recusa("Quem conversa comigo agora não está entre quem pode mandar recado pelo "
                      "HS.OS. Se for preciso, peça ao administrador.")
    return cr.pessoa


def _validar(args: dict) -> tuple[list[str], str, str, bool]:
    dest = args.get("destinatarios")
    if not isinstance(dest, list) or not all(isinstance(x, str) for x in dest):
        raise _Recusa("destinatarios tem de ser uma lista de nomes.")
    dest = [x for x in dest if x.strip()]
    if not 1 <= len(dest) <= recados.MAX_DESTINATARIOS:
        raise _Recusa(f"De 1 a {recados.MAX_DESTINATARIOS} destinatários.")
    assunto = str(args.get("assunto") or "").strip()
    texto = str(args.get("texto") or "").strip()
    if not assunto or len(assunto) > recados.TETO_ASSUNTO:
        raise _Recusa(f"Assunto obrigatório, até {recados.TETO_ASSUNTO} caracteres.")
    if not texto or len(texto) > recados.TETO_TEXTO:
        raise _Recusa(f"Texto obrigatório, até {recados.TETO_TEXTO} caracteres.")
    return dest, assunto, texto, bool(args.get("pede_resposta"))


async def executar(agent_id: str, nome: str, args: dict) -> tuple[str, bool]:
    """Nunca levanta: erro volta como texto (`isError`)."""
    agent_id = normalizar_agent_id(agent_id)
    try:
        args, cr = await ler_cracha(args, agent_id)
        if nome != FERRAMENTA:
            raise _Recusa(f"Ferramenta desconhecida: {nome}")
        dest, assunto, texto, pede = _validar(args or {})
        async with sessao(role="service_role") as conn:
            remetente = await _autorizar(conn, agent_id, cr)
            pessoas, erros = recados.resolver_destinatarios(dest, await recados.pessoas_com_guardi(conn))
            if erros:
                raise _Recusa("Não preparei nada — confirme com quem pediu:\n- " + "\n- ".join(erros))
            if any(p.id == remetente for p in pessoas):
                raise _Recusa("Quem pediu não recebe recado de si mesmo; tire o nome dele da lista.")
            await recados.preparar(conn, agent_id, remetente, pessoas, assunto, texto, pede,
                                   datetime.now(timezone.utc))
        nomes = ", ".join(p.nome for p in pessoas)
        return (f"Preparado para {nomes}. Aparece como cartão para quem pediu, que confere o texto "
                "e decide no botão Enviar — até lá nada saiu. Diga isso em uma linha."), False
    except _Recusa as e:
        return str(e), True
    except Exception:  # noqa: BLE001
        logger.exception("Recado %s/%s falhou", agent_id, nome)
        return "Falha interna ao preparar o recado. Tente de novo em instantes.", True


def _resposta(ident, resultado=None, erro=None):
    corpo = {"jsonrpc": "2.0", "id": ident}
    corpo["error" if erro else "result"] = erro or resultado
    return JSONResponse(corpo)


@router.post("/recado/{agent_id}/{assinatura}")
async def mcp_recado(agent_id: str, assinatura: str, request: Request,
                     _: None = Depends(exige_segredo("GUARDRAILS_API_TOKEN"))):
    segredo = await ler_segredo("ANEXOS_MCP_SEGREDO") or ""
    if not segredo or not hmac.compare_digest(assinatura_recado(segredo, agent_id), assinatura or ""):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")
    conferir_agente(agent_id)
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
                                 "serverInfo": {"name": "hsos-recado", "version": "1.0.0"}})
    if metodo == "tools/list":
        return _resposta(ident, {"tools": FERRAMENTAS})
    if metodo == "tools/call":
        nome = str(params.get("name") or "")
        if nome != FERRAMENTA:
            return _resposta(ident, erro={"code": -32601, "message": f"Ferramenta desconhecida: {nome}"})
        texto, erro = await executar(agent_id, nome, params.get("arguments") or {})
        return _resposta(ident, {"content": [{"type": "text", "text": texto}], "isError": erro})
    return _resposta(ident, erro={"code": -32601, "message": f"Método não suportado: {metodo}"})
