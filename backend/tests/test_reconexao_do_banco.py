"""A API que sobe antes do Postgres volta a atender sozinha.

Em 23/12/2026 a VPS reiniciou, a API acordou antes do banco, tentou conectar uma
vez e desistiu: cerca de 2.000 erros 500 em 2h20, com o banco no ar e o `/health`
dizendo `ok`. Só parou quando alguém fez um deploy.
"""
import asyncio

import pytest

from app import database


class Pool:
    fechado = False

    async def close(self):
        self.fechado = True


@pytest.fixture(autouse=True)
def limpo(monkeypatch):
    monkeypatch.setattr(database, "_pool", None)
    monkeypatch.setattr(database, "_ESPERAS_S", (0, 0, 0))
    monkeypatch.setattr(database.settings, "DATABASE_URL", "postgres://x")


def _banco_que_acorda(monkeypatch, falhas):
    tentativas, pool = [], Pool()

    async def criar(*_a, **_k):
        tentativas.append(1)
        if len(tentativas) <= falhas:
            raise OSError("connection refused")
        return pool

    monkeypatch.setattr(database.asyncpg, "create_pool", criar)
    return tentativas, pool


def test_sobe_sem_banco_e_reconecta_quando_ele_volta(monkeypatch):
    tentativas, pool = _banco_que_acorda(monkeypatch, falhas=6)

    async def cena():
        await database.init_db()
        assert database.get_pool() is None, "subir não pode ficar preso esperando o banco"
        assert not database.banco_no_ar()
        await asyncio.wait_for(database.manter_conexao(asyncio.Event()), 5)

    asyncio.run(cena())
    assert database.get_pool() is pool and database.banco_no_ar()
    assert len(tentativas) == 7


def test_com_banco_no_ar_nao_abre_segundo_pool(monkeypatch):
    tentativas, _ = _banco_que_acorda(monkeypatch, falhas=0)

    async def cena():
        await database.init_db()
        await asyncio.wait_for(database.manter_conexao(asyncio.Event()), 5)

    asyncio.run(cena())
    assert len(tentativas) == 1


def test_sem_endereco_de_banco_nao_fica_tentando(monkeypatch):
    tentativas, _ = _banco_que_acorda(monkeypatch, falhas=0)
    monkeypatch.setattr(database.settings, "DATABASE_URL", "")
    asyncio.run(asyncio.wait_for(database.manter_conexao(asyncio.Event()), 5))
    assert tentativas == []


def test_desligar_interrompe_a_espera(monkeypatch):
    _banco_que_acorda(monkeypatch, falhas=10**6)
    monkeypatch.setattr(database, "_ESPERAS_S", (3600,))

    async def cena():
        parar = asyncio.Event()
        laco = asyncio.create_task(database.manter_conexao(parar))
        await asyncio.sleep(0.05)
        parar.set()
        await asyncio.wait_for(laco, 2)

    asyncio.run(cena())


def test_health_diz_que_o_banco_esta_fora_sem_pedir_reinicio(monkeypatch):
    """Segue 200: com 503 o Docker reiniciaria a API em laço numa queda longa."""
    from app import main

    fora = asyncio.run(main.health())
    monkeypatch.setattr(database, "_pool", Pool())
    no_ar = asyncio.run(main.health())
    assert (fora["status"], fora["banco"]) == ("ok", False)
    assert no_ar["banco"] is True


def test_o_lifespan_liga_a_reconexao():
    import inspect

    from app import main
    assert "manter_conexao(" in inspect.getsource(main.lifespan)
