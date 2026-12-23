"""Tira do registro do uvicorn a credencial que viaja no endereço.

⚠️ O navegador não deixa o WebSocket mandar cabeçalho, então o token de login vai
em `/ws?token=` — e o uvicorn grava o endereço completo a cada conexão. Pelo mesmo
caminho passam o token da TV (`?t=`), o `code` do login Microsoft e a assinatura
dos MCP por agente, que é fixa.

⚠️ **São dois registros**: o HTTP sai em `uvicorn.access` e o WebSocket em
`uvicorn.error`. Filtro só no primeiro não pega o `/ws`.

Credencial nova na URL: acrescente o nome do parâmetro em `_PARAMETRO`.
"""
import logging
import re

_PARAMETRO = re.compile(
    r"([?&](?:token|t|access_?token|refresh_?token|id_token|ticket|code|state|key|api_?key|secret|senha|password)=)"
    r"[^&#\s\"']+", re.IGNORECASE)
# `/mcp/<nome>/{agent_id}/{assinatura}`
_ASSINATURA = re.compile(r"(/mcp/[^/\s?]+/[^/\s?]+/)[^/\s?\"']+")


def sem_credencial(texto: str) -> str:
    return _ASSINATURA.sub(r"\1…", _PARAMETRO.sub(r"\1…", texto))


class SemCredencial(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple) and record.args:
            record.args = tuple(sem_credencial(a) if isinstance(a, str) else a for a in record.args)
        elif not record.args and isinstance(record.msg, str):
            record.msg = sem_credencial(record.msg)
        return True


def instalar() -> None:
    # No logger que emite, e não no pai: filtro de logger não vale para os filhos.
    for nome in ("uvicorn.error", "uvicorn.access"):
        registro = logging.getLogger(nome)
        if not any(isinstance(f, SemCredencial) for f in registro.filters):
            registro.addFilter(SemCredencial())
