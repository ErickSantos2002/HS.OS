"""O Guardi lê a transcrição de uma reunião do HSGrowth (#2825, PK-34, 22/12/2026).

A tarefa do HSGrowth traz a transcrição crua (`transcript_raw`), e aquela rota
responde a QUALQUER pessoa logada. Quem aplica "vendedor só vê a sua reunião" é
a página de Reuniões. Por isso a transcrição só sai depois de a reunião aparecer
na lista do dono: sem essa tranca, pedir "a transcrição da 512" abriria a
conversa de um colega com o cliente dele.
"""
import asyncio

import httpx
import pytest

from app import hsgrowth_reunioes as hr
from app.routers import mcp_bot
from tests.test_guardi_hsgrowth import _CTX, _roteia, chave  # noqa: F401

DAILY = ("WEBVTT\n\ntranscript:0\n00:10:16.026 --> 00:10:17.166\n<v>Ana Lima:</v>Bom dia\n\n"
         "transcript:1\n00:10:18.000 --> 00:10:19.000\n<v>Ana Lima:</v>tudo bem?\n\n"
         "transcript:2\n00:10:20.000 --> 00:10:24.000\n<v>Cliente:</v>Preciso de 12 etilômetros\n")
TEAMS = "WEBVTT\r\n\r\n00:00:25.963 --> 00:00:30.243\r\n<v João Silva>Fechamos na sexta.</v>\r\n"


def test_transcricao_vira_conversa_sem_marcacao():
    """Crua, a mediana é de 46 mil caracteres, metade em horários e códigos: o
    Guardi gastaria quatro leituras para ver número de trecho."""
    assert hr.falas(DAILY) == ["Ana Lima: Bom dia tudo bem?", "Cliente: Preciso de 12 etilômetros"]
    assert hr.falas(TEAMS) == ["João Silva: Fechamos na sexta."]
    assert hr.falas("") == [] and hr.falas(None) == []


def test_partes_cobrem_a_conversa_inteira():
    """Resumo feito com a primeira parte só diria que nada foi combinado: a
    decisão costuma estar no fim. A resposta diz se falta parte e qual pedir."""
    tarefa = {"id": 7, "title": "Apresentação", "card_id": 3, "transcript_raw": "\n".join(
        f"<v>P{i % 2}:</v>fala {i} " + "x" * 200 for i in range(300))}
    vistas, parte, voltas = "", 1, 0
    while parte:
        texto, parte = hr.texto_da_transcricao(tarefa, parte)
        assert len(texto) <= 12_000
        vistas += texto
        voltas += 1
    assert voltas > 3 and all(f"fala {i} " in vistas for i in range(300))
    primeira, proxima = hr.texto_da_transcricao(tarefa, 1)
    assert proxima == 2 and "parte 1 de" in primeira and "`parte` = 2" in primeira
    with pytest.raises(ValueError):
        hr.texto_da_transcricao(tarefa, 99)


def test_fala_maior_que_a_parte_nao_some():
    tarefa = {"id": 7, "transcript_raw": "<v>Ana:</v>" + "palavra " * 4000}
    total, parte = 0, 1
    while parte:
        texto, parte = hr.texto_da_transcricao(tarefa, parte)
        total += texto.count("palavra ") + texto.count("palavra\n") + texto.endswith("palavra")
    assert total >= 4000


def test_sem_transcricao_diz_que_nao_ha():
    texto, proxima = hr.texto_da_transcricao({"id": 7, "transcript_raw": None}, 1)
    assert "não tem transcrição" in texto and proxima is None


def _consultar(args):
    return asyncio.run(mcp_bot._hsgrowth(None, "ana-bot", "hsgrowth_consultar", args, dict(_CTX)))


def test_so_entrega_reuniao_que_o_dono_ve(chave, monkeypatch):  # noqa: F811
    tarefa = {"id": 7, "title": "Demo", "card_id": 3, "transcript_raw": DAILY,
              "meeting_ended_at": "2026-12-10T18:00:00Z", "due_date": "2026-12-09T12:00:00Z"}
    lista = {"items": [{"task_id": 8}], "total": 1, "total_pages": 1}
    chamadas = _roteia(monkeypatch, {"/card-tasks/7": tarefa, "/reunioes": lista})
    with pytest.raises(mcp_bot._Recusa, match="não aparece"):
        _consultar({"consulta": "transcricao", "id": "7"})
    # Um dia de folga de cada lado: a data vem em UTC e a página filtra em outro fuso.
    pedida = [c for c in chamadas if "/reunioes" in str(c.url)][0].url.params
    assert (pedida["date_from"], pedida["date_to"]) == ("2026-12-09", "2026-12-11")

    lista["items"].append({"task_id": 7, "cliente": "Vale", "quando": "2026-12-10T18:00:00Z"})
    saida = _consultar({"consulta": "transcricao", "id": "7"})
    assert "12 etilômetros" in saida and "Vale" in saida and "DADO_EXTERNO" in saida
    assert "-->" not in saida


def test_procura_em_todas_as_paginas_da_lista(chave, monkeypatch):  # noqa: F811
    """Dia cheio passa de uma página; parar na primeira recusaria reunião do dono."""
    def h(req):
        if "/card-tasks/" in str(req.url):
            return httpx.Response(200, json={"id": 7, "transcript_raw": DAILY, "due_date": "2026-12-10T10:00:00"})
        p = int(req.url.params["page"])
        return httpx.Response(200, json={"items": [{"task_id": 7 if p == 2 else 1}], "total_pages": 2})
    monkeypatch.setattr(mcp_bot.hsgrowth, "_transporte", httpx.MockTransport(h))
    assert "etilômetros" in _consultar({"consulta": "transcricao", "id": "7"})


def test_lista_de_reunioes_enxuta(chave, monkeypatch):  # noqa: F811
    """A página devolve também os quadros de gestor e os seletores da tela."""
    _roteia(monkeypatch, {"/reunioes": {"items": [{"task_id": 7, "card_id": 3, "cliente": "Vale"}], "total": 1,
                                        "page": 1, "total_pages": 1, "vendedores": [{"id": 1, "nome": "Zé"}],
                                        "por_vendedor": [{"vendedor": "Zé"}]}})
    saida = _consultar({"consulta": "reunioes", "parametros": {"date_from": "2026-12-01"}})
    assert "Vale" in saida and "/cards/3" in saida and "Zé" not in saida
