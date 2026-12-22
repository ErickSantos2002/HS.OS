"""Consumo por setor, pessoa e tipo, com teto do mês (PK-42, #2833, 22/12/2026).

O Analytics dizia quanto cada agente gastou, e não quem estava por trás: com um
Guardi por pessoa, "o que cresceu este mês?" não tinha resposta. E o gasto só era
visto quando alguém abria a tela, ou na fatura.
"""
import asyncio
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from decimal import Decimal

import pytest

from app import consumo


def _l(atual, setor, pessoa, custo, tipo="dm", agente="nina", dia=date(2026, 12, 20), tokens=100, sem=0):
    return {"atual": atual, "dia": dia, "setor": setor, "pessoa": pessoa, "tipo": tipo,
            "agente": agente, "custo": Decimal(str(custo)), "tokens": tokens, "sem_preco": sem}


LINHAS = [
    _l(True, "Vendas", "Ana", 3), _l(True, "Vendas", "Bia", 1), _l(False, "Vendas", "Ana", 1),
    _l(True, None, None, 2, tipo="cron", agente="midas"), _l(False, "TI", "Caio", 5),
]


def test_soma_por_setor_com_a_variacao():
    r = consumo.montar(LINHAS)
    assert r["total"] == {"custo": 6.0, "antes": 6.0, "tokens": 300, "sem_preco": 0}
    assert [(x["nome"], x["custo"], x["antes"]) for x in r["setores"]] == [
        ("Vendas", 4.0, 1.0), ("Rotinas da casa", 2.0, 0.0), ("TI", 0.0, 5.0)]
    assert r["tipos"][0]["nome"] == "Conversa"


def test_quem_mais_cresceu_so_traz_quem_cresceu():
    r = consumo.montar(LINHAS)
    assert [(x["nome"], x["cresceu"]) for x in r["cresceram"]] == [("Ana", 2.0), ("Rotinas da casa", 2.0), ("Bia", 1.0)]


def test_linha_do_tempo_e_do_periodo_atual():
    r = consumo.montar(LINHAS)
    assert r["dias"] == [{"dia": "2026-12-20", "setores": {"Vendas": 4.0, "Rotinas da casa": 2.0}}]


def test_vazio():
    r = consumo.montar([])
    assert r["setores"] == [] and r["cresceram"] == [] and r["total"]["custo"] == 0


@pytest.mark.parametrize("bruto, esperado", [
    (None, {"teto_mensal": None, "aviso_pct": 80, "caro_no_dia": None}),
    ('{"teto_mensal": 150, "aviso_pct": 70, "caro_no_dia": 5}', {"teto_mensal": 150.0, "aviso_pct": 70, "caro_no_dia": 5.0}),
    ('{"teto_mensal": "x", "aviso_pct": 500, "caro_no_dia": -1}', {"teto_mensal": None, "aviso_pct": 80, "caro_no_dia": None}),
    ("lixo", {"teto_mensal": None, "aviso_pct": 80, "caro_no_dia": None}),
])
def test_config_torta_vira_desligado(bruto, esperado):
    assert consumo.ler_config(bruto) == esperado


def test_marcas_do_teto():
    """Salto de 0 a 100% entre dois ciclos avisa uma vez, pela marca maior."""
    cfg = {"teto_mensal": 100.0, "aviso_pct": 80, "caro_no_dia": None}
    assert consumo.marcas(cfg, 79) == []
    assert consumo.marcas(cfg, 85) == [80]
    assert consumo.marcas(cfg, 130) == [80, 100]


class _Conn:
    def __init__(self, config, gasto=0, caras=(), reservadas=()):
        self.config, self.gasto, self.caras, self.reservadas = config, gasto, caras, set(reservadas)

    async def fetchval(self, sql, *a):
        if "INSERT" in sql:
            nova = a[0] not in self.reservadas
            self.reservadas.add(a[0])
            return nova or None
        if "sum(" in sql:
            return self.gasto
        return self.config if a[0] == consumo.CHAVE else None

    async def fetch(self, *_):
        return list(self.caras)


def _rodar(monkeypatch, conn):
    avisos = []

    @asynccontextmanager
    async def _sessao(**_):
        yield conn

    async def _avisar(_agente, assunto, detalhe, _gravidade):
        avisos.append((assunto, detalhe))

    monkeypatch.setattr(consumo, "sessao", _sessao)
    asyncio.run(consumo.vigiar(datetime(2026, 12, 22, 15, tzinfo=timezone.utc), avisar=_avisar))
    return avisos


def test_sem_configurar_ninguem_e_avisado(monkeypatch):
    assert _rodar(monkeypatch, _Conn(None, gasto=9999)) == []


def test_avisa_o_teto_uma_vez(monkeypatch):
    conn = _Conn('{"teto_mensal": 100}', gasto=Decimal("15"))   # 15 × 5,80 = 87
    avisos = _rodar(monkeypatch, conn)
    assert len(avisos) == 1 and "87%" in avisos[0][0] and "R$ 87,00" in avisos[0][1]
    assert _rodar(monkeypatch, conn) == []


def test_conversas_caras_saem_num_aviso_so(monkeypatch):
    caras = [{"chave": f"agent:nina:{i}", "agente": "Nina", "pessoa": "Ana", "tipo": "dm", "custo": Decimal("2")} for i in range(3)]
    avisos = _rodar(monkeypatch, _Conn('{"caro_no_dia": 5}', caras=caras))
    assert len(avisos) == 1 and avisos[0][1].count("Nina") == 3


def test_falha_nao_derruba_o_coletor(monkeypatch):
    @asynccontextmanager
    async def _sessao(**_):
        raise RuntimeError("banco fora")
        yield
    monkeypatch.setattr(consumo, "sessao", _sessao)
    asyncio.run(consumo.vigiar())


def test_sql_nao_soma_duas_vezes():
    from app.coletor_uso import SEM_DOBRA
    assert all(SEM_DOBRA in s for s in (consumo.SQL_LINHAS, consumo.SQL_MES, consumo.SQL_CARAS))
