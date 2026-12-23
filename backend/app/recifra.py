"""Troca da `EMAIL_CHAVE_CIFRA`: passa o que está guardado para a chave nova.

Roteiro em `docs/claude/acesso-e-autorizacao.md`. Com a chave nova em
`EMAIL_CHAVE_CIFRA` e a velha em `EMAIL_CHAVE_CIFRA_ANTERIOR`, tudo segue
abrindo; aqui se regrava cada valor com a nova, e então a velha pode sair.

⚠️ **O UPDATE só pega se o valor ainda for o que foi lido.** A Microsoft troca
o refresh token a cada uso: gravar por cima o lido devolveria um token queimado.
O que escapar aparece em `da_anterior` e sai na próxima rodada.

⚠️ A resposta tem só contagens. Tabela nova com dado cifrado entra em `_TABELAS`.
"""
from __future__ import annotations

import json

from app import credenciais
from app.email import cifra
from app.email.cifra import ErroCifra


def _token(valor: str) -> str | None:
    """O valor recifrado, ou `None` se já está na chave atual."""
    return None if cifra.na_chave_atual(valor) else cifra.cifrar(cifra.decifrar(valor))


def _conector(valor: str) -> str | None:
    estrutura = json.loads(valor)
    if credenciais.na_chave_atual(estrutura):
        return None
    return json.dumps(credenciais.fechar(credenciais.abrir(estrutura)))


_TABELAS = {
    "email_contas": (
        "SELECT user_id::text AS id, refresh_cifrado AS valor FROM public.email_contas",
        "UPDATE public.email_contas SET refresh_cifrado = $2 WHERE user_id = $1::uuid AND refresh_cifrado = $3",
        _token),
    "varreduras": (
        "SELECT id::text AS id, resumo_cifrado AS valor FROM public.varreduras WHERE resumo_cifrado IS NOT NULL",
        "UPDATE public.varreduras SET resumo_cifrado = $2 WHERE id = $1::uuid AND resumo_cifrado = $3",
        _token),
    "integrations": (
        "SELECT id::text AS id, credentials::text AS valor FROM public.integrations WHERE credentials IS NOT NULL",
        "UPDATE public.integrations SET credentials = $2::text::jsonb "
        "WHERE id = $1::uuid AND credentials = $3::text::jsonb",
        _conector),
}


async def recifrar(conn, *, aplicar: bool) -> dict:
    tabelas = {}
    for nome, (ler, gravar, trocar) in _TABELAS.items():
        c = {"total": 0, "na_atual": 0, "da_anterior": 0, "trocados": 0, "nao_abrem": 0}
        for linha in await conn.fetch(ler):
            c["total"] += 1
            try:
                novo = trocar(linha["valor"])
            except ErroCifra:
                c["nao_abrem"] += 1
                continue
            if novo is None:
                c["na_atual"] += 1
            elif aplicar and await conn.execute(gravar, linha["id"], novo, linha["valor"]) == "UPDATE 1":
                c["trocados"] += 1
            else:
                c["da_anterior"] += 1
        tabelas[nome] = c
    return {"aplicado": aplicar, "tabelas": tabelas,
            "pode_tirar_a_anterior": not any(c["da_anterior"] for c in tabelas.values())}
