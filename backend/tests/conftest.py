"""O cache do `agents.list` é estado de módulo (`app/gateway/client.py`): sem
limpar entre testes, um teste receberia a lista falsa que outro guardou, e o
resultado dependeria da ordem em que rodaram."""
from contextlib import asynccontextmanager

import pytest
from cryptography.fernet import Fernet

from app import memoria_guardi as _mg
from app.email import cifra as _cifra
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


@pytest.fixture(autouse=True)
def _chave_de_cifra_descartavel(monkeypatch):
    """Quatro testes só passavam por causa do `.env` de quem desenvolve: o
    primeiro CI, sem `.env`, reprovou (22/12/2026). E nenhum teste deve cifrar
    com a chave de verdade."""
    monkeypatch.setattr(_cifra.settings, "EMAIL_CHAVE_CIFRA", Fernet.generate_key().decode())
    monkeypatch.setattr(_cifra.settings, "EMAIL_CHAVE_CIFRA_ANTERIOR", "")
