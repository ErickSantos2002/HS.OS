"""Trocar a `EMAIL_CHAVE_CIFRA` sem derrubar ninguém (23/12/2026).

Até aqui a chave não tinha como ser trocada: com outra no ambiente, nenhum
token de e-mail abria (os 22 Guardis perderiam o Outlook e cada pessoa teria
que reconectar) e as senhas dos conectores de banco viravam lixo. Uma chave que
não se troca é uma chave que, vazando, continua valendo.
"""
import asyncio
import json

import pytest
from cryptography.fernet import Fernet

from app import credenciais, recifra
from app.email import cifra

VELHA, NOVA, OUTRA = (Fernet.generate_key().decode() for _ in range(3))
PARES = [{"key_name": "ro_usuario", "value": "leitor"}, {"key_name": "ro_senha", "value": "s3nh@"}]


def _chaves(monkeypatch, atual, anterior=""):
    monkeypatch.setattr(cifra.settings, "EMAIL_CHAVE_CIFRA", atual)
    monkeypatch.setattr(cifra.settings, "EMAIL_CHAVE_CIFRA_ANTERIOR", anterior)


def test_a_anterior_abre_mas_nunca_fecha(monkeypatch):
    """Se a anterior também fechasse, a troca nunca terminaria."""
    _chaves(monkeypatch, VELHA)
    token, cred = cifra.cifrar("refresh"), credenciais.fechar(PARES)
    _chaves(monkeypatch, NOVA, VELHA)
    assert cifra.decifrar(token) == "refresh"
    assert credenciais.abrir(cred) == PARES
    novo, nova_cred = cifra.cifrar("refresh"), credenciais.fechar(PARES)
    _chaves(monkeypatch, NOVA)
    assert cifra.decifrar(novo) == "refresh"
    assert credenciais.abrir(nova_cred) == PARES
    with pytest.raises(cifra.ErroCifra):
        cifra.decifrar(token)
    with pytest.raises(cifra.ErroCifra):
        credenciais.abrir(cred)


def test_anterior_invalida_acusa_em_vez_de_ser_ignorada(monkeypatch):
    _chaves(monkeypatch, VELHA)
    token = cifra.cifrar("x")
    _chaves(monkeypatch, NOVA, "colei-errado")
    with pytest.raises(cifra.ErroCifra, match="ANTERIOR"):
        cifra.decifrar(token)


class Banco:
    """As três tabelas em memória; o UPDATE só pega se o valor ainda for o lido."""

    def __init__(self, contas, varreduras, conectores):
        self.t = {"email_contas": contas, "varreduras": varreduras, "integrations": conectores}
        self.ao_ler = None

    def _tabela(self, sql):
        return next(d for n, d in self.t.items() if f"public.{n}" in sql)

    async def fetch(self, sql):
        linhas = [{"id": i, "valor": v} for i, v in self._tabela(sql).items()]
        if self.ao_ler:
            self.ao_ler()
        return linhas

    async def execute(self, sql, ident, novo, antigo):
        t = self._tabela(sql)
        igual = json.loads(t[ident]) == json.loads(antigo) if "integrations" in sql else t[ident] == antigo
        if not igual:
            return "UPDATE 0"
        t[ident] = novo
        return "UPDATE 1"


def _banco(monkeypatch):
    _chaves(monkeypatch, VELHA)
    return Banco({"a": cifra.cifrar("refresh-a"), "b": cifra.cifrar("refresh-b")},
                 {"v": cifra.cifrar("resumo")},
                 {"c": json.dumps(credenciais.fechar(PARES)), "vazio": "[]"})


def _rodar(banco, aplicar):
    return asyncio.run(recifra.recifrar(banco, aplicar=aplicar))


def test_ensaio_conta_e_nao_grava(monkeypatch):
    b = _banco(monkeypatch)
    antes = {n: dict(t) for n, t in b.t.items()}
    _chaves(monkeypatch, NOVA, VELHA)
    r = _rodar(b, False)
    assert b.t == antes
    assert r["tabelas"]["email_contas"]["da_anterior"] == 2
    assert r["pode_tirar_a_anterior"] is False


def test_aplicar_deixa_tudo_so_na_nova(monkeypatch):
    b = _banco(monkeypatch)
    _chaves(monkeypatch, NOVA, VELHA)
    r = _rodar(b, True)
    assert r["pode_tirar_a_anterior"] is True
    assert r["tabelas"]["integrations"]["trocados"] == 1
    _chaves(monkeypatch, NOVA)
    assert cifra.decifrar(b.t["email_contas"]["a"]) == "refresh-a"
    assert cifra.decifrar(b.t["varreduras"]["v"]) == "resumo"
    assert credenciais.abrir(b.t["integrations"]["c"]) == PARES
    assert _rodar(b, True)["tabelas"]["email_contas"]["trocados"] == 0


def test_token_renovado_no_meio_nao_e_atropelado(monkeypatch):
    """A Microsoft troca o refresh token a cada uso: gravar o lido por cima
    devolveria um token já queimado, e a pessoa teria que reconectar."""
    b = _banco(monkeypatch)
    _chaves(monkeypatch, NOVA, VELHA)
    b.ao_ler = lambda: b.t["email_contas"].update(a=cifra.cifrar("refresh-renovado"))
    r = _rodar(b, True)
    assert cifra.decifrar(b.t["email_contas"]["a"]) == "refresh-renovado"
    assert r["pode_tirar_a_anterior"] is False   # manda rodar de novo


def test_o_que_nao_abre_fica_como_esta_e_e_contado(monkeypatch):
    b = _banco(monkeypatch)
    _chaves(monkeypatch, OUTRA)
    b.t["email_contas"]["perdido"] = cifra.cifrar("x")
    perdido = b.t["email_contas"]["perdido"]
    _chaves(monkeypatch, NOVA, VELHA)
    r = _rodar(b, True)
    assert r["tabelas"]["email_contas"]["nao_abrem"] == 1
    assert b.t["email_contas"]["perdido"] == perdido


def test_a_resposta_nao_carrega_conteudo(monkeypatch):
    b = _banco(monkeypatch)
    _chaves(monkeypatch, NOVA, VELHA)
    texto = json.dumps(_rodar(b, True))
    assert not any(s in texto for s in ("refresh-", "s3nh@", "leitor", VELHA, NOVA, "gAAAA"))
