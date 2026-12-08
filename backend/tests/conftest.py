"""O cache do `agents.list` é estado de módulo (`app/gateway/client.py`): sem
limpar entre testes, um teste receberia a lista falsa que outro guardou, e o
resultado dependeria da ordem em que rodaram."""
import pytest

from app.gateway import client as _gc


@pytest.fixture(autouse=True)
def _cache_agents_list_limpo():
    _gc.invalidar_agents_list()
    yield
    _gc.invalidar_agents_list()
