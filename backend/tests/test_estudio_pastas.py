"""Pastas do HS.Estúdio: a recusa do banco vira resposta certa (#2801).

A regra é a RLS da `068_estudio.sql`, provada no Postgres
(`migrations/_testes/068_estudio.test.sql`). Aqui se tranca o que ela não vê: a
sessão tem que ser a da pessoa. Com `service_role`, a pasta "só eu" de um
apareceria para todos, e nenhum teste do banco acusaria.
"""
import asyncio
import json
from contextlib import asynccontextmanager

import asyncpg
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app import escuta_banco
from app.estudio import pastas
from app.realtime import hub, topico_tabela
from app.routers.estudio import PastaMudanca, PastaNova

ANA = "22222222-2222-2222-2222-222222222222"
P1, P2 = "55555555-5555-5555-5555-555555555555", "66666666-6666-6666-6666-666666666666"


class Banco:
    def __init__(self):
        self.ve, self.apaga, self.erro, self.papeis = {P1}, True, None, []
        self.avisos, self.escritas = [], []

    async def fetchval(self, sql, *a):
        if sql == pastas.SQL_VE:
            return a[0] in self.ve
        assert sql == pastas.SQL_APAGAR
        return a[0] if self.apaga and a[0] in self.ve else None

    async def fetch(self, sql):
        assert sql == pastas.SQL_LISTAR
        return [{"id": P1}]

    async def fetchrow(self, sql, *a):
        if self.erro:
            raise self.erro
        self.escritas.append((sql, a))
        return {"id": P1}

    async def execute(self, sql, carga):
        assert sql == pastas.SQL_AVISAR
        self.avisos.append(carga)


@pytest.fixture
def banco(monkeypatch):
    b = Banco()

    @asynccontextmanager
    async def sessao(**papel):
        b.papeis.append(papel)
        yield b
    monkeypatch.setattr(pastas, "sessao", sessao)
    return b


def recusa(c):
    with pytest.raises(HTTPException) as e:
        asyncio.run(c)
    return e.value.status_code, e.value.detail


def test_sempre_na_sessao_da_pessoa_e_toda_escrita_avisa(banco):
    asyncio.run(pastas.listar(ANA))
    assert banco.avisos == []
    asyncio.run(pastas.criar(ANA, {"nome": "Treinamentos", "pai_id": P1}))
    asyncio.run(pastas.mudar(ANA, P1, {"nome": "Outra"}))
    asyncio.run(pastas.apagar(ANA, P1))
    assert banco.papeis == [{"role": "authenticated", "user_id": ANA}] * 4
    assert len(banco.avisos) == 3
    assert banco.escritas[0][1] == ("Treinamentos", P1, ANA)
    assert banco.escritas[1][1] == (P1, "Outra")


def test_o_aviso_chega_as_telas_pela_escuta_do_banco():
    """A API tem 2 processos: `hub.publicar` direto deixaria metade das telas parada."""
    fila = hub.assinar([topico_tabela("estudio")])
    try:
        escuta_banco._ao_receber(None, 0, "hsos_mudancas", pastas.AVISO)
        assert fila.get_nowait()["dados"]["tabela"] == "estudio"
    finally:
        hub.cancelar([topico_tabela("estudio")], fila)
    # o tópico chega a qualquer pessoa logada
    assert set(json.loads(pastas.AVISO)) == {"tabela", "op"}


def test_pasta_invisivel_e_404_e_visivel_sem_permissao_e_403(banco):
    assert recusa(pastas.mudar(ANA, P2, {"nome": "x"}))[0] == 404
    assert recusa(pastas.mudar(ANA, P1, {"pai_id": P2}))[0] == 404
    assert recusa(pastas.criar(ANA, {"nome": "x", "pai_id": P2}))[0] == 404
    assert recusa(pastas.apagar(ANA, P2))[0] == 404
    banco.apaga = False
    assert recusa(pastas.apagar(ANA, P1))[0] == 403
    assert banco.avisos == [] and banco.escritas == []


def test_frase_do_gatilho_chega_a_tela(banco):
    banco.erro = asyncpg.RaiseError("Pastas vão até 3 níveis")
    banco.erro.message = "Pastas vão até 3 níveis"
    assert recusa(pastas.criar(ANA, {"nome": "x"})) == (409, "Pastas vão até 3 níveis.")
    banco.erro = asyncpg.InsufficientPrivilegeError("new row violates row-level security policy")
    codigo, frase = recusa(pastas.mudar(ANA, P1, {"visibilidade": "so_eu"}))
    assert codigo == 403 and "policy" not in frase


def test_so_muda_o_que_foi_pedido():
    assert PastaMudanca(pai_id=None).campos() == {"pai_id": None}
    assert PastaMudanca(pessoas=[ANA]).campos() == {"pessoas": [ANA]}
    assert PastaNova(nome=" Obras ").campos() == {"nome": "Obras"}
    for ruim in ({"nome": "  "}, {"cor": "red"}, {"visibilidade": "todos"}, {"criado_por": ANA}):
        with pytest.raises(ValidationError):
            PastaMudanca(**ruim)
