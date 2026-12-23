"""Quem entra no HS.Estúdio (#2801).

A regra mora no banco (`068_estudio.sql`, provada em
`migrations/_testes/068_estudio.test.sql`). O que se tranca aqui é o lado do
Python: só um `true` do banco deixa passar. No dn.os, regra que não respondia
deixava seguir; aqui, qualquer coisa diferente de "sim" é "não".
"""
import asyncio
from contextlib import asynccontextmanager

import pytest
from fastapi import HTTPException

from app.dependencies import Usuario
from app.estudio import acesso

ANA = "22222222-2222-2222-2222-222222222222"


class Banco:
    def __init__(self, resposta):
        self.resposta, self.chamadas = resposta, []

    async def fetchval(self, sql, *args):
        self.chamadas.append((sql, args))
        if isinstance(self.resposta, Exception):
            raise self.resposta
        return self.resposta


@pytest.mark.parametrize("resposta,espera", [
    (True, True), (False, False), (None, False), ("t", False), (RuntimeError("banco caiu"), False)])
def test_so_o_sim_do_banco_deixa_passar(resposta, espera):
    assert asyncio.run(acesso.pode_usar(Banco(resposta), ANA)) is espera
    assert asyncio.run(acesso.pode_ver(Banco(resposta), ANA, "projeto-1")) is espera


def test_pergunta_pela_pessoa_e_pelo_projeto_certos():
    b = Banco(True)
    asyncio.run(acesso.pode_ver(b, ANA, "projeto-1"))
    sql, args = b.chamadas[0]
    assert "estudio_pode_ver($1::uuid, $2)" in sql and args == (ANA, "projeto-1")


@pytest.mark.parametrize("projeto", ["", None, "../x", "A-B", "ab", "x" * 65, "a/b", "projeto-1\n"])
def test_id_de_projeto_estranho_nem_chega_ao_banco(projeto):
    b = Banco(True)
    assert asyncio.run(acesso.pode_ver(b, ANA, projeto)) is False
    assert b.chamadas == []


@pytest.mark.parametrize("resposta", [False, RuntimeError("banco caiu")])
def test_guarda_da_rota_responde_403(monkeypatch, resposta):
    @asynccontextmanager
    async def sessao(**_):
        yield Banco(resposta)
    monkeypatch.setattr(acesso, "sessao", sessao)
    # ⚠️ O papel que veio no pedido não decide: quem decide é o banco.
    with pytest.raises(HTTPException) as e:
        asyncio.run(acesso.exige_estudio(Usuario(ANA, "a@x", "administrador")))
    assert e.value.status_code == 403


def test_guarda_da_rota_devolve_a_pessoa(monkeypatch):
    @asynccontextmanager
    async def sessao(**_):
        yield Banco(True)
    monkeypatch.setattr(acesso, "sessao", sessao)
    u = Usuario(ANA, "a@x", "colaborador")
    assert asyncio.run(acesso.exige_estudio(u)) is u
