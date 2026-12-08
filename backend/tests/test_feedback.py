"""Feedback obrigatório (spec 2026-12-08-feedback-obrigatorio).

O que custa caro: travar o Nicholson (ou o Erick) no sistema por causa de
pesquisa; deixar passar comentário de 20 espaços; travar alguém sem a rodada
estar ligada. A regra inteira mora em `estado`, e é ela que a tela e o 423 do
Guardi leem.
"""
from datetime import datetime, timedelta, timezone

import pytest

from app import feedback as fb

INICIO = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)
CFG = {"rodada": "2026-12", "inicio": INICIO.isoformat(), "aviso_dias": 2, "isentos": ["u-nich", "u-erick"]}
ANA = "u-ana"


def _e(agora, respondidas=(), tem_guardi=True, user=ANA, cfg=CFG):
    return fb.estado(cfg, agora, user, set(respondidas), tem_guardi)


def test_sem_config_ou_antes_do_inicio_nada_muda():
    assert _e(INICIO, cfg=None) == {"hsos": "ok", "guardi": "ok", "prazo": None}
    assert _e(INICIO - timedelta(minutes=1))["hsos"] == "ok"


def test_dois_dias_de_aviso_e_depois_bloqueio():
    e = _e(INICIO + timedelta(days=1))
    assert e["hsos"] == "aviso" and e["guardi"] == "aviso"
    assert e["prazo"] == (INICIO + timedelta(days=2)).isoformat()
    e = _e(INICIO + timedelta(days=2))
    assert e["hsos"] == "bloqueado" and e["guardi"] == "bloqueado"


def test_isento_nunca_bloqueia():
    """O CEO travado no sistema por causa de pesquisa é o pior desfecho possível."""
    for u in ("u-nich", "u-erick"):
        assert _e(INICIO + timedelta(days=30), user=u) == {"hsos": "ok", "guardi": "ok", "prazo": None}


def test_cada_pesquisa_solta_so_a_sua():
    e = _e(INICIO + timedelta(days=3), respondidas={"hsos"})
    assert e["hsos"] == "ok" and e["guardi"] == "bloqueado"
    e = _e(INICIO + timedelta(days=3), respondidas={"guardi"})
    assert e["hsos"] == "bloqueado" and e["guardi"] == "ok"


def test_sem_guardi_so_a_do_hsos():
    e = _e(INICIO + timedelta(days=3), tem_guardi=False)
    assert e["hsos"] == "bloqueado" and e["guardi"] == "ok"


def test_config_malformada_e_desligada():
    assert _e(INICIO + timedelta(days=3), cfg={"rodada": "x"})["hsos"] == "ok"
    assert _e(INICIO + timedelta(days=3), cfg={"inicio": "lixo", "rodada": "x"})["hsos"] == "ok"


def test_validar():
    """Cinco notas de 1 a 5 (055). Zero e seis são fora da escala; quatro ou
    seis respostas significam pergunta trocada de lugar na tela."""
    assert fb.validar("hsos", [1, 2, 3, 4, 5], "  " + "a" * 20 + "  ") == ([1, 2, 3, 4, 5], "a" * 20)
    assert fb.validar("guardi", [5] * 5, "b" * 25) == ([5] * 5, "b" * 25)
    for p, n, c in [("hsos", [0, 3, 3, 3, 3], "a" * 20), ("hsos", [6, 3, 3, 3, 3], "a" * 20),
                    ("hsos", [3] * 4, "a" * 20), ("hsos", [3] * 6, "a" * 20), ("hsos", 8, "a" * 20),
                    ("hsos", [True, 3, 3, 3, 3], "a" * 20), ("hsos", [3] * 5, "a" * 19),
                    ("hsos", [3] * 5, " " * 30), ("outra", [3] * 5, "a" * 20)]:
        with pytest.raises(ValueError):
            fb.validar(p, n, c)


def test_medias_por_pergunta_apontam_o_ponto_fraco():
    """A troca de 0–10 para cinco perguntas existe por isto: ver QUAL ponto puxa
    a nota para baixo. Média só da geral esconderia de novo."""
    r = [{"pesquisa": "guardi", "notas": [5, 1, 4, 4, 5]},
         {"pesquisa": "guardi", "notas": [4, 2, 4, 5, 5]},
         {"pesquisa": "hsos", "notas": [3, 3, 3, 3, 3]}]
    m = fb.medias_de(r)
    assert m["guardi"]["por_pergunta"] == [4.5, 1.5, 4.0, 4.5, 5.0]
    assert m["guardi"]["n"] == 2 and m["guardi"]["media"] == 3.9
    assert m["hsos"]["media"] == 3.0
    vazio = fb.medias_de([])
    assert vazio["hsos"] == {"n": 0, "por_pergunta": [None] * 5, "media": None}


# ── Rota: segundo envio é 409 e não duplica ──────────────────────────────────

def test_rota_segundo_envio_409(monkeypatch):
    import asyncio
    from contextlib import asynccontextmanager
    from fastapi import HTTPException
    from app.routers import feedback as rota

    gravadas = set()

    class C:
        async def fetchval(self, sql, *a):
            if sql == fb.SQL_CONFIG:
                return CFG
            if sql == fb.SQL_INSERIR:
                chave = (a[0], a[1], a[2])
                if chave in gravadas:
                    return None
                gravadas.add(chave)
                return "id"
            if sql == fb.SQL_TEM_GUARDI:
                return True
            raise AssertionError(sql)

        async def fetch(self, sql, *a):
            assert sql == fb.SQL_RESPONDIDAS
            return [{"pesquisa": p} for (u, p, r) in gravadas if u == a[0]]

    @asynccontextmanager
    async def sessao(**_):
        yield C()
    monkeypatch.setattr(rota, "sessao", sessao)
    monkeypatch.setattr(rota, "_agora", lambda: INICIO + timedelta(days=3))

    class U:
        id = ANA
    corpo = rota.RespostaIn(pesquisa="hsos", notas=[4, 4, 2, 5, 4], comentario="Gosto muito, mas é lento às vezes.")
    e = asyncio.run(rota.responder(corpo, U()))
    assert e["hsos"] == "ok" and e["guardi"] == "bloqueado"
    with pytest.raises(HTTPException) as x:
        asyncio.run(rota.responder(corpo, U()))
    assert x.value.status_code == 409
    assert len(gravadas) == 1


# ── Trava do Guardi no servidor ──────────────────────────────────────────────

def test_trava_do_guardi_423_so_quando_bloqueado(monkeypatch):
    """Só a conversa da pessoa com o PRÓPRIO Guardi trava. Lembrete e varredura
    não passam por aqui (vão por `disparar_turno` direto), então continuam."""
    import asyncio
    from contextlib import asynccontextmanager
    from fastapi import HTTPException
    from app.routers import conversations as cv

    bloqueado = {"v": True}

    async def guardi_bloqueado(conn, agent_id, user_id, agora):
        assert (agent_id, user_id) == ("ana-bot", ANA)
        return bloqueado["v"]

    @asynccontextmanager
    async def sessao(**_):
        yield object()
    monkeypatch.setattr(fb, "guardi_bloqueado", guardi_bloqueado)
    monkeypatch.setattr(cv, "sessao", sessao)

    class U:
        id = ANA
    with pytest.raises(HTTPException) as x:
        asyncio.run(cv._exige_feedback_do_guardi("ana-bot", U()))
    assert x.value.status_code == 423 and "avaliação do Guardi" in x.value.detail
    bloqueado["v"] = False
    asyncio.run(cv._exige_feedback_do_guardi("ana-bot", U()))  # passa


def test_os_tres_caminhos_da_pessoa_chamam_a_trava():
    import inspect
    from app.routers import conversations as cv
    for f in (cv.anexar, cv.enviar, cv.comando):
        assert "_exige_feedback_do_guardi" in inspect.getsource(f), f.__name__
    assert "_exige_feedback_do_guardi" not in inspect.getsource(cv.disparar_turno)


def test_config_estranha_nunca_trava_isento_nem_quebra():
    """Revisão final: `isentos` como texto virava conjunto de letras e o CEO
    passava a ser bloqueado; UUID em maiúsculas não casava; `aviso_dias`
    enorme dava 500 em toda mensagem ao Guardi."""
    depois = INICIO + timedelta(days=30)
    texto = {**CFG, "isentos": "u-nich"}
    assert _e(depois, user="u-nich", cfg=texto)["hsos"] == "ok"  # desligada
    maius = {**CFG, "isentos": ["U-NICH"]}
    assert _e(depois, user="u-nich", cfg=maius)["hsos"] == "ok"
    enorme = {**CFG, "aviso_dias": 10**9}
    assert _e(depois, cfg=enorme)["hsos"] == "ok"  # desligada, sem estourar


def test_trava_normaliza_o_agent_id(monkeypatch):
    import asyncio
    from contextlib import asynccontextmanager
    from app.routers import conversations as cv
    vistos = []

    async def guardi_bloqueado(conn, agent_id, user_id, agora):
        vistos.append(agent_id)
        return False

    @asynccontextmanager
    async def sessao(**_):
        yield object()
    monkeypatch.setattr(fb, "guardi_bloqueado", guardi_bloqueado)
    monkeypatch.setattr(cv, "sessao", sessao)

    class U:
        id = ANA
    asyncio.run(cv._exige_feedback_do_guardi("openclaw:Ana-Bot", U()))
    assert vistos == [cv.normalizar_agent_id("openclaw:Ana-Bot")] and vistos[0] != "openclaw:Ana-Bot"
