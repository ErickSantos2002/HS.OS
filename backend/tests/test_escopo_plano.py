"""Escopo do `hsos-plano-nina` — só a Nina o enxerga, e ela perde o recado avulso.

A URL leva o HMAC do id: enxergar a entrada é preparar plano em nome da Nina,
saindo da caixa do CEO. E duas ferramentas que fazem recado (o avulso e o do
plano) confundiriam o modelo — e o avulso tem um Enviar próprio, fora do plano.
"""
import importlib.util
import pathlib

from app import recados
from app.escopo_mcp import nega
from app.bots_pessoais import tools_do_bot
from app.routers.integracoes import escopo_mcp_do_agente

P = "preparar_plano_de_envio"
R = "preparar_recado"
SERVIDORES = {
    "hsos-alerta": {"toolFilter": {"include": ["avisar_administrador"]}},
    "hsos-recado-midas": {"toolFilter": {"include": [R]}},
    "hsos-recado-nina": {"toolFilter": {"include": [R]}},
    "hsos-plano-nina": {"toolFilter": {"include": [P]}},
}


def test_nina_com_plano_perde_o_recado():
    t = escopo_mcp_do_agente("nina", {"profile": "coding", "alsoAllow": [f"mcp__hsos-recado-nina__{R}"]},
                             SERVIDORES)
    assert f"mcp__hsos-plano-nina__{P}" in t["alsoAllow"]
    assert f"mcp__hsos-recado-nina__{R}" not in t["alsoAllow"]
    assert nega(t["deny"], f"hsos-recado-nina__{R}")
    assert not nega(t["deny"], f"hsos-plano-nina__{P}")


def test_outro_agente_nao_ve_o_plano_da_nina():
    t = escopo_mcp_do_agente("midas", {"profile": "coding", "alsoAllow": [f"mcp__hsos-plano-nina__{P}"]},
                             SERVIDORES)
    assert f"mcp__hsos-plano-nina__{P}" not in t["alsoAllow"]
    assert nega(t["deny"], f"hsos-plano-nina__{P}")
    assert f"mcp__hsos-recado-midas__{R}" in t["alsoAllow"]  # o recado do Midas fica


def test_guardi_nao_ve_o_plano():
    t = tools_do_bot(SERVIDORES, "ellen-bot")
    assert nega(t["deny"], f"hsos-plano-nina__{P}")
    assert not [x for x in t["alsoAllow"] if "hsos-plano-" in x]


def test_nina_saiu_da_lista_do_recado_avulso():
    """Senão o `publicar-recado-mcp.py`, rodado de novo, devolveria a ela o
    recado com Enviar próprio — a porta que o plano fechou."""
    assert "nina" not in recados.AGENTES_COM_RECADO


_SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "publicar-plano-mcp.py"
_spec = importlib.util.spec_from_file_location("publicar_plano_mcp", _SCRIPT)
pub = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pub)

CONF = {
    "mcp": {"servers": {
        "hsos-relatorios": {"url": "https://api.hs/mcp/relatorios", "headers": {"Authorization": "x"},
                            "toolFilter": {"include": ["publicar_pagina"]}},
        "hsos-recado-nina": {"url": "https://api.hs/mcp/recado/nina/abc", "toolFilter": {"include": [R]}},
    }},
    "agents": {"list": [{"id": "nina", "tools": {"profile": "coding",
                                                 "alsoAllow": [f"mcp__hsos-recado-nina__{R}"]}},
                        {"id": "midas", "tools": {"profile": "coding"}},
                        {"id": "erick-bot", "tools": {"profile": "minimal"}}]},
}


def test_script_publica_o_plano_e_tira_o_recado_da_nina():
    patch, novos = pub.montar_patch(CONF, "segredo", "token", bots={"erick-bot"}, com_email=set())
    assert sorted(novos) == ["hsos-plano-nina"]
    e = novos["hsos-plano-nina"]
    from app.routers.integracoes import FERRAMENTAS_PLANO
    assert e["url"].startswith("https://api.hs/mcp/plano/nina/")
    assert e["toolFilter"] == {"include": list(FERRAMENTAS_PLANO)}
    assert patch["mcp"]["servers"]["hsos-recado-nina"] is None
    depois = {k: v for k, v in {**CONF["mcp"]["servers"], **patch["mcp"]["servers"]}.items() if v is not None}
    novo_conf = {"mcp": {"servers": depois}, "agents": {"list": patch["agents"]["list"]}}
    assert pub.conferir(novo_conf, novos, {"erick-bot"}, set())
    agentes = {a["id"]: a["tools"] for a in patch["agents"]["list"]}
    assert f"mcp__hsos-plano-nina__{P}" in agentes["nina"]["alsoAllow"]
    assert f"mcp__hsos-recado-nina__{R}" not in agentes["nina"]["alsoAllow"]
    assert nega(agentes["midas"]["deny"], f"hsos-plano-nina__{P}")
    assert nega(agentes["erick-bot"]["deny"], f"hsos-plano-nina__{P}")
    for f in FERRAMENTAS_PLANO:  # a leitura da caixa do CEO: só a Nina
        assert f"mcp__hsos-plano-nina__{f}" in agentes["nina"]["alsoAllow"]
        assert nega(agentes["midas"]["deny"], f"hsos-plano-nina__{f}")
        assert nega(agentes["erick-bot"]["deny"], f"hsos-plano-nina__{f}")
    # conferir reprova se a Nina ficar só com o plano, sem a leitura
    agentes["nina"]["alsoAllow"].remove("mcp__hsos-plano-nina__email_ler")
    assert not pub.conferir(novo_conf, novos, {"erick-bot"}, set())


def test_nina_le_o_email_do_nicholson_pelo_mesmo_servidor_e_ninguem_mais():
    """Leitura do e-mail do Nicholson (09/12, pedido do Erick): as três
    ferramentas moram no `hsos-plano-nina`, com a mesma trava do plano. Ver a
    entrada é ler a caixa do CEO — só a Nina, e ela com as quatro."""
    from app.routers.integracoes import FERRAMENTAS_PLANO
    assert FERRAMENTAS_PLANO == (P, "email_caixas", "email_listar", "email_ler")
    srv = {**SERVIDORES, "hsos-plano-nina": {"toolFilter": {"include": list(FERRAMENTAS_PLANO)}}}
    nina = escopo_mcp_do_agente("nina", {"profile": "coding"}, srv)
    midas = escopo_mcp_do_agente("midas", {"profile": "coding"}, srv)
    for f in FERRAMENTAS_PLANO:
        assert f"mcp__hsos-plano-nina__{f}" in nina["alsoAllow"]
        assert not nega(nina["deny"], f"hsos-plano-nina__{f}")
        assert nega(midas["deny"], f"hsos-plano-nina__{f}")
        assert f"mcp__hsos-plano-nina__{f}" not in midas["alsoAllow"]
