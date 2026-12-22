"""Escopo do `hsos-recado-<agente>` — cada especialista enxerga só o seu.

A entrada leva na URL o HMAC do id do agente: enxergar a de outro é preparar
recado EM NOME do outro ("via Nina" saindo do Radar). E o Guardi nunca a vê —
o recado é de especialista para Guardi, não de Guardi para Guardi.
"""
from app.escopo_mcp import nega
from app.bots_pessoais import tools_do_bot
from app.routers.integracoes import escopo_mcp_do_agente

F = "preparar_recado"
SERVIDORES = {
    "hsos-alerta": {"toolFilter": {"include": ["avisar_administrador"]}},
    "hsos-recado-midas": {"toolFilter": {"include": [F]}},
    "hsos-recado-nina": {"toolFilter": {"include": [F]}},
}


def test_proprio_recado_no_alsoallow_e_de_outro_negado():
    t = escopo_mcp_do_agente("midas", {"profile": "coding", "alsoAllow": [f"mcp__hsos-recado-nina__{F}"]},
                             SERVIDORES)
    assert f"mcp__hsos-recado-midas__{F}" in t["alsoAllow"]
    assert f"mcp__hsos-recado-nina__{F}" not in t["alsoAllow"]
    assert nega(t["deny"], f"hsos-recado-nina__{F}")
    assert not nega(t["deny"], f"hsos-recado-midas__{F}")


def test_agente_sem_entrada_nao_ganha_nenhuma():
    t = escopo_mcp_do_agente("flow", {"profile": "coding"}, SERVIDORES)
    assert not [x for x in t.get("alsoAllow") or [] if "hsos-recado-" in x]
    assert all(nega(t["deny"], f_) for f_ in {f"hsos-recado-midas__{F}", f"hsos-recado-nina__{F}"})


def test_guardi_nunca_enxerga_recado():
    t = tools_do_bot(SERVIDORES, "ellen-bot")
    assert all(nega(t["deny"], f_) for f_ in {f"hsos-recado-midas__{F}", f"hsos-recado-nina__{F}"})
    assert not [x for x in t["alsoAllow"] if "hsos-recado-" in x]


def test_rodar_o_escopo_do_midas_de_novo_nao_perde_o_recado():
    """O `midas_escopo` recalcula a partir das tools da `iris`: o recado tem de
    voltar pelo `escopo_mcp_do_agente`, senão cada republicação o tiraria."""
    from app.agentes.midas_escopo import escopo_final
    t = escopo_final({"profile": "coding", "alsoAllow": [], "deny": []}, SERVIDORES)
    assert f"mcp__hsos-recado-midas__{F}" in t["alsoAllow"]
    assert not nega(t["deny"], f"hsos-recado-midas__{F}")


# ── O script de publicação ───────────────────────────────────────────────────

import importlib.util  # noqa: E402
import pathlib  # noqa: E402

_SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "publicar-recado-mcp.py"
_spec = importlib.util.spec_from_file_location("publicar_recado_mcp", _SCRIPT)
pub = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pub)

CONF = {
    "mcp": {"servers": {
        "hsos-relatorios": {"url": "https://api.hs/mcp/relatorios", "headers": {"Authorization": "x"},
                            "toolFilter": {"include": ["publicar_pagina"]}},
        "hsos-alerta": {"url": "https://api.hs/mcp/alerta", "toolFilter": {"include": ["avisar_administrador"]}},
    }},
    "agents": {"list": [{"id": "midas", "tools": {"profile": "coding"}},
                        {"id": "radar", "tools": {"profile": "coding", "alsoAllow": ["web_fetch"]}},
                        {"id": "erick-bot", "tools": {"profile": "minimal"}},
                        {"id": "velho", "tools": {"profile": "coding"}}]},
}


def test_script_declara_so_os_seis_e_fecha_o_resto():
    patch, novos = pub.montar_patch(CONF, "segredo", "token", bots={"erick-bot"}, com_email=set())
    assert sorted(novos) == ["hsos-recado-midas", "hsos-recado-radar"]  # só quem existe no gateway
    e = novos["hsos-recado-midas"]
    assert e["url"].startswith("https://api.hs/mcp/recado/midas/") and e["toolFilter"] == {"include": [F]}
    assert e["headers"] == {"Authorization": "Bearer token"}
    depois = {**CONF["mcp"]["servers"], **novos}
    novo_conf = {"mcp": {"servers": depois}, "agents": {"list": patch["agents"]["list"]}}
    assert pub.conferir(novo_conf, novos, {"erick-bot"}, set())
    agentes = {a["id"]: a["tools"] for a in patch["agents"]["list"]}
    assert f"mcp__hsos-recado-radar__{F}" in agentes["radar"]["alsoAllow"]
    assert "web_fetch" in agentes["radar"]["alsoAllow"]  # o ofício do Radar não some
    assert nega(agentes["velho"]["deny"], f"hsos-recado-midas__{F}")
    assert nega(agentes["erick-bot"]["deny"], f"hsos-recado-midas__{F}")
