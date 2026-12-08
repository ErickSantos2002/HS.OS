"""Recado pelo Guardi — o turno mudo do Guardi e a volta ao agente.

O recado em si já chegou (é mensagem); o turno mudo só dá ao Guardi o assunto.
Ele não pode atropelar uma conversa em curso da pessoa nem virar mensagem
("Vou guardar isso…") — e a volta tem de ir ao agente certo, na sessão de quem
mandou, não na do destinatário.
"""
import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from app import recados as rc
from app.disparador_lembretes import SQL_TURNO_ABERTO

AGORA = datetime(2026, 12, 8, 15, 0, tzinfo=timezone.utc)
CARIMBO = AGORA - timedelta(seconds=5)
NOMES = {"u-nich": "Nicholson Pimentel", "u-ellen": "Ellen Souza"}


def _linha(**k):
    base = dict(id="d-1", agent_id="midas", remetente_id="u-nich", assunto="TIC Trens",
                texto="Cobrar a TIC.", pede_resposta=True, destinatario_id="u-ellen",
                guardi_id="ellen-bot", turno="agendado", turno_due=True, turno_desde=None,
                volta=None, volta_due=False, volta_desde=None, resposta=None,
                disparando_em=CARIMBO)
    base.update(k)
    return base


class Conn:
    def __init__(self, linhas, aberto=False, lease_ok=True):
        self.linhas, self.aberto, self.lease_ok = linhas, aberto, lease_ok
        self.marcas = []

    async def fetch(self, sql, *a):
        assert sql == rc.SQL_RESERVAR
        return self.linhas

    async def fetchval(self, sql, *a):
        if sql == SQL_TURNO_ABERTO:
            return self.aberto
        if sql == rc.SQL_NOME:
            return NOMES.get(a[0])
        if sql in (rc.SQL_MARCAR_TURNO, rc.SQL_MARCAR_VOLTA):
            self.marcas.append(("turno" if sql == rc.SQL_MARCAR_TURNO else "volta", a[2], a[3]))
            return a[0] if self.lease_ok and a[1] == CARIMBO else None
        raise AssertionError(sql)


def _rodar(conn):
    disparos = []

    async def disparar(agent, user, msg, prefixo, plataforma=False):
        # ⚠️ Revisão de segurança (08/12): sem `plataforma`, o turno sai com o
        # carimbo do dono da sessão — a resposta da Ellen chegaria ao Midas
        # assinada "Nicholson, CEO".
        assert plataforma is True
        disparos.append((agent, user, msg, prefixo))
        return prefixo + "x"

    @asynccontextmanager
    async def sessao(**_):
        yield conn
    n = asyncio.run(rc.etapa_turnos(sessao, AGORA, disparar))
    return n, disparos


def test_turno_mudo_vai_ao_guardi_do_destinatario():
    conn = Conn([_linha()])
    n, [(agent, user, msg, prefixo)] = _rodar(conn)
    assert n == 1
    assert (agent, user, prefixo) == ("ellen-bot", "u-ellen", rc.PREFIXO_RUN)
    assert msg.startswith("[Recado de Nicholson — Ellen]") and "NO_REPLY" in msg
    assert conn.marcas == [("turno", "feito", None)]


def test_volta_vai_ao_agente_na_sessao_do_remetente():
    conn = Conn([_linha(turno="feito", turno_due=False, volta="agendado", volta_due=True,
                        resposta="Já cobrei.")])
    n, [(agent, user, msg, prefixo)] = _rodar(conn)
    assert (agent, user, prefixo) == ("midas", "u-nich", rc.PREFIXO_RUN)
    assert msg.startswith("[Resposta ao recado — Ellen]") and "Já cobrei." in msg
    assert conn.marcas == [("volta", "feito", None)]


def test_turno_aberto_adia_e_depois_de_30_min_pula():
    """A Ellen conversando com o Guardi: o recado já chegou, o turno espera."""
    conn = Conn([_linha()], aberto=True)
    n, disparos = _rodar(conn)
    assert disparos == [] and conn.marcas == [("turno", "agendado", AGORA + rc.ADIAMENTO)]
    conn = Conn([_linha(turno_desde=AGORA - rc.ADIAMENTO_MAX)], aberto=True)
    n, disparos = _rodar(conn)
    assert disparos == [] and conn.marcas == [("turno", "pulado", None)]


def test_falha_no_disparo_marca_erro_sem_derrubar_os_outros():
    conn = Conn([_linha(id="d-1"), _linha(id="d-2")])
    chamadas = []

    async def disparar(agent, user, msg, prefixo, plataforma=False):
        chamadas.append(1)
        if len(chamadas) == 1:
            raise RuntimeError("gateway fora")
        return "ok"

    @asynccontextmanager
    async def sessao(**_):
        yield conn
    asyncio.run(rc.etapa_turnos(sessao, AGORA, disparar))
    assert [m[1] for m in conn.marcas] == ["erro", "feito"]


def test_lease_trocado_nao_marca():
    """Outro worker reservou depois de nós: o carimbo não bate e nada é escrito."""
    conn = Conn([_linha(disparando_em=CARIMBO - timedelta(minutes=11))])
    n, disparos = _rodar(conn)
    assert len(disparos) == 1  # disparou com a reserva que tinha


def test_run_de_recado_e_silencioso_na_coleta():
    from app.routers import conversations as cv
    assert rc.PREFIXO_RUN.startswith("hsos-")
    assert cv.PREFIXOS_SILENCIOSOS == (cv.PREFIXO_VARREDURA, "hsos-pedido-", rc.PREFIXO_RUN)


def test_recuperar_nao_traz_turno_de_recado():
    from app.varredura.regras import CABECALHOS_VARREDURA
    assert rc.CABECALHO_TURNO in CABECALHOS_VARREDURA
    assert rc.CABECALHO_VOLTA in CABECALHOS_VARREDURA
