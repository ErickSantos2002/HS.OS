"""Servidor MCP `hsos-plano-<agente>` — a Nina PREPARA um Plano de envio.

Spec: `docs/superpowers/specs/2026-12-09-nina-plano-de-envio-design.md`. Molde
do `mcp_recado`: uma entrada por agente (só a Nina), HMAC de `"plano:" + id`
na URL, o `GUARDRAILS_API_TOKEN` no cabeçalho.

⚠️ **Fronteiras, todas no servidor:**
- quem pede vem do crachá do turno (o plugin carimba `hsos-plano-*`), nunca de
  argumento; sem crachá = recusa;
- o run tem de ser um envio da tela (`hsos-<uuid>`) com linha em `agent_runs`
  daquela pessoa: briefing, retomada e volta de recado usam a MESMA sessão;
- a pessoa tem de ser o dono da CAIXA da Nina (`email_dono_id`, o Nicholson):
  o Erick também conversa com ela, e o plano sai do e-mail do CEO;
- nada sai daqui: o envio é o clique no cartão (`POST /planos/{id}/enviar`).
"""
from __future__ import annotations

import hmac
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse

from app import planos, recados
from app.database import sessao
from app.dependencies import normalizar_agent_id
from app.integracoes import exige_segredo, ler_segredo
from app.routers.mcp_anexos import assinatura_do_agente
from app.routers.mcp_email import ler_cracha
from app.routers.mcp_recado import SQL_RUN_DA_PESSOA

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/mcp", tags=["mcp"])

_PROTOCOLO = "2024-11-05"
FERRAMENTA = "preparar_plano_de_envio"

SQL_DONO_DA_CAIXA = ("SELECT email_dono_id::text FROM public.agent_profiles "
                     " WHERE agent_id = $1 AND email_ligado")
SQL_NOME = "SELECT COALESCE(full_name, '') FROM public.profiles WHERE id = $1::uuid"

_PESSOAS = {"type": "array", "items": {"type": "string"},
            "description": "Nomes (ou e-mails) de pessoas da empresa. O sistema acha o endereço."}
_ITEM = {"type": "object", "properties": {
    "tipo": {"type": "string", "enum": list(planos.TIPOS)},
    "destinatarios": {**_PESSOAS, "description": "recado: quem recebe pelo Guardi (1 a 10)."},
    "pede_resposta": {"type": "boolean", "description": "recado: quem pediu quer saber a resposta."},
    "para": {**_PESSOAS, "description": "email: nomes de pessoas ou endereços."},
    "cc": _PESSOAS,
    "assunto": {"type": "string"},
    "corpo": {"type": "string", "description": "email: o texto, sem assinatura (ela entra sozinha)."},
    "texto": {"type": "string", "description": "recado ou canal_escrever: o texto completo."},
    "nome": {"type": "string", "description": "canal_criar: nome do canal novo."},
    "descricao": {"type": "string"},
    "membros": {**_PESSOAS, "description": "canal_criar: só pessoas (o Nicholson entra sozinho)."},
    "primeira_mensagem": {"type": "string"},
    "canal": {"type": "string", "description": "canal_escrever: nome do canal."},
}, "required": ["tipo"]}

FERRAMENTAS = [{
    "name": FERRAMENTA,
    "description": (
        "Prepara UM plano de envio a pedido do Nicholson: recados pelo Guardi, e-mails da caixa "
        "dele, criar canal ou escrever num canal. NÃO envia: aparece um cartão e ele decide em "
        "Enviar tudo. Escreva cada texto PARA quem vai ler (não viu esta conversa). Use nomes "
        "de pessoas; o sistema acha o e-mail. Um plano por pedido."),
    "inputSchema": {"type": "object", "properties": {
        "titulo": {"type": "string", "description": "Uma linha que resume o pedido."},
        "itens": {"type": "array", "items": _ITEM, "description": f"1 a {planos.MAX_ITENS} ações."},
    }, "required": ["titulo", "itens"], "additionalProperties": False},
}]


def assinatura_plano(segredo: str, agent_id: str) -> str:
    """Separação de domínio: a assinatura de anexos, e-mail, bot ou recado não abre esta."""
    return assinatura_do_agente(segredo, "plano:" + normalizar_agent_id(agent_id))


def conferir_agente(agent_id: str) -> None:
    if normalizar_agent_id(agent_id) not in planos.AGENTES_COM_PLANO:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")


class _Recusa(Exception):
    pass


async def _autorizar(conn, agent_id: str, cr) -> str:
    if cr is None or not cr.pessoa:
        raise _Recusa("Só preparo plano de envio numa conversa com uma pessoa.")
    if normalizar_agent_id(cr.agente) != agent_id:
        raise _Recusa("Não consegui confirmar de quem é esta conversa; não preparo o plano.")
    if not recados.run_de_pessoa(cr.run) or not await conn.fetchval(
            SQL_RUN_DA_PESSOA, cr.run, cr.pessoa, agent_id):
        raise _Recusa("Plano de envio só a pedido de alguém nesta conversa — não num turno automático.")
    dono = await conn.fetchval(SQL_DONO_DA_CAIXA, agent_id)
    if not dono or cr.pessoa != dono:
        nome = recados.primeiro(await conn.fetchval(SQL_NOME, dono)) if dono else "dono do e-mail"
        raise _Recusa(f"O Plano de envio é do {nome}; nesta conversa eu não preparo.")
    return cr.pessoa


async def executar(agent_id: str, nome: str, args: dict) -> tuple[str, bool]:
    """Nunca levanta: erro volta como texto (`isError`)."""
    agent_id = normalizar_agent_id(agent_id)
    try:
        args, cr = await ler_cracha(args, agent_id)
        if nome != FERRAMENTA:
            raise _Recusa(f"Ferramenta desconhecida: {nome}")
        args = args or {}
        titulo = str(args.get("titulo") or "").strip()
        itens = args.get("itens")
        erros = planos.validar_itens(itens)
        if not titulo or len(titulo) > planos.TETO_TITULO:
            erros.insert(0, f"título obrigatório, até {planos.TETO_TITULO} caracteres")
        if erros:
            raise _Recusa("Não preparei nada:\n- " + "\n- ".join(erros))
        async with sessao(role="service_role") as conn:
            remetente = await _autorizar(conn, agent_id, cr)
            resolvidos, problemas = await planos.resolver(conn, remetente, itens)
            if problemas:
                raise _Recusa("Não preparei nada — confirme com o Nicholson:\n- " + "\n- ".join(problemas))
            await planos.preparar(conn, agent_id, remetente, titulo, resolvidos,
                                  datetime.now(timezone.utc))
        return ("Preparado — aparece para o Nicholson como um cartão; nada sai até ele clicar em "
                "Enviar tudo. Diga isso em uma linha."), False
    except _Recusa as e:
        return str(e), True
    except Exception:  # noqa: BLE001
        logger.exception("Plano %s/%s falhou", agent_id, nome)
        return "Falha interna ao preparar o plano. Tente de novo em instantes.", True


def _resposta(ident, resultado=None, erro=None):
    corpo = {"jsonrpc": "2.0", "id": ident}
    corpo["error" if erro else "result"] = erro or resultado
    return JSONResponse(corpo)


@router.post("/plano/{agent_id}/{assinatura}")
async def mcp_plano(agent_id: str, assinatura: str, request: Request,
                    _: None = Depends(exige_segredo("GUARDRAILS_API_TOKEN"))):
    segredo = await ler_segredo("ANEXOS_MCP_SEGREDO") or ""
    if not segredo or not hmac.compare_digest(assinatura_plano(segredo, agent_id), assinatura or ""):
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
                                 "serverInfo": {"name": "hsos-plano", "version": "1.0.0"}})
    if metodo == "tools/list":
        return _resposta(ident, {"tools": FERRAMENTAS})
    if metodo == "tools/call":
        nome = str(params.get("name") or "")
        if nome != FERRAMENTA:
            return _resposta(ident, erro={"code": -32601, "message": f"Ferramenta desconhecida: {nome}"})
        texto, erro = await executar(agent_id, nome, params.get("arguments") or {})
        return _resposta(ident, {"content": [{"type": "text", "text": texto}], "isError": erro})
    return _resposta(ident, erro={"code": -32601, "message": f"Método não suportado: {metodo}"})
