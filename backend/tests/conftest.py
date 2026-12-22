"""O cache do `agents.list` é estado de módulo (`app/gateway/client.py`): sem
limpar entre testes, um teste receberia a lista falsa que outro guardou, e o
resultado dependeria da ordem em que rodaram."""
from contextlib import asynccontextmanager

import pytest

from app import memoria_guardi as _mg
from app.gateway import client as _gc


@pytest.fixture(autouse=True)
def _cache_agents_list_limpo():
    _gc.invalidar_agents_list()
    yield
    _gc.invalidar_agents_list()


@pytest.fixture(autouse=True)
def _memoria_sem_banco(monkeypatch):
    """A trava da memória do Guardi vive no Postgres, que a suíte não tem."""
    @asynccontextmanager
    async def livre(bot):
        yield
    monkeypatch.setattr(_mg, "_trava_do_banco", livre)
