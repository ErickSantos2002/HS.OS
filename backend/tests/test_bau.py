"""Baú de anotações e aviso de senha do Guardi (#2828, PK-38, 22/12/2026).

Placa, medida e código iam para o `MEMORY.md`, que entra em TODO turno e tem
teto: cada anotação solta tirava lugar do que ele precisa saber sempre. E nada
impedia guardar uma senha ali, em texto puro, lida por cada turno.
"""
import asyncio
from datetime import datetime, timezone

import asyncpg
import pytest
from fastapi import HTTPException

from app import bau
from app.dependencies import Usuario
from app.parece_senha import parece_senha
from app.routers import acoes as rota
from app.routers import mcp_bot as m
from tests.test_mcp_bot import DONO, Conn, _run, amb  # noqa: F401

EU = Usuario(DONO, "ti@x", "colaborador")


# Os exemplos são inventados.
@pytest.mark.parametrize("texto", [
    "a senha do wifi é visitante2026",
    "Senha: Abc@1234",
    "minha senha do GestorHS é girassol",
    "password = hunter2",
    "login ana senha ana123",
    "o pin do cofre é 4821",
    "token da API: 9f8a7b6c5d4e",
    "a chave é sk-abcdefghijklmnop1234",
    "cartão 4111 1111 1111 1111 validade 12/29",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln",
])
def test_reconhece_o_que_parece_senha(texto):
    assert parece_senha(texto)


@pytest.mark.parametrize("texto", [
    "placa do carro ABC1D23",
    "a sala mede 4,20 x 3,80",
    "não me mande senha por e-mail",
    "trocar a senha do e-mail toda segunda",
    "a senha é pessoal",
    "CNPJ da Vale 33.592.510/0001-54",
    "nota fiscal 35261212345678000199550010000012341000012345",
    "token de calibração venceu em 12/2026",
    "o pino do etilômetro é o de 12 mm",
    "prefere relatório na sexta",
    "telefone do Zé: (31) 99999-1234",
    "série do aparelho 1234567890123456",
])
def test_nao_implica_com_anotacao_comum(texto):
    """Recusa à toa ensina a pessoa a não pedir."""
    assert not parece_senha(texto)


def test_procura_sem_acento_e_pela_melhor():
    notas = [{"id": 1, "texto": "Placa do carro da expedição ABC1D23"}, {"id": 2, "texto": "medida da sala: 4,20"},
             {"id": 3, "texto": "placa da moto XYZ9"}]
    assert [n["id"] for n in bau.procurar(notas, "PLACA expedicao")] == [1]
    # Sem nenhuma com tudo, vale a que tem mais palavras: "placa do caminhão" ainda acha as placas.
    assert [n["id"] for n in bau.procurar(notas, "placa do caminhão")] == [1, 3]
    assert bau.procurar(notas, "garantia") == []


class Banco(Conn):
    def __init__(self, falta=False):
        super().__init__()
        self.falta, self.notas, self.n = falta, [], 0

    async def _ver(self, sql):
        if self.falta and "guardi_notas" in sql:
            raise asyncpg.UndefinedTableError("guardi_notas")

    async def fetch(self, sql, *a):
        await self._ver(sql)
        return [n for n in reversed(self.notas) if n["user_id"] == a[0]]

    async def fetchval(self, sql, *a):
        await self._ver(sql)
        if "INSERT INTO public.guardi_notas" in sql:
            self.n += 1
            self.notas.append({"id": self.n, "user_id": a[0], "texto": a[1],
                               "criado_em": datetime(2026, 12, 22, 12, tzinfo=timezone.utc)})
            return self.n
        if "DELETE FROM public.guardi_notas" in sql:
            achei = [n for n in self.notas if n["user_id"] == a[0] and n["id"] == a[1]]
            self.notas = [n for n in self.notas if n not in achei]
            return achei[0]["texto"] if achei else None
        if "count(*)" in sql:
            return sum(n["user_id"] == a[0] for n in self.notas)
        return None


@pytest.fixture
def banco(amb, monkeypatch):  # noqa: F811
    amb["conn"] = b = Banco()
    monkeypatch.setattr(rota, "sessao", lambda **k: b)
    return b


def test_guarda_no_bau_e_nao_na_memoria(banco, amb):  # noqa: F811
    texto, erro = _run("lembrar", {"fato": "placa ABC1D23", "onde": "bau"})
    assert not erro and "baú" in texto and amb["gravado"] is None
    achado, erro = _run("lembrar", {"procurar": "placa"})
    assert not erro and "ABC1D23" in achado and "[1]" in achado and "22/12/2026" in achado


def test_troca_e_apaga_so_nota_do_dono(banco):
    _run("lembrar", {"fato": "sala 4,20", "onde": "bau"})
    banco.notas.append({"id": 50, "user_id": "outra", "texto": "da outra", "criado_em": datetime.now(timezone.utc)})
    assert _run("lembrar", {"apagar_nota": 50})[1]
    texto, erro = _run("lembrar", {"fato": "sala 4,50", "onde": "bau", "apagar_nota": 1})
    assert not erro and "4,20" in texto
    assert [n["texto"] for n in banco.notas] == ["da outra", "sala 4,50"]


def test_senha_e_recusada_nos_dois_lugares(banco, amb):  # noqa: F811
    for onde in ("memoria", "bau"):
        texto, erro = _run("lembrar", {"fato": "a senha do wifi é visitante2026", "onde": onde})
        assert erro and "FortiPAM" in texto and "visitante2026" not in texto
    assert banco.notas == [] and amb["gravado"] is None


def test_sem_a_tabela_diz_e_nao_perde_calado(banco):
    banco.falta = True
    texto, erro = _run("lembrar", {"fato": "placa ABC1D23", "onde": "bau"})
    assert erro and "ainda não está ligado" in texto
    assert asyncio.run(rota.ver_notas(EU)) == {"ativo": False, "notas": [], "total": 0}


def test_teto_de_notas(banco, monkeypatch):
    monkeypatch.setattr(bau, "MAX_NOTAS", 1)
    _run("lembrar", {"fato": "a", "onde": "bau"})
    texto, erro = _run("lembrar", {"fato": "b", "onde": "bau"})
    assert erro and "cheio" in texto


def test_a_tela_lista_procura_e_apaga(banco):
    _run("lembrar", {"fato": "placa ABC1D23", "onde": "bau"})
    _run("lembrar", {"fato": "sala 4,20", "onde": "bau"})
    r = asyncio.run(rota.ver_notas(EU, q="placa"))
    assert r["total"] == 2 and [n["texto"] for n in r["notas"]] == ["placa ABC1D23"]
    assert asyncio.run(rota.apagar_nota(1, EU))["total"] == 1
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.apagar_nota(1, EU))
    assert e.value.status_code == 404
