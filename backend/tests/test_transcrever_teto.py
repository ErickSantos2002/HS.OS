"""Teto do áudio em `/ia/transcrever` (spec 2026-12-08-campo-de-mensagem).

O que custaria: áudio enorme subindo inteiro para a OpenAI só para voltar um
413 genérico, que a tela traduzia como "Falha na transcrição" — sem dizer que
o problema era o tamanho. E ler o arquivo inteiro na memória antes de recusar.
"""
import asyncio

import pytest
from fastapi import HTTPException

from app.routers import ia


class Arquivo:
    filename = "audio.webm"
    content_type = "audio/webm"

    def __init__(self, tamanho):
        self.tamanho = tamanho
        self.pedido = None

    async def read(self, n=-1):
        self.pedido = n
        return b"x" * (self.tamanho if n < 0 else min(n, self.tamanho))


def test_acima_do_teto_e_413_sem_chamar_a_openai(monkeypatch):
    async def nunca():
        raise AssertionError("não devia buscar a chave nem chamar a OpenAI")
    monkeypatch.setattr(ia, "_chave", nunca)
    arq = Arquivo(ia.MAX_AUDIO_BYTES + 10)
    with pytest.raises(HTTPException) as x:
        asyncio.run(ia.transcrever(arq, None))
    assert x.value.status_code == 413 and "25 MB" in x.value.detail
    # Lê só um byte além do teto, não o arquivo inteiro.
    assert arq.pedido == ia.MAX_AUDIO_BYTES + 1


def test_vazio_continua_texto_vazio():
    assert asyncio.run(ia.transcrever(Arquivo(0), None)) == {"text": ""}
