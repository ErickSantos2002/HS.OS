"""Registrar de novo uma integração não desfaz o que o admin configurou.

PK-15 (#2806): `is_configured=False`, `integration_type="api_key"` e
`agents_using=[]` são os padrões do modelo, e o UPDATE os gravava sempre. Um
agente que só "confirmasse" a integração desligava o conector.
"""
import asyncio

import pytest

from app.routers import integracoes as integ

BASE = {"name": "X", "category": "c", "key_name": "X_KEY"}


@pytest.fixture
def registrar(monkeypatch):
    feitas = []

    class Conn:
        async def fetchrow(self, *a):
            return {"id": "i1", "credentials": None}

        async def execute(self, sql, *a):
            feitas.append((" ".join(sql.split()), a))

    class _S:
        async def __aenter__(self):
            return Conn()

        async def __aexit__(self, *a):
            return False

    monkeypatch.setattr(integ, "sessao", lambda **k: _S())

    def rodar(**campos):
        feitas.clear()
        asyncio.run(integ.registrar_integracao(integ.IntegracaoIn(**BASE, **campos), None))
        return feitas[0]

    return rodar


def test_so_o_metadado_nao_mexe_no_resto(registrar):
    sql, _ = registrar(key_preview="…abc")
    for c in ("is_configured", "integration_type", "agents_using", "description", "icon"):
        assert f"{c} =" not in sql, c
    assert "key_preview" in sql


def test_o_que_veio_no_pedido_e_gravado(registrar):
    sql, args = registrar(is_configured=True, agents_using=["nina"])
    assert "is_configured =" in sql and "agents_using =" in sql and "icon =" not in sql
    assert True in args and ["nina"] in args
