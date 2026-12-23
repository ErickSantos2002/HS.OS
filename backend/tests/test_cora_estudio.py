"""A Cora com o estúdio (#2801): o único agente do DN.OS que ganhou ferramenta.

⚠️ Ela lê fala de vídeo e nome de arquivo que vêm de fora. Por isso a troca é
seca: entra o estúdio, SAI a internet. E o escopo dela mora em código porque
pausar e religar pela ficha o refaz do zero — sem isto, o botão a devolveria ao
escopo dos outros 18, sem estúdio e com `web_search`.
"""
import asyncio
import copy
import json
import re

import pytest

from app.agentes import dnos
from app.agentes.dnos import cora_estudio as ce
from app.escopo_mcp import nega
from app.estudio import catalogo, guias
from app.gateway.client import ErroGateway
from app.routers import mcp_estudio as m
from app.routers.integracoes import escopo_mcp_do_agente
from tests.test_agentes_dnos import _Falso, _roda
from tests.test_radar import MIDAS, SERVIDORES

BLOCOS = {"empresa": "E" * 4000, "time": "T" * 4300}
COM = {**SERVIDORES, ce.SERVIDOR: {"url": "x", "toolFilter": {"include": list(ce.FERRAMENTAS)}}}


def test_escopo_e_so_o_estudio_e_o_alerta():
    t = dnos.escopo("cora", MIDAS, COM)
    assert t["profile"] == "minimal"
    assert set(t["alsoAllow"]) == {"mcp__hsos-alerta__avisar_administrador", "bundle-mcp",
                                   "mcp__hsos-estudio-cora__editar_video", "mcp__hsos-estudio-cora__guia_de_edicao"}
    assert {"web_search", "web_fetch", "x_search", "exec", "write", "cron", "read", "sessions_send"} <= set(t["deny"])
    assert dnos.fechado("cora", t, COM)


@pytest.mark.parametrize("troca", [
    lambda t: {**t, "alsoAllow": t["alsoAllow"] + ["web_search"]},
    lambda t: {**t, "alsoAllow": [x for x in t["alsoAllow"] if "estudio" not in x]},
    lambda t: {**t, "deny": [d for d in t["deny"] if d != "web_search"]},
    lambda t: {**t, "deny": [d for d in t["deny"] if d != "read"]},
    lambda t: {**t, "deny": [d for d in t["deny"] if "datacorehs" not in d]},
    lambda t: {**t, "deny": t["deny"] + ["hsos-estudio-cora__*"]},
    lambda t: {**t, "profile": "coding"}])
def test_qualquer_folga_reprova(troca):
    assert not dnos.fechado("cora", troca(dnos.escopo("cora", MIDAS, COM)), COM)


def test_sem_o_servidor_do_estudio_nao_liga():
    assert not dnos.fechado("cora", dnos.escopo("cora", MIDAS, SERVIDORES), SERVIDORES)
    d = _Falso()
    with pytest.raises(ErroGateway, match="hsos-estudio-cora"):
        _roda(_ligar(d))
    assert "cora" not in d.agentes and d.status["cora"] == "inactive"


async def _ligar(d):
    from app.agentes import dnos_ciclo
    await dnos_ciclo.ligar(["cora"], d)


def test_pausar_e_religar_mantem_o_escopo(monkeypatch):
    from app.agentes import dnos_ciclo
    d = _Falso()
    original = d.config

    async def config():
        conf, h = await original()
        conf = copy.deepcopy(conf)
        conf["mcp"]["servers"][ce.SERVIDOR] = COM[ce.SERVIDOR]
        return conf, h
    monkeypatch.setattr(d, "config", config)
    _roda(_ligar(d))
    antes = d.agentes["cora"]["tools"]
    assert dnos.fechado("cora", antes, COM)
    _roda(dnos_ciclo.pausar("cora", d))
    assert "cora" not in d.agentes
    _roda(_ligar(d))
    assert d.agentes["cora"]["tools"] == antes and d.status["cora"] == "active"


def test_os_outros_dezoito_nao_mudam_e_nao_enxergam_o_estudio():
    for aid in set(dnos.CATALOGO) - {"cora"}:
        assert dnos.escopo(aid, MIDAS, SERVIDORES) == _escopo_de_antes(aid)
        t = dnos.escopo(aid, MIDAS, COM)
        assert dnos.fechado(aid, t, COM)
        assert all(nega(t["deny"], f"hsos-estudio-cora__{f}") for f in ce.FERRAMENTAS)


def _escopo_de_antes(aid):
    from app.agentes.radar import ALERTA, BUNDLE, DENY_OBRIGATORIO, PERFIL
    deny = [d for d in MIDAS["deny"] if d != "web_search"]
    t = {"profile": PERFIL, "alsoAllow": [ALERTA, "web_search", BUNDLE],
         "deny": deny + [d for d in ("web_fetch", *DENY_OBRIGATORIO) if d not in deny]}
    t = escopo_mcp_do_agente(aid, t, SERVIDORES)
    t["deny"] = [d for d in t["deny"] if d != "web_search"]
    t["deny"] += [d for d in ("web_fetch", *DENY_OBRIGATORIO) if d not in t["deny"]]
    return t


def test_recalculo_do_escopo_nao_empresta_o_estudio_a_ninguem():
    sujo = {**MIDAS, "alsoAllow": MIDAS["alsoAllow"] + ["mcp__hsos-estudio-cora__editar_video"]}
    t = escopo_mcp_do_agente("midas", sujo, COM)
    assert not any("hsos-estudio" in x for x in t["alsoAllow"])
    assert all(nega(t["deny"], f"hsos-estudio-cora__{f}") for f in ce.FERRAMENTAS)
    dela = dnos.escopo("cora", MIDAS, COM)
    assert dnos.fechado("cora", escopo_mcp_do_agente("cora", dela, COM), COM), "publicar outro servidor não pode tirá-la"


# ── o que ela lê sobre si mesma ──────────────────────────────────────────────
def test_arquivos_nao_prometem_o_que_ela_nao_tem():
    arq = dnos.arquivos("cora", BLOCOS)
    assert dnos.marca("cora") in arq["AGENTS.md"] and dnos.marca("cora") != dnos.marca("kira")
    assert "guia_de_edicao" in arq["AGENTS.md"] and "editar_video" in arq["AGENTS.md"]
    tudo = "".join(arq.values())
    for sobra in ("web_search", "@@", "dn.os", "dnos-", "não consigo abrir", "Imagens e vídeos gerados por IA"):
        assert sobra not in tudo, sobra
    assert "Atendo o **Nicholson**" not in arq["USER.md"], "ela atende quem está na lista do estúdio"
    assert all(len(c) <= 20_000 for c in arq.values()) and len(arq["USER.md"]) <= 4_000
    assert "E" * 4000 in arq["AGENTS.md"] and "T" * 4300 in arq["AGENTS.md"]


@pytest.mark.parametrize("parte", guias.PARTES)
def test_guia_cabe_na_resposta_e_nao_fala_do_que_falta(parte):
    """O gateway corta resposta de ferramenta em 64 mil caracteres (32 mil em modelo
    de janela menor), no meio e sem erro: guia cortado perde regra sem ninguém ver."""
    t = guias.guia(parte)
    assert 3_000 < len(t) < 30_000
    assert not re.search(r"dn\.(ia|os|estudio)|dnos-estudio|dnia-day|Rodrigo|turn_id|Higgsfield|minds?\b|/var/lib", t)
    acoes = set(re.findall(r'acao: "([a-z_]+)"', t))
    assert acoes <= m.ACOES_DA_CORA, acoes - m.ACOES_DA_CORA


def test_guia_e_ferramenta_e_nao_pede_pessoa():
    r = asyncio.run(m.executar("cora", "guia_de_edicao", {"parte": "edicao"}))
    assert r == ([{"type": "text", "text": guias.guia("edicao")}], False)
    assert asyncio.run(m.executar("cora", "guia_de_edicao", {"parte": "../x"}))[1] is True
    assert {f["name"] for f in m.FERRAMENTAS} == set(ce.FERRAMENTAS)


# ── o catálogo cabe na resposta ──────────────────────────────────────────────
CAT = {"ok": True, "estilos_de_edicao": [{"id": "aula", "nome": "Aula", "quando": "Tutorial", "receita": "x" * 40_000}],
       "efeitos": [{"id": "seta", "nome": "Seta", "descricao": "Aponta", "parametros": [{"chave": "x"}]},
                   {"id": "numero", "nome": "Número", "descricao": "Conta", "parametros": [{"chave": "valor"}]}],
       "cenas_animadas": {"como_funciona": ["c" * 5000], "modelos": [
           {"id": "topico", "nome": "Tópico", "descricao": "Item", "codigo": "k" * 60_000, "campos": [{"chave": "termo"}]}]},
       "como_usar": "assim"}


def test_catalogo_sem_busca_e_um_indice():
    r = catalogo.aparar({}, CAT)
    assert r["efeitos"][0] == {"id": "seta", "nome": "Seta", "descricao": "Aponta"}
    assert r["estilos_de_edicao"][0]["quando"] == "Tutorial" and r["cenas_animadas"][0]["id"] == "topico"
    assert len(json.dumps(r)) < 3000 and "busca" in r["para_ver_os_campos"]


def test_catalogo_com_busca_traz_os_campos_so_do_pedido():
    r = catalogo.aparar({"busca": "seta, topico,nada"}, CAT)
    assert r["itens"]["seta"]["parametros"] and r["itens"]["topico"]["campos"]
    assert "codigo" not in r["itens"]["topico"] and r["nao_achei"] == ["nada"]
    com_codigo = catalogo.aparar({"receita": "motion", "busca": "topico"}, CAT)
    assert com_codigo["itens"]["topico"]["codigo"] and com_codigo["como_funciona"]


def test_animacoes_prontas_passam_direto():
    assert catalogo.aparar({"receita": "animacoes", "busca": "lista"}, {"animacoes": [1]}) == {"animacoes": [1]}
