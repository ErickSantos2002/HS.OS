"""O registro do uvicorn não guarda credencial que viaja no endereço.

⚠️ **O navegador não deixa o WebSocket mandar cabeçalho**, então o token de login
vai em `/ws?token=`. O uvicorn grava o endereço completo a cada conexão, e em
23/12/2026 os logs da API tinham o token (7 dias de validade) de todo mundo que
abria o sistema. O filtro do escritório não pegava: o WebSocket é registrado em
`uvicorn.error`, não em `uvicorn.access`.

Pelo mesmo caminho passavam o token da TV, o `code` do login Microsoft e a
assinatura dos MCP por agente — esta última fixa, sem prazo para vencer.
"""
import logging

import pytest

from app.log_sem_credencial import SemCredencial, sem_credencial


def _websocket(caminho: str) -> logging.LogRecord:
    return logging.LogRecord("uvicorn.error", logging.INFO, "", 0,
                             '%s - "WebSocket %s" [accepted]', ("1.2.3.4:5", caminho), None)


def _http(caminho: str) -> logging.LogRecord:
    return logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                             ("1.2.3.4:5", "GET", caminho, "1.1", 200), None)


def test_websocket_sai_sem_o_token_e_com_o_resto():
    r = _websocket("/ws?token=eyJ.SEGREDO.x-_y&canais=a%2Cb&tabelas=mensagens")
    assert SemCredencial().filter(r) is True
    assert r.getMessage() == '1.2.3.4:5 - "WebSocket /ws?token=…&canais=a%2Cb&tabelas=mensagens" [accepted]'


@pytest.mark.parametrize("caminho", [
    "/ws?canais=a&token=SEGREDO",
    "/qualquer?TOKEN=SEGREDO",
    "/warroom/feed?t=SEGREDO",
    "/auth/microsoft/callback?code=SEGREDO&state=SEGREDO&session_state=1",
    "/email/oauth/callback?state=SEGREDO&code=SEGREDO",
    "/x?accessToken=SEGREDO&access_token=SEGREDO&key=SEGREDO",
    "/mcp/email/erick-bot/SEGREDO",
    "/mcp/estudio/cora/SEGREDO?x=1",
])
def test_nenhuma_credencial_conhecida_sobra(caminho):
    r = _http(caminho)
    SemCredencial().filter(r)
    assert "SEGREDO" not in r.getMessage()
    assert r.args[4] == 200


def test_texto_ja_montado_tambem_e_limpo():
    r = logging.LogRecord("uvicorn.error", logging.INFO, "", 0, "falhou em /ws?token=SEGREDO agora", None, None)
    SemCredencial().filter(r)
    assert r.getMessage() == "falhou em /ws?token=… agora"


@pytest.mark.parametrize("caminho", ["/gifs?q=gato&offset=2", "/mcp/wiki", "/conversations/x?limite=5&agent=t"])
def test_o_que_nao_e_credencial_fica(caminho):
    assert sem_credencial(caminho) == caminho


def test_toda_rota_com_assinatura_no_caminho_esta_coberta():
    """MCP novo que ponha a assinatura no caminho tem de cair no filtro."""
    from app.main import app
    rotas = [c for c in app.openapi()["paths"] if "{assinatura}" in c]
    assert rotas
    for rota in rotas:
        caminho = rota.replace("{agent_id}", "nina").replace("{assinatura}", "SEGREDO")
        assert "SEGREDO" not in sem_credencial(caminho), rota


@pytest.mark.parametrize("nome", ["uvicorn.error", "uvicorn.access"])
def test_instalado_nos_dois_registros_do_uvicorn(nome):
    import app.main  # noqa: F401 — instala ao importar
    assert any(isinstance(f, SemCredencial) for f in logging.getLogger(nome).filters)


def test_500_e_422_nao_gravam_a_assinatura(caplog, monkeypatch):
    """Os dois registram o caminho por conta própria, fora do uvicorn."""
    import asyncio

    from fastapi.exceptions import RequestValidationError
    from starlette.requests import Request

    from app import erros_de_pedido
    from app.erros import ErroInternoMiddleware
    from app.main import registrar_validacao

    gravados = []
    monkeypatch.setattr(erros_de_pedido, "disparar", lambda *a, **k: gravados.append(k))
    pedido = Request({"type": "http", "method": "POST", "path": "/mcp/bot/nina/SEGREDO", "query_string": b"",
                      "headers": [], "scheme": "http", "server": ("x", 80)})

    async def quebra(_):
        raise RuntimeError("x")

    async def roda():
        await ErroInternoMiddleware(app=None).dispatch(pedido, quebra)
        await registrar_validacao(pedido, RequestValidationError([]))

    with caplog.at_level(logging.WARNING):
        asyncio.run(roda())
    assert "500 em POST /mcp/bot/nina/…" in caplog.text and "422 em POST /mcp/bot/nina/…" in caplog.text
    assert "SEGREDO" not in caplog.text and "SEGREDO" not in str(gravados)
