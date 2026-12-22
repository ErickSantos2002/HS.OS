"""Tempo e tokens por resposta (#2811, PK-22)."""
import asyncio
from contextlib import asynccontextmanager

import asyncpg

from app import velocidade as v


def _msg(role, seq, ini, fim=None, **k):
    return {"role": role, "timestamp": ini, "__openclaw": {"seq": seq, "recordTimestampMs": fim or ini}, **k}


# Turno real de 22/12 (só os horários): uma chamada com ferramentas e outra com o texto.
TURNO = [
    _msg("assistant", 298, 1000, 1500, model="velho", usage={"output": 9999}),
    _msg("user", 299, 10_000),
    _msg("assistant", 300, 12_000, 13_000, model="deepseek-chat", stopReason="toolUse",
         usage={"input": 273, "output": 381, "cacheRead": 34432}),
    _msg("custom", 301, 14_000), _msg("toolResult", 302, 14_500),
    _msg("assistant", 303, 15_000, 18_000, model="deepseek-chat", stopReason="stop",
         usage={"input": 1159, "output": 70, "cacheRead": 35072, "cacheWrite": 5}),
]


def test_separa_modelo_ferramentas_e_preparo():
    m = v.calcular(TURNO, 298, 9_000)
    assert (m["total_ms"], m["modelo_ms"], m["ferramentas_ms"]) == (8_000, 4_000, 2_000)
    assert (m["tokens_entrada"], m["tokens_cache"], m["tokens_saida"]) == (1437, 69504, 451)
    assert m["modelo"] == "deepseek-chat" and m["passos"] == 2


def test_turno_maior_que_a_janela_nao_inventa_a_divisao():
    """O histórico vem cortado em 40: sem a pergunta na fatia, somar as fases
    culparia o preparo por passos que só não foram lidos."""
    m = v.calcular(TURNO[2:], 298, 9_000)
    assert m["total_ms"] == 9_000 and m["modelo_ms"] is None and m["ferramentas_ms"] is None


def test_sem_horario_nao_mede():
    assert v.calcular([], 0, 1) is None
    assert v.calcular([{"role": "assistant", "content": "x"}], 0, 1) is None
    assert v.calcular(TURNO[2:], 298, None) is None


def test_medir_nunca_derruba_a_resposta(monkeypatch):
    """A resposta já está gravada; um erro aqui viraria erro para a pessoa."""
    for erro in (asyncpg.UndefinedTableError("x"), RuntimeError("x")):
        @asynccontextmanager
        async def quebrada(**_):
            raise erro
            yield
        monkeypatch.setattr(v, "sessao", quebrada)
        asyncio.run(v.gravar(run_id="r", message_id="m", agent_id="nina", user_id="u", rotina=False,
                             mensagens=TURNO, corte=298, enviado_ms=1))


def test_fases_somam_cem_e_somem_sem_medida():
    base = {"respostas": 2, "soma_total": 3000, "soma_modelo": 2000, "soma_ferramentas": 500}
    assert v._linha(base)["fases"] == {"modelo": 67, "ferramentas": 17, "preparo": 16}
    assert v._linha({**base, "soma_total": None, "soma_modelo": None, "soma_ferramentas": None})["fases"] is None


def test_sem_a_migracao_a_aba_diz_que_nao_esta_ativa():
    class C:
        async def fetchrow(self, *_):
            raise asyncpg.UndefinedTableError("x")
    assert asyncio.run(v.relatorio(C(), None, None))["ativo"] is False
