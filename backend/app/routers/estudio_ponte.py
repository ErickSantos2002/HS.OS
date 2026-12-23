"""`POST /estudio/ponte`: o motor de vídeo fala com o HS.OS (#2801).

Porta do `executor-bridge` do dn.os, só com as quatro ações que o motor usa. O
corpo é o de lá. `assinar` não veio: quem resolve anexo é a API, antes de chamar
o motor, sabendo de quem é o pedido.

⚠️ Sem o segredo certo a resposta é 404. O endereço é público e o repositório
também: 401 confirmaria a quem procura que a porta existe.
"""
from __future__ import annotations

import asyncio
import hmac
import json
import logging
import re
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request, status

from pydantic import ValidationError

from app.database import sessao
from app.estudio import copia, turnos
from app.estudio.acesso import pode_usar, pode_ver, projeto_valido
from app.gateway.client import chave_de_sessao
from app.integracoes import ler_segredo
from app.realtime import hub, topico_usuario
from app.routers.conversations import disparar_turno as disparar
from app.routers.ia import _completar
from app.routers.mcp_anexos import JANELA_TURNO_S

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/estudio", tags=["estudio"])


def _invalido(motivo: str) -> HTTPException:
    return HTTPException(status.HTTP_400_BAD_REQUEST, motivo)


def _uuid(valor) -> str | None:
    try:
        return str(uuid.UUID(str(valor)))
    except ValueError:
        return None


async def _turno(conn, turn_id):
    t = _uuid(turn_id)
    return await conn.fetchrow(turnos.SQL_TURNO, t) if t else None


async def perguntar_ao_modelo(pergunta: str) -> str:
    return await asyncio.wait_for(
        _completar([{"role": "user", "content": pergunta}], temperature=0, max_tokens=120), 15)


async def _pronto(corpo: dict) -> dict:
    projeto, agente = corpo.get("projeto"), str(corpo.get("agent_id") or "").lower()
    if not projeto_valido(projeto) or agente != turnos.AGENTE:
        raise _invalido("projeto ou agente inválido")
    try:
        quando = datetime.fromisoformat(str(corpo.get("quando")).replace("Z", "+00:00"))
    except ValueError:
        raise _invalido("quando inválido") from None
    if quando.tzinfo is None:
        quando = quando.replace(tzinfo=timezone.utc)
    quando = quando.astimezone(timezone.utc)

    turno = turnos.turno_automatico(projeto, quando)
    async with sessao(role="service_role") as conn:
        pessoa = await conn.fetchval(turnos.SQL_DONO, projeto)
        if not pessoa:
            return {"ok": False, "motivo": "sem_conversa"}
        if not await pode_ver(conn, pessoa, projeto):
            return {"ok": False, "motivo": "sem_acesso"}
        if await conn.fetchval(turnos.SQL_CONVERSA_OCUPADA, agente, pessoa, float(JANELA_TURNO_S)):
            return {"ok": True, "aguarde": True}
        if await conn.fetchval(turnos.SQL_JA_VIU, projeto, quando):
            return {"ok": True, "motivo": "ja_viu"}
        chave = chave_de_sessao(agente, f"hsos-{pessoa}")
        # Antes do disparo: a ferramenta só aceita turno que já está gravado.
        if not await conn.fetchval(turnos.SQL_RESERVAR, turno, pessoa, projeto, "automatico", chave):
            if await conn.fetchval(turnos.SQL_JA_DISPARADO, turno):
                return {"ok": True, "motivo": "ja_avisado"}
            return {"ok": True, "aguarde": True}
    try:
        await disparar(agente, pessoa,
                       turnos.recado(projeto, corpo.get("resultado") == "falhou", corpo.get("detalhe"),
                                     corpo.get("sem_fala") is True, corpo.get("trabalho")),
                       plataforma=True, run_id=f"{turnos.PREFIXO_RUN}{turno}")
    except Exception as e:  # noqa: BLE001 — o motor guarda o aviso e tenta de novo
        # ⚠️ A reserva fica: a falha pode ter vindo depois de o gateway aceitar, e
        # sem o turno a Cora acordaria sem poder mexer em nada.
        logger.exception("Estúdio: não consegui acordar a %s em %s", agente, projeto)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "gateway indisponível") from e
    async with sessao(role="service_role") as conn:
        await conn.execute(turnos.SQL_DISPARADO, turno)
    logger.info("Estúdio: %s avisada do projeto %s", agente, projeto)
    return {"ok": True, "novo_turno": True}


async def _trabalhando(corpo: dict) -> dict:
    """Acende "Cora trabalhando" só na tela de quem abriu o turno."""
    projeto = corpo.get("projeto")
    if not projeto_valido(projeto):
        raise _invalido("projeto inválido")
    async with sessao(role="service_role") as conn:
        t = await _turno(conn, corpo.get("turn_id"))
    if t:
        hub.publicar(topico_usuario(t["user_id"]), "estudio-trabalhando",
                     {"projeto": projeto, "agente": turnos.AGENTE})
    return {"ok": True}


async def _ferramenta_pode(corpo: dict) -> dict:
    async with sessao(role="service_role") as conn:
        t = await _turno(conn, corpo.get("turn_id"))
        pessoa = t["user_id"] if t else _uuid(corpo.get("user_id"))
        pode = bool(pessoa) and await pode_usar(conn, pessoa)
    resposta = {"ok": True, "pode": pode}
    if t:
        resposta["turno"] = {"origem": "dm", "de_mind": t["tipo"] != "pessoa",
                             "em": t["criado_em"].isoformat(), "sessao": t["session_key"]}
    return resposta


async def _intencao(corpo: dict) -> dict:
    """A pessoa autorizou pular as aprovações? Na dúvida, não. `copiar_estilo`
    fica nulo ("não sei") até esse modo ser entregue."""
    nada = {"ok": True, "copiar_estilo": None, "referencias": [], "pular_aprovacao": False, "motivo": ""}
    async with sessao(role="service_role") as conn:
        t = await _turno(conn, corpo.get("turn_id"))
        if not t or t["tipo"] != "pessoa" or corpo.get("pular") is not True:
            return nada
        pedidos = [l["content"] for l in await conn.fetch(
            turnos.SQL_PEDIDOS_DA_CONVERSA, turnos.AGENTE, t["user_id"], t["criado_em"])]
    if not pedidos:
        return nada
    try:
        achado = re.search(r"\{.*\}", await perguntar_ao_modelo(turnos.pergunta_de_pular(pedidos)), re.S)
        r = json.loads(achado.group(0)) if achado else {}
        return {**nada, "pular_aprovacao": r.get("pular_aprovacao") is True,
                "motivo": str(r.get("motivo") or "")[:160]}
    except Exception:  # noqa: BLE001 — sem o modelo, a etapa não é pulada
        logger.exception("Estúdio: não consegui classificar o pedido")
        return nada


_ACOES = {"estudio_pronto": _pronto, "estudio_trabalhando": _trabalhando,
          "ferramenta_pode": _ferramenta_pode, "estudio_intencao": _intencao}


async def _conferir_segredo(x_webhook_secret: str | None = Header(default=None)) -> None:
    esperado = await ler_segredo("ESTUDIO_PONTE_SEGREDO")
    if not esperado or not hmac.compare_digest((x_webhook_secret or "").encode(), esperado.encode()):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")


@router.post("/ponte", include_in_schema=False, dependencies=[Depends(_conferir_segredo)])
async def ponte(request: Request):
    try:
        corpo = await request.json()
    except ValueError:
        corpo = None
    acao = _ACOES.get(corpo.get("action")) if isinstance(corpo, dict) and isinstance(corpo.get("action"), str) else None
    if acao is None:
        raise _invalido("ação desconhecida")
    return await acao(corpo)


# ── Cópia de segurança (`estudio-video/copia-de-seguranca.mjs`) ─────────────
# O corpo vai como `Request` até o segredo passar: um 422 antes do 404 contaria
# a quem procura que a porta existe.

def _corpo(modelo):
    async def ler(request: Request, _: None = Depends(_conferir_segredo)):
        try:
            return modelo.model_validate_json(await request.body() or b"{}")
        except ValidationError as e:
            raise HTTPException(422, str(e.errors()[0]["msg"])[:200]) from e
    return ler


@router.post("/ponte/copia/enviar", include_in_schema=False)
async def copia_enviar(dados=Depends(_corpo(copia.Enviar))):
    return await copia.enviar(dados)


@router.post("/ponte/copia/fechar", include_in_schema=False)
async def copia_fechar(depois: BackgroundTasks, dados=Depends(_corpo(copia.Fechar))):
    r = await copia.fechar(dados)
    depois.add_task(copia.limpar_sem_derrubar)
    return r


@router.post("/ponte/copia/falhou", include_in_schema=False)
async def copia_falhou(dados=Depends(_corpo(copia.Falhou))):
    await copia.registrar(False, None, dados.motivo)
    return {"registrado": True}


@router.post("/ponte/copia/lista", include_in_schema=False)
async def copia_lista(dados=Depends(_corpo(copia.Lista))):
    return await copia.lista(dados)


@router.post("/ponte/copia/baixar", include_in_schema=False)
async def copia_baixar(dados=Depends(_corpo(copia.Baixar))):
    return await copia.baixar(dados)
