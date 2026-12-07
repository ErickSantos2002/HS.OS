"""Alerta ao administrador quando a falha do agente exige alguém agir (PK-13).

Saldo acabado, acesso recusado ou modelo sumido não passam sozinhos — e com um
provedor só, atingem os 29 agentes ao mesmo tempo. Quem descobria até aqui era
o primeiro usuário, que via um aviso em inglês e não sabia a quem recorrer.

Uma vez por HORA por classe (não por agente): na falta de saldo, 29 agentes
falhando dariam 29 alertas no mesmo minuto. A reserva é a mesma do guardião de
backups — `app_settings` com `ON CONFLICT DO NOTHING`, só um worker ganha.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone

from app.database import sessao
from app.gateway.falhas import AVISAR_ADMIN, classe_da_falha

logger = logging.getLogger(__name__)

BRASILIA = timezone(timedelta(hours=-3))

_ASSUNTO = {
    "billing": "Provedor de IA sem crédito",
    "auth": "Provedor de IA recusou o acesso",
    "model_not_found": "Modelo de IA não encontrado",
}
_DETALHE = {
    "billing": "O agente `{agente}` não respondeu porque a conta do provedor de IA ficou "
               "sem crédito. Enquanto não houver recarga, todos os agentes do mesmo "
               "provedor vão falhar. Ver docs/riscos-e-plano-de-emergencia.md (DeepSeek).",
    "auth": "O agente `{agente}` não respondeu porque o provedor de IA recusou a "
            "credencial. Confira a chave do provedor no gateway.",
    "model_not_found": "O agente `{agente}` não respondeu porque o modelo configurado "
                       "não existe mais no provedor. Troque o modelo do agente.",
}


def alerta_da_falha(texto: str, agente: str, agora: datetime) -> tuple[str, str, str] | None:
    """(chave de reserva, assunto, detalhe) — ou `None` se não é caso de avisar."""
    classe = classe_da_falha(texto)
    if classe not in AVISAR_ADMIN:
        return None
    chave = f"falha_provedor:{classe}:{agora.astimezone(BRASILIA):%Y-%m-%d-%H}"
    return chave, _ASSUNTO[classe], _DETALHE[classe].format(agente=agente)


async def avisar_se_preciso(texto: str, agente: str) -> None:
    """Best-effort: a resposta já foi gravada; perder o alerta é um log."""
    agora = datetime.now(timezone.utc)
    alerta = alerta_da_falha(texto, agente, agora)
    if not alerta:
        return
    chave, assunto, detalhe = alerta
    try:
        async with sessao(role="service_role") as conn:
            ganhou = await conn.fetchval(
                "INSERT INTO public.app_settings (key, value, updated_at) "
                "VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO NOTHING RETURNING true",
                chave, json.dumps({"avisado_em": agora.isoformat(), "agente": agente}))
        if not ganhou:
            return
        logger.warning("Falha do provedor: %s (agente %s)", assunto, agente)
        from app.routers.mcp_alerta import avisar_administradores
        await avisar_administradores("nina", assunto, detalhe, "urgente")
    except Exception:  # noqa: BLE001
        logger.exception("Não consegui avisar o administrador da falha do provedor (%s).", agente)
