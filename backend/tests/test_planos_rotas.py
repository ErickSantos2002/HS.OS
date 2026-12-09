"""Rotas do cartão do Plano de envio — só o remetente vê e decide."""
import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException

from app import planos as pl

NICH = "u-nich"
AGORA = datetime(2026, 12, 9, 15, 0, tzinfo=timezone.utc)
PLANO = {"id": "p1", "agent_id": "nina", "remetente_id": NICH, "titulo": "T", "status": "pendente",
         "criado_em": AGORA, "decidido_em": None,
         "itens": [{"id": "i1", "ordem": 0, "tipo": "recado", "dados": {"assunto": "A"},
                    "ref_id": "r1", "marcado": True, "status": "pendente", "erro": None}]}


class _U:
    def __init__(self, id):
        self.id = id


@pytest.fixture
def rota(monkeypatch):
    from app.routers import planos as r
    estado = {"enviado": False}

    @asynccontextmanager
    async def sessao(**_):
        yield None
    monkeypatch.setattr(r, "sessao", sessao)
    monkeypatch.setattr(r, "_agora", lambda: AGORA)

    async def ver(conn, pid, quem, agora):
        if quem != NICH:
            return None
        return {**PLANO, "status": "enviado" if estado["enviado"] else "pendente"}

    async def enviar(pid, quem, marcados, agora):
        if estado["enviado"]:
            return None
        estado["enviado"] = True
        return {"itens": [{"id": "i1", "status": "enviado", "erro": None}]}
    monkeypatch.setattr(pl, "ver", ver)
    monkeypatch.setattr(pl, "enviar", enviar)
    return r


def test_rotas_so_o_remetente(rota):
    """404 ao outro: não confirma nem que o plano existe."""
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.ver_plano("p1", _U("u-x")))
    assert e.value.status_code == 404
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.enviar_plano("p1", rota.EnviarIn(itens=["i1"]), _U("u-x")))
    assert e.value.status_code == 404
    out = asyncio.run(rota.ver_plano("p1", _U(NICH)))
    assert out["titulo"] == "T" and out["itens"][0]["tipo"] == "recado"


def test_enviar_duas_vezes_409(rota):
    asyncio.run(rota.enviar_plano("p1", rota.EnviarIn(itens=["i1"]), _U(NICH)))
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.enviar_plano("p1", rota.EnviarIn(itens=["i1"]), _U(NICH)))
    assert e.value.status_code == 409
