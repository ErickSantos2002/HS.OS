"""Excluir conta (PK-15, #2806): o Guardi sai junto, e o log diz quem era.

`agent_profiles.dono_id` é `ON DELETE RESTRICT`: para as ~23 pessoas com
Guardi, a exclusão dava 500 sem explicação. E `notifications` e
`push_subscriptions` não têm FK, então o celular de quem saiu ficava inscrito.
"""
import asyncio

import asyncpg
import pytest
from fastapi import HTTPException

from app.gateway.client import ErroGateway
from app.routers import profiles as rota


class _Admin:
    id = "admin-1"


class Conn:
    def __init__(self, bot="ana-bot", fk=False):
        self.bot, self.fk, self.escritas, self.confirmou = bot, fk, [], None

    def transaction(self):
        conn = self

        class _T:
            async def __aenter__(self):
                return conn

            async def __aexit__(self, tipo, *a):
                conn.confirmou = tipo is None
                return False

        return _T()

    async def fetchrow(self, sql, *a):
        return {"email": "ana@hs.com", "nome": "Ana"}

    async def fetchval(self, sql, *a):
        return self.bot

    async def execute(self, sql, *a):
        self.escritas.append((" ".join(sql.split()), a))
        if self.fk and "auth.users" in sql:
            raise asyncpg.ForeignKeyViolationError("arenas")


@pytest.fixture
def excluir(monkeypatch):
    fora = []

    def rodar(conn, erro=None):
        class _S:
            async def __aenter__(self):
                return conn

            async def __aexit__(self, *a):
                return False

        async def tirar(aid):
            fora.append(aid)
            if erro:
                raise ErroGateway(erro)

        monkeypatch.setattr(rota, "sessao", lambda **k: _S())
        monkeypatch.setattr(rota.guardi_ciclo, "tirar_do_gateway", tirar)
        asyncio.run(rota.excluir_conta("alvo-1", _Admin()))

    rodar.fora = fora
    return rodar


def test_limpa_as_sobras_e_o_guardi(excluir):
    conn = Conn()
    excluir(conn)
    sqls = " ".join(s for s, _ in conn.escritas)
    for t in ("agent_profiles", "notifications", "push_subscriptions", "auth.users"):
        assert f"DELETE FROM {'' if '.' in t else 'public.'}{t}" in sqls, t
    assert excluir.fora == ["ana-bot"] and conn.confirmou


def test_log_guarda_quem_era(excluir):
    """Depois de apagada a conta, o uuid sozinho não diz mais de quem era."""
    conn = Conn(bot=None)
    excluir(conn)
    log = next(a for s, a in conn.escritas if "access_logs" in s)
    assert "ana@hs.com" in log[2] and "Ana" in log[2] and excluir.fora == []


def test_gateway_fora_nao_apaga_nada(excluir):
    conn = Conn()
    with pytest.raises(HTTPException) as e:
        excluir(conn, erro="Connection refused")
    assert e.value.status_code == 502 and conn.confirmou is False


def test_vinculo_no_banco_explica_e_poupa_o_guardi(excluir):
    conn = Conn(fk=True)
    with pytest.raises(HTTPException) as e:
        excluir(conn)
    assert e.value.status_code == 409 and "esativ" in e.value.detail
    assert excluir.fora == [] and conn.confirmou is False
