"""A publicação do `hsos-estudio-cora` no gateway (#2801).

Declarar um servidor MCP o entrega a TODO agente de perfil `coding`: sem negar
a todos no MESMO patch, qualquer agente editaria (e veria) vídeo alheio até a
Cora ser ligada, que é um passo depois deste.
"""
import copy
import importlib.util
import pathlib

import pytest

from app.agentes.dnos import cora_estudio
from app.bots_pessoais import tools_do_bot
from app.escopo_mcp import nega
from app.routers.mcp_anexos import assinatura_do_agente
from app.routers.mcp_estudio import ESPERA_S, assinatura_estudio

_spec = importlib.util.spec_from_file_location(
    "publicar_estudio_mcp", pathlib.Path(__file__).resolve().parents[1] / "scripts" / "publicar-estudio-mcp.py")
pub = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pub)

SERV = {"hsos-relatorios": {"url": "https://api.x.com/mcp/relatorios", "headers": {"Authorization": "x"},
                            "requestTimeoutMs": 60000, "toolFilter": {"include": ["publicar_pagina"]}},
        "hsos-alerta": {"toolFilter": {"include": ["avisar_administrador"]}}}
NOME = cora_estudio.SERVIDOR


def _conf():
    return {"mcp": {"servers": copy.deepcopy(SERV)}, "agents": {"list": [
        {"id": "nina", "tools": {"alsoAllow": ["mcp__hsos-relatorios__publicar_pagina"]}},
        {"id": "ana-bot", "tools": tools_do_bot(SERV)},
    ]}}


def _aplicado(patch):
    c = _conf()
    c["mcp"]["servers"].update(patch["mcp"]["servers"])
    c["agents"] = patch["agents"]
    return c


def _montar(conf=None):
    return pub.montar_patch(conf or _conf(), "seg", "tok")


def test_entrada_da_cora_com_prazo_maior_que_a_espera():
    patch, entrada = _montar()
    assert list(patch["mcp"]["servers"]) == [NOME] and patch["mcp"]["servers"][NOME] == entrada
    assert entrada["url"] == f"https://api.x.com/mcp/estudio/cora/{assinatura_estudio('seg', 'cora')}"
    assert assinatura_do_agente("seg", "cora") not in entrada["url"]
    assert entrada["toolFilter"]["include"] == list(cora_estudio.FERRAMENTAS)
    assert entrada["headers"] == {"Authorization": "Bearer tok"}
    assert entrada["requestTimeoutMs"] > ESPERA_S * 1000


def test_todos_os_outros_negam_no_mesmo_patch():
    patch, entrada = _montar()
    aplicado = _aplicado(patch)
    for a in aplicado["agents"]["list"]:
        assert all(nega(a["tools"]["deny"], f"{NOME}__{f}") for f in cora_estudio.FERRAMENTAS), a["id"]
    assert pub.conferir(aplicado, entrada, _conf())
    # a releitura recusa quem escapou e entrada que não chegou
    for a in aplicado["agents"]["list"]:
        a["tools"]["deny"] = [d for d in a["tools"]["deny"] if "estudio" not in d]
    assert not pub.conferir(aplicado, entrada, _conf())
    assert not pub.conferir(_conf(), entrada, _conf())


@pytest.mark.parametrize("formato", ["list", "entries"])
def test_o_ensaio_diz_o_que_muda_em_cada_agente(formato):
    """O Erick autoriza pelo ensaio: no formato `entries` saía só "tools", e um
    agente que perdesse outra ferramenta no mesmo patch passava sem ninguém ver."""
    conf = _conf()
    conf["agents"]["list"][0]["tools"]["alsoAllow"].append("some_daqui")
    if formato == "entries":
        conf["agents"] = {"entries": {a.pop("id"): a for a in conf["agents"]["list"]}}
    patch, _ = _montar(conf)
    linhas = pub.mudancas(conf, patch)
    nina = next(l for l in linhas if "nina" in l)
    assert "deny +" in nina and "estudio" in nina
    alvo = patch["agents"]["entries"]["nina"] if formato == "entries" else patch["agents"]["list"][0]
    alvo["tools"]["alsoAllow"] = [x for x in ["mcp__hsos-relatorios__publicar_pagina"]]
    assert "alsoAllow -some_daqui" in next(l for l in pub.mudancas(conf, patch) if "nina" in l)


@pytest.mark.parametrize("formato", ["list", "entries"])
def test_so_acrescenta_a_negacao_do_estudio(formato):
    """No ensaio de 23/12/2026 o script realinhava TODAS as permissões: teria
    aberto a emissão de nota (desligada, à espera do Financeiro) nos Guardis e
    devolvido `publicar_pagina` a dez agentes, de carona na Cora."""
    conf = _conf()
    conf["agents"]["list"][0]["tools"]["deny"] = ["hsos-alerta__avisar_administrador", "hsos-antigo__x"]
    conf["agents"]["list"][1]["tools"]["alsoAllow"] = ["so_o_que_ele_ja_tem"]
    conf["agents"]["list"].append({"id": "sem-tools"})
    if formato == "entries":
        conf["agents"] = {"entries": {a.pop("id"): a for a in conf["agents"]["list"]}}
    patch, _ = _montar(conf)
    assert [l.split(None, 1)[1] for l in pub.mudancas(conf, patch)] == [f"deny +{NOME}__*"] * 3
    assert "skills" not in str(patch["agents"]) or formato == "list"


def test_a_releitura_recusa_se_outro_agente_perdeu_permissao():
    conf = _conf()
    patch, entrada = _montar(conf)
    aplicado = _aplicado(patch)
    assert pub.conferir(aplicado, entrada, conf)
    aplicado["agents"]["list"][0]["tools"]["alsoAllow"] = []
    assert not pub.conferir(aplicado, entrada, conf)


def test_publicar_de_novo_nao_tira_a_cora_do_ar():
    conf = _conf()
    conf["agents"]["list"].append({"id": "cora", "tools": {"profile": cora_estudio.PERFIL,
                                   "alsoAllow": list(cora_estudio.PROPRIAS), "deny": list(cora_estudio.NEGADAS)}})
    patch, entrada = _montar(conf)
    cora = next(a for a in patch["agents"]["list"] if a["id"] == "cora")["tools"]
    assert set(cora_estudio.PROPRIAS) <= set(cora["alsoAllow"])
    assert not any(nega(cora["deny"], f"{NOME}__{f}") for f in cora_estudio.FERRAMENTAS)
    assert set(cora_estudio.NEGADAS) <= set(cora["deny"])
    assert pub.conferir(_aplicado(patch), entrada, conf)


@pytest.mark.parametrize("seg,tok,falta", [("", "tok", "ANEXOS_MCP_SEGREDO"), ("seg", "", "GUARDRAILS_API_TOKEN")])
def test_sem_segredo_recusa(seg, tok, falta):
    with pytest.raises(ValueError, match=falta):
        pub.montar_patch(_conf(), seg, tok)


def test_ensaio_nao_mostra_assinatura_nem_chave():
    _, entrada = _montar()
    texto = str(pub.mascarar(entrada))
    assert assinatura_estudio("seg", "cora") not in texto and "tok" not in texto.replace("GUARDRAILS_API_TOKEN", "")
