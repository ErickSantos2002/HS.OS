"""Cliente do ChamadosHS com token de agente (aud=chamadoshs) — spec
`docs/superpowers/specs/2026-12-14-guardi-chamadoshs-design.md`.

O Guardi abre e acompanha chamados COMO o dono (e-mail resolvido pelo
`dono_id`, casado lá com `usuarios.email`). ⚠️ Na fase 1 o ChamadosHS trata todo
token de agente como SOLICITANTE, seja qual for o papel do dono lá: só os
chamados que ele abriu existem para o Guardi, e chamado de outra pessoa é 404 —
a mesma resposta de id inexistente. Por isso o 404 nunca diz "não existe".

⚠️ Duas URLs: a API é `CHAMADOSHS_API_URL` (já com `/api/v1`); o front é
`CHAMADOSHS_URL` e serve só para os links.
"""
from __future__ import annotations

from typing import Any

import httpx

from app.config import settings
from app.sistemas.taskhs import ErroSistema, chamar_sistema

__all__ = ["ErroSistema", "chamar", "AUD"]

AUD = "chamadoshs"
_transporte: httpx.AsyncBaseTransport | None = None   # trocável em teste

_MSG = {
    401: "o seu dono não tem conta ativa no ChamadosHS (ou o acesso do Guardi ainda não foi ligado lá)",
    403: "o ChamadosHS não libera isso ao Guardi",
    404: "não achei esse chamado entre os que o seu dono abriu",
}
# 400/409/422/428 ficam de fora de propósito: o `detail` deles é a regra legível
# de lá ("descricao: precisa de pelo menos 20 caracteres") e precisa chegar à pessoa.


async def chamar(email: str, bot: str, caminho: str, params=None, dono: str | None = None,
                 metodo: str = "GET", json: dict | None = None) -> Any:
    """GET nas leituras e na conferência antes do cartão; escrita só pelos
    executores do clique do dono (`app/acoes.py`)."""
    return await chamar_sistema(AUD, "ChamadosHS", settings.CHAMADOSHS_API_URL.rstrip("/"), _transporte,
                                _MSG, email, bot, metodo, caminho, json=json, params=params, dono=dono)
