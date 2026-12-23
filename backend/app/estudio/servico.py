"""Cliente do motor de vídeo (`estudio-video/servico.mjs`, na VPS de vídeo).

Dois erros, e só dois: `EstudioFora` (não configurado, sem resposta, resposta
que não é dele) e `EstudioRecusou` (ele respondeu que não, com o motivo).
⚠️ 401 é `EstudioFora`: chave trocada é problema nosso, não de quem pediu.
"""
from __future__ import annotations

import logging

import httpx

from app.integracoes import ler_segredo

logger = logging.getLogger(__name__)

# Trocado nos testes por `httpx.MockTransport`.
TRANSPORTE: httpx.AsyncBaseTransport | None = None


class EstudioFora(Exception):
    pass


class EstudioRecusou(Exception):
    pass


async def _config() -> tuple[str, str] | None:
    url, token = await ler_segredo("ESTUDIO_URL"), await ler_segredo("ESTUDIO_TOKEN")
    return (url.strip().rstrip("/"), token.strip()) if url and token else None


async def instalado() -> bool:
    return await _config() is not None


async def _postar(rota: str, corpo: dict, espera: float) -> tuple[int, dict]:
    config = await _config()
    if config is None:
        raise EstudioFora("ESTUDIO_URL ou ESTUDIO_TOKEN não configurado")
    url, token = config
    try:
        async with httpx.AsyncClient(transport=TRANSPORTE,
                                     timeout=httpx.Timeout(espera, connect=10)) as cliente:
            r = await cliente.post(f"{url}{rota}", json=corpo,
                                   headers={"Authorization": f"Bearer {token}",
                                            "Accept": "application/json, text/event-stream"})
        dados = r.json()
    except (httpx.HTTPError, ValueError) as e:
        logger.warning("Estúdio não respondeu em %s: %s", rota, type(e).__name__)
        raise EstudioFora(type(e).__name__) from e
    if r.status_code == 401 or not isinstance(dados, dict):
        logger.error("Estúdio respondeu %s em %s: confira ESTUDIO_TOKEN", r.status_code, rota)
        raise EstudioFora(f"resposta {r.status_code}")
    return r.status_code, dados


async def chamar(acao: str, corpo: dict, *, espera: float = 60) -> dict:
    """Uma ação do motor pela rota de administração (`/api`). Quem chama já
    conferiu o acesso: o motor não sabe quem é a pessoa."""
    codigo, dados = await _postar("/api", {**corpo, "acao": acao}, espera)
    if codigo != 200 or not dados.pop("ok", False):
        raise EstudioRecusou(str(dados.get("erro") or f"resposta {codigo}")[:800])
    return dados


async def chamar_ferramenta(argumentos: dict, *, espera: float = 60) -> tuple[list, bool]:
    """`editar_video` pelo MCP do motor, com as travas de etapa dele. Devolve
    `(conteúdo, é_erro)` como veio: texto e imagem."""
    _, dados = await _postar("/mcp", {
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": "editar_video", "arguments": argumentos}}, espera)
    if erro := dados.get("error"):
        raise EstudioRecusou(str((erro or {}).get("message") if isinstance(erro, dict) else erro)[:800])
    resultado = dados.get("result")
    if not isinstance(resultado, dict) or not isinstance(resultado.get("content"), list):
        raise EstudioFora("resposta sem conteúdo")
    return resultado["content"], bool(resultado.get("isError"))
