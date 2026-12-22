"""A lixeira da base de conhecimento (#2888, PK-39).

Apagar um documento, ou um espaço inteiro com um clique, não tinha volta.
"""
import asyncio
from contextlib import asynccontextmanager

import asyncpg
import pytest
from fastapi import HTTPException

from app.dependencies import Usuario
from app.routers import wiki

EU = "6f1c2c8e-8a3e-4b8e-9a51-0d4f2d1e7a10"
DOC = "8b1c2c8e-8a3e-4b8e-9a51-0d4f2d1e7a12"


class Conn:
    def __init__(self, apagados="1", item=None, sem_tabela=False):
        self.sql, self.apagados, self.item, self.sem_tabela = [], apagados, item, sem_tabela

    def _ver(self, sql, a):
        self.sql.append((" ".join(sql.split()), a))
        if self.sem_tabela and "wiki_lixeira" in sql:
            raise asyncpg.UndefinedTableError("wiki_lixeira")

    async def execute(self, sql, *a):
        self._ver(sql, a)
        return f"DELETE {self.apagados}"

    async def fetch(self, sql, *a):
        self._ver(sql, a)
        return []

    async def fetchrow(self, sql, *a):
        self._ver(sql, a)
        return self.item if "wiki_lixeira" in sql else {"id": DOC, "title": "Regras"}


@pytest.fixture
def montar(monkeypatch):
    def _m(**k):
        conn, estado = Conn(**k), {"desfeito": False, "papel": None}

        @asynccontextmanager
        async def falsa(role="anon", user_id=None):
            estado["papel"] = role
            try:
                yield conn
            except BaseException:
                estado["desfeito"] = True   # a transação real faz rollback aqui
                raise
        monkeypatch.setattr(wiki, "sessao", falsa)
        return conn, estado
    return _m


def _eu(papel="colaborador"):
    return Usuario(EU, "eu@x", papel)


def test_apagar_copia_antes_e_na_mesma_transacao(montar):
    conn, estado = montar()
    asyncio.run(wiki.excluir_documento(DOC, _eu()))
    assert "INSERT INTO public.wiki_lixeira" in conn.sql[0][0]
    assert conn.sql[1][0].startswith("DELETE FROM public.wiki_documents")
    assert estado["papel"] == "authenticated"   # quem pode apagar é a política do banco


@pytest.mark.parametrize("rota", [wiki.excluir_documento, wiki.excluir_espaco])
def test_quem_nao_pode_apagar_desfaz_a_copia(montar, rota):
    """Sem o rollback, tentar apagar documento alheio deixava uma cópia na
    lixeira de quem tentou."""
    _, estado = montar(apagados="0")
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota(DOC, _eu()))
    assert e.value.status_code == 404 and estado["desfeito"]


def test_apagar_espaco_guarda_os_documentos_dos_sub_espacos(montar):
    """Os documentos somem por FK: o que não for copiado antes está perdido."""
    conn, _ = montar()
    asyncio.run(wiki.excluir_espaco(DOC, _eu()))
    assert "WITH RECURSIVE arvore" in conn.sql[0][0] and "wiki_lixeira" in conn.sql[0][0]


def test_sem_a_migracao_nada_e_apagado(montar):
    conn, _ = montar(sem_tabela=True)
    with pytest.raises(HTTPException) as e:
        asyncio.run(wiki.excluir_documento(DOC, _eu()))
    assert e.value.status_code == 503
    assert not any(s.startswith("DELETE FROM public.wiki_documents") for s, _ in conn.sql)


def test_restaurar_so_o_que_e_da_pessoa_ou_administrador(montar):
    conn, _ = montar(item=None)
    with pytest.raises(HTTPException) as e:
        asyncio.run(wiki.restaurar_documento(DOC, _eu()))
    assert e.value.status_code == 404
    assert conn.sql[0][1] == (DOC, EU, False)
    conn, _ = montar(item={"documento": "{}", "espaco": "{}"})
    asyncio.run(wiki.restaurar_documento(DOC, _eu("administrador")))
    assert conn.sql[0][1][2] is True
    assert ["wiki_spaces" in conn.sql[1][0], "wiki_documents" in conn.sql[2][0]] == [True, True]


def test_listar_joga_fora_o_que_venceu(montar):
    conn, _ = montar()
    asyncio.run(wiki.listar_lixeira(_eu()))
    assert conn.sql[0][0].startswith("DELETE FROM public.wiki_lixeira") and conn.sql[0][1] == (30,)
