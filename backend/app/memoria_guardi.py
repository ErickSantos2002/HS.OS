"""A memória do Guardi (`MEMORY.md`): achar, trocar, juntar e medir (#2683).

As funções são puras: recebem e devolvem o conteúdo do arquivo. Cada anotação é uma linha
`- dd/mm/aaaa: texto`; o que não for anotação nunca é tocado.

⚠️ O arquivo entra em TODO turno do Guardi e acima do teto do gateway (20.000)
é cortado em silêncio. O nosso teto fica abaixo dele, com folga.
"""
from __future__ import annotations

import asyncio
import re
from collections import defaultdict
from contextlib import asynccontextmanager

from app.database import sessao

CABECALHO = "# MEMORY.md"
TETO = 10_000
AVISO = 0.8     # a partir daqui o Guardi é avisado para juntar anotações

_DATA = re.compile(r"^\d{2}/\d{2}/\d{4}:\s*")


_locais: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)


@asynccontextmanager
async def _trava_do_banco(bot: str):
    async with sessao(role="service_role") as conn:
        await conn.execute("SELECT pg_advisory_xact_lock(hashtext('memoria_guardi'), hashtext($1))", bot)
        yield


@asynccontextmanager
async def trava(bot: str):
    """Ler → mudar → gravar é uma coisa só: o modelo chama `lembrar` em paralelo
    e a tela pode estar aberta ao mesmo tempo.

    ⚠️ A API roda em 2 processos: quem garante é a trava do banco. A local só
    evita que cada chamada na fila segure uma conexão do pool.
    """
    async with _locais[bot]:
        async with _trava_do_banco(bot):
            yield


def linhas(conteudo: str) -> list[str]:
    return [l[2:] for l in conteudo.splitlines() if l.startswith("- ")]


def data_de(linha: str) -> str:
    m = _DATA.match(linha)
    return m.group(0) if m else ""


def _chave(texto: str) -> str:
    """Sem marcador, data, caixa nem espaço repetido: é o que diz se dois
    textos são a mesma anotação."""
    t = re.sub(r"\s+", " ", texto or "").strip().removeprefix("- ")
    return _DATA.sub("", t).rstrip(".").casefold()


def achar(conteudo: str, texto: str) -> str | None:
    """A anotação que `texto` descreve: igual, ou a ÚNICA que o contém."""
    alvo = _chave(texto)
    if not alvo:
        return None
    todas = linhas(conteudo)
    iguais = [l for l in todas if _chave(l) == alvo]
    if iguais:
        return iguais[0]
    contem = [l for l in todas if alvo in _chave(l)]
    return contem[0] if len(contem) == 1 else None


def tem_igual(conteudo: str, texto: str) -> bool:
    return any(_chave(l) == _chave(texto) for l in linhas(conteudo))


def acrescentar(conteudo: str, linha: str) -> str:
    return (conteudo or CABECALHO).rstrip("\n") + f"\n- {linha}\n"


def trocar(conteudo: str, antigas: list[str], nova: str | None) -> str:
    """Tira as `antigas` (texto exato) e põe `nova` no lugar da primeira."""
    faltam, saida, posta = list(antigas), [], False
    for l in conteudo.splitlines():
        if l.startswith("- ") and l[2:] in faltam:
            faltam.remove(l[2:])
            if nova and not posta:
                saida.append(f"- {nova}")
                posta = True
            continue
        saida.append(l)
    return "\n".join(saida) + "\n"


def juntar(conteudo: str, copia: str) -> tuple[str, list[str]]:
    """Restaura uma cópia: só entra o que ainda não está. Nada sai."""
    entraram = []
    for l in linhas(copia):
        if _chave(l) and not tem_igual(conteudo, l):
            conteudo = acrescentar(conteudo, l)
            entraram.append(l)
    return conteudo, entraram


def uso_pct(conteudo: str) -> int:
    return round(100 * len(conteudo) / TETO)
