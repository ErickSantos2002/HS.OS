"""O Guardi acompanha a conta da pessoa (PK-15, 22/12/2026).

Decisão do Erick (23/11/2026): desativar a conta desliga o Guardi no gateway; o
workspace fica guardado. A linha em `agent_profiles` também fica, `inactive`:
é ela que diz de quem era e o que tinha ligado.

⚠️ **`agents.delete` apaga os arquivos por padrão** (`deleteFiles ?? true`).
Toda saída de Guardi passa por `tirar_do_gateway`, que manda `false`.
"""
from __future__ import annotations

import logging

from app.database import sessao
from app.gateway import config as cfg
from app.gateway.client import ErroGateway, obter_cliente

logger = logging.getLogger(__name__)


async def _guardi_de(user_id: str) -> dict | None:
    async with sessao(role="service_role") as conn:
        r = await conn.fetchrow(
            "SELECT agent_id, status FROM public.agent_profiles WHERE dono_id = $1::uuid", user_id)
    return dict(r) if r else None


async def tirar_do_gateway(agent_id: str) -> None:
    """Tira o agente da config, com os arquivos preservados. Já fora = feito.

    ⚠️ O gateway recarrega ao gravar e pode derrubar o socket antes de
    responder: erro aqui não prova que não gravou. Por isso confere a lista —
    e lista vazia não prova nada, há sempre especialistas nela.
    """
    c = await cfg.carregar()
    if not c.configurado:
        raise ErroGateway("Gateway não configurado.")
    cliente = obter_cliente(c.url, c.token)
    try:
        await cliente.chamar("agents.delete", {"agentId": agent_id, "deleteFiles": False})
    except ErroGateway as e:
        if "not found" in str(e).lower():
            return
        try:
            vivos = {a.get("id") for a in (await cliente.chamar("agents.list", {})).get("agents") or []}
        except ErroGateway:
            raise e from None
        if not vivos or agent_id in vivos:
            raise


async def desligar(user_id: str) -> str | None:
    """Desliga o Guardi de quem foi desativado. Nunca levanta: devolve o aviso."""
    aid = None
    try:
        bot = await _guardi_de(user_id)
        # `inactive` não dispensa o gateway: a ficha do agente grava esse status
        # sem tirá-lo de lá.
        if not bot:
            return None
        aid = bot["agent_id"]
        await tirar_do_gateway(aid)
        async with sessao(role="service_role") as conn:
            await conn.execute(
                "UPDATE public.agent_profiles SET status = 'inactive', updated_at = now() "
                " WHERE agent_id = $1", aid)
        logger.info("Guardi %s desligado com a conta %s.", aid, user_id)
        return None
    except Exception as e:  # noqa: BLE001 — o login já está barrado; isto é aviso
        logger.exception("Guardi da conta %s não foi desligado.", user_id)
        return (f"O acesso foi barrado, mas o Guardi {aid or 'dela'} não foi desligado "
                f"({str(e)[:200]}). Reative e desative a conta para tentar de novo.")


async def religar(user_id: str) -> str | None:
    """Traz de volta o Guardi que a desativação desligou. Nunca levanta."""
    try:
        bot = await _guardi_de(user_id)
        if not bot or bot["status"] != "inactive":
            return None
        from app.routers import bots_pessoais
        r = await bots_pessoais.criar_bot(user_id)
        motivo = r["motivo"] if r["resultado"] == "falhou" else None
    except Exception as e:  # noqa: BLE001
        logger.exception("Guardi da conta %s não voltou.", user_id)
        motivo = str(e)[:200]
    if not motivo:
        return None
    return (f"A conta voltou, mas o Guardi dela não ({motivo}). "
            "Desative e reative a conta para tentar de novo.")
