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
    return pub.montar_patch(conf or _conf(), "seg", "tok", {"ana-bot"}, set())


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
    assert pub.conferir(aplicado, entrada, {"ana-bot"}, set())
    # a releitura recusa quem escapou e entrada que não chegou
    for a in aplicado["agents"]["list"]:
        a["tools"]["deny"] = [d for d in a["tools"]["deny"] if "estudio" not in d]
    assert not pub.conferir(aplicado, entrada, {"ana-bot"}, set())
    assert not pub.conferir(_conf(), entrada, {"ana-bot"}, set())


def test_publicar_de_novo_nao_tira_a_cora_do_ar():
    conf = _conf()
    conf["agents"]["list"].append({"id": "cora", "tools": {"profile": cora_estudio.PERFIL,
                                   "alsoAllow": list(cora_estudio.PROPRIAS), "deny": list(cora_estudio.NEGADAS)}})
    patch, entrada = _montar(conf)
    cora = next(a for a in patch["agents"]["list"] if a["id"] == "cora")["tools"]
    assert set(cora_estudio.PROPRIAS) <= set(cora["alsoAllow"])
    assert not any(nega(cora["deny"], f"{NOME}__{f}") for f in cora_estudio.FERRAMENTAS)
    assert set(cora_estudio.NEGADAS) <= set(cora["deny"])
    assert pub.conferir(_aplicado(patch), entrada, {"ana-bot"}, set())


@pytest.mark.parametrize("seg,tok,falta", [("", "tok", "ANEXOS_MCP_SEGREDO"), ("seg", "", "GUARDRAILS_API_TOKEN")])
def test_sem_segredo_recusa(seg, tok, falta):
    with pytest.raises(ValueError, match=falta):
        pub.montar_patch(_conf(), seg, tok, {"ana-bot"}, set())


def test_ensaio_nao_mostra_assinatura_nem_chave():
    _, entrada = _montar()
    texto = str(pub.mascarar(entrada))
    assert assinatura_estudio("seg", "cora") not in texto and "tok" not in texto.replace("GUARDRAILS_API_TOKEN", "")
