"""Reunião no Outlook pelo Guardi (PK-36, #2655): horário livre, marcar e remarcar.

O que estes testes trancam: convite saindo sem o clique do dono (o Outlook avisa
todo mundo na hora e não tem volta), horário "livre" de quem não deu para ler, e
o e-mail de quem já está conectado caindo por causa de uma permissão nova.
"""
import asyncio
import json
from datetime import datetime, timedelta

import httpx
import pytest

from app import acoes
from app.agenda import reuniao
from app.agenda.regras import FUSO
from app.email import contas, graph
from app.routers import mcp_bot as m
from tests.test_mcp_bot import DONO, _run, agenda, amb  # noqa: F401 — fixtures


def _em(dia, h, mi=0):
    return datetime(2026, 11, dia, h, mi, tzinfo=FUSO)


# ── a conta ──────────────────────────────────────────────────────────────────

def test_horarios_livres_junta_as_agendas_e_respeita_o_expediente():
    # 10/11/2026 é terça. Um ocupado 9–10, outro 9h30–12h: juntos tomam 9–12.
    ocupados = [(_em(10, 9), _em(10, 10)), (_em(10, 9, 30), _em(10, 12))]
    livres = reuniao.horarios_livres(ocupados, _em(10, 0), _em(11, 0), timedelta(minutes=60))
    assert livres == [(_em(10, 8), _em(10, 9)), (_em(10, 12), _em(10, 18))]


def test_horarios_livres_pula_fim_de_semana_e_o_que_ja_passou():
    # 13/11 sexta, 14 e 15 fim de semana, 16 segunda.
    livres = reuniao.horarios_livres([], _em(13, 17, 10), _em(17, 0), timedelta(minutes=30))
    assert livres == [(_em(13, 17, 30), _em(13, 18)), (_em(16, 8), _em(16, 18))]


# ── o Graph ──────────────────────────────────────────────────────────────────

@pytest.fixture
def rede(monkeypatch):
    est = {"pedidos": [], "resposta": lambda r: httpx.Response(200, json={})}

    def tratar(r):
        est["pedidos"].append(r)
        return est["resposta"](r)
    monkeypatch.setattr(graph, "_transporte", httpx.MockTransport(tratar))
    return est


def test_disponibilidade_separa_quem_nao_deu_para_ler(rede):
    """Agenda que o Graph recusou NÃO é agenda livre."""
    rede["resposta"] = lambda r: httpx.Response(200, json={"value": [
        {"scheduleId": "a@hs.com", "scheduleItems": [
            {"status": "busy", "start": {"dateTime": "2026-11-10T09:00:00.0000000"},
             "end": {"dateTime": "2026-11-10T10:00:00.0000000"}},
            {"status": "free", "start": {"dateTime": "2026-11-10T11:00:00.0000000"},
             "end": {"dateTime": "2026-11-10T12:00:00.0000000"}}]},
        {"scheduleId": "b@hs.com", "error": {"message": "sem acesso"}}]})
    blocos = asyncio.run(graph.disponibilidade("t", ["a@hs.com", "b@hs.com"], _em(10, 0), _em(11, 0)))
    ocupados, sem_leitura = reuniao.ocupacao(blocos, ["a@hs.com", "b@hs.com", "c@hs.com"])
    assert ocupados == [(_em(10, 9), _em(10, 10))]
    assert sem_leitura == ["b@hs.com", "c@hs.com"]
    r = rede["pedidos"][0]
    assert r.url.path.endswith("/me/calendar/getSchedule") and "E. South America" in r.headers["Prefer"]


def test_criar_evento_leva_teams_convidados_e_chave_contra_repeticao(rede):
    asyncio.run(graph.criar_evento("t", {"titulo": "Alinhamento", "inicio": "2026-11-10T14:00",
                                         "fim": "2026-11-10T14:30", "convidados": ["a@hs.com"],
                                         "online": True, "pauta": "Preços", "chave": "k1"}))
    corpo = json.loads(rede["pedidos"][0].content)
    assert corpo["transactionId"] == "k1" and corpo["isOnlineMeeting"] is True
    assert corpo["attendees"] == [{"emailAddress": {"address": "a@hs.com"}, "type": "required"}]
    assert corpo["start"] == {"dateTime": "2026-11-10T14:00:00", "timeZone": "E. South America Standard Time"}


def test_sem_permissao_de_escrita_o_email_continua(rede, monkeypatch):
    """O escopo novo é pedido só na hora da reunião. Recusado, o refresh gravado
    fica como estava: a pessoa não pode perder o e-mail por isto."""
    class C:
        async def fetchrow(self, sql, *a):
            return {"conta": "eu@hs.com", "refresh_cifrado": "x", "escopos": None}

        async def execute(self, *a):
            raise AssertionError("não pode regravar a conta")
    monkeypatch.setattr(contas, "decifrar", lambda x: "refresh")
    rede["resposta"] = lambda r: httpx.Response(400, json={"error": "invalid_grant"})
    with pytest.raises(contas.SemPermissaoReuniao):
        asyncio.run(contas.access_reuniao(C(), "u"))
    assert "Calendars.ReadWrite" in httpx.QueryParams(rede["pedidos"][0].content.decode())["scope"]
    assert "Calendars.ReadWrite" not in graph.url_autorizacao("s").replace("Calendars.Read.Shared", "")


# ── as ferramentas ───────────────────────────────────────────────────────────

@pytest.fixture
def outlook_livre(amb, agenda, monkeypatch):  # noqa: F811
    amb["conn"].email_ligado = True
    est = {"blocos": [], "eventos": [], "gravados": []}

    async def acesso(conn, uid):
        assert uid == DONO
        return "t", "eu@hs.com"

    async def disp(access, emails, de, ate):
        est["emails"] = emails
        return est["blocos"] or [{"scheduleId": e, "scheduleItems": []} for e in emails]

    async def cal(access, conta, de, ate):
        return est["eventos"]

    async def pessoas(conn):
        return [{"nome": "Lara Cocri", "email": "lara@hs.com"}, {"nome": "João Silva", "email": "joao.s@hs.com"},
                {"nome": "João Souza", "email": "joao.z@hs.com"}]

    async def grava(access, p):
        est["gravados"].append(p)
        return {"webLink": "https://outlook/x"}
    monkeypatch.setattr(contas, "access_reuniao", acesso)
    monkeypatch.setattr(graph, "disponibilidade", disp)
    monkeypatch.setattr(graph, "calendario", cal)
    monkeypatch.setattr(graph, "criar_evento", grava)
    monkeypatch.setattr(m, "_colegas", pessoas)
    return est


def test_horarios_consulta_o_dono_e_os_colegas(amb, outlook_livre):
    texto, erro = _run("agenda_horarios", {"com": ["Lara"], "duracao": 60, "de": "2026-11-10", "ate": "2026-11-10"})
    assert not erro, texto
    assert outlook_livre["emails"] == ["eu@hs.com", "lara@hs.com"]
    assert "ter 10/11" in texto and "08:00–18:00" in texto and amb["pendentes"] == []


def test_nome_ambiguo_pergunta_em_vez_de_escolher(amb, outlook_livre):
    texto, erro = _run("agenda_horarios", {"com": ["João"]})
    assert erro and "João Silva" in texto and "João Souza" in texto


def test_marcar_so_prepara_o_cartao(amb, outlook_livre):
    texto, erro = _run("agenda_reuniao", {"titulo": "Alinhamento", "quando": "2026-11-10T14:00", "duracao": 30,
                                          "com": ["Lara", "cliente@fora.com.br"], "online": True})
    assert not erro, texto
    assert "não diga que foi feito" in texto and outlook_livre["gravados"] == []
    [(sistema, acao, p, resumo)] = amb["pendentes"]
    assert (sistema, acao) == ("outlook", "agenda_reuniao")
    assert p["convidados"] == ["lara@hs.com", "cliente@fora.com.br"]
    assert (p["inicio"], p["fim"]) == ("2026-11-10T14:00", "2026-11-10T14:30") and p["chave"]
    assert "10/11 às 14:00" in resumo


def test_marcar_em_cima_de_compromisso_avisa(amb, outlook_livre):
    outlook_livre["blocos"] = [{"scheduleId": "eu@hs.com", "scheduleItems": []},
                               {"scheduleId": "lara@hs.com", "scheduleItems": [
                                   {"status": "busy", "start": {"dateTime": "2026-11-10T14:00:00"},
                                    "end": {"dateTime": "2026-11-10T15:00:00"}}]}]
    texto, erro = _run("agenda_reuniao", {"titulo": "X", "quando": "2026-11-10T14:00", "com": ["Lara"]})
    assert not erro and "Ocupado nesse horário: lara@hs.com" in texto
    assert amb["pendentes"][0][2]["_exibir"]["ocupados"] == ["lara@hs.com"]


def test_reuniao_no_passado_recusa(amb, outlook_livre):
    texto, erro = _run("agenda_reuniao", {"titulo": "X", "quando": "2026-11-08T14:00"})
    assert erro and "passou" in texto and amb["pendentes"] == []


def _evento_bruto(**k):
    return {"id": "EV1", "subject": "Alinhamento", "isOrganizer": True, "showAs": "busy",
            "start": {"dateTime": "2026-11-10T09:00:00"}, "end": {"dateTime": "2026-11-10T09:45:00"}, **k}


def test_remarcar_acha_pelo_horario_e_mantem_a_duracao(amb, outlook_livre):
    outlook_livre["eventos"] = [_evento_bruto()]
    texto, erro = _run("agenda_reuniao", {"remarcar_de": "2026-11-10T09:00", "quando": "2026-11-11T10:00"})
    assert not erro, texto
    p = amb["pendentes"][0][2]
    assert p["evento_id"] == "EV1" and p["fim"] == "2026-11-11T10:45" and p["titulo"] == "Alinhamento"


def test_remarcar_reuniao_de_outra_pessoa_recusa(amb, outlook_livre):
    """Mudar o convite de outro organizador só mexe na cópia do dono: os demais
    continuariam no horário antigo."""
    outlook_livre["eventos"] = [_evento_bruto(isOrganizer=False)]
    texto, erro = _run("agenda_reuniao", {"remarcar_de": "2026-11-10T09:00", "quando": "2026-11-11T10:00"})
    assert erro and "organiz" in texto and amb["pendentes"] == []


def test_sem_liberacao_diz_isso_e_nao_prepara(amb, outlook_livre, monkeypatch):
    async def nega(conn, uid):
        raise contas.SemPermissaoReuniao("x")
    monkeypatch.setattr(contas, "access_reuniao", nega)
    texto, erro = _run("agenda_reuniao", {"titulo": "X", "quando": "2026-11-10T14:00"})
    assert erro and "ainda não foi liberad" in texto and amb["pendentes"] == []


# ── o clique ─────────────────────────────────────────────────────────────────

def test_clique_depois_da_hora_nao_convida_ninguem(monkeypatch):
    """Cartão esquecido: confirmar amanhã mandaria convite para ontem."""
    monkeypatch.setattr(acoes, "_agora", lambda: _em(12, 9))
    with pytest.raises(acoes.taskhs.ErroSistema, match="passou"):
        asyncio.run(acoes.EXECUTORES[("outlook", "agenda_reuniao")](
            "eu@hs.com", "b", {"titulo": "X", "inicio": "2026-11-10T14:00", "fim": "2026-11-10T14:30",
                               "convidados": [], "chave": "k"}, dono=DONO))
