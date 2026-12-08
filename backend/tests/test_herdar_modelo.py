"""PK-14 — escolher "Padrão do Gateway" desfixa o modelo de verdade.

Até 08/12/2026 a tela mandava nada, dizia "Agente atualizado" e o agente
continuava fixo. Numa troca do modelo padrão (como a ida para a DeepSeek), quem
o admin tinha "desfixado" ficaria para trás sem ninguém saber. E o
`agents.update` recusa `model: null` (`NonEmptyString`): só o `config.patch`
consegue apagar a chave.
"""
import asyncio

import pytest

from app.gateway import agentes_config
from app.routers import agents as ag

CONF = {"agents": {"defaults": {"model": {"primary": "deepseek/deepseek-chat"}},
                   "entries": {"nina": {"model": "deepseek/deepseek-chat", "name": "Nina"},
                               "flow": {"model": "deepseek/deepseek-chat"}}}}


def test_modelo_vazio_vira_desfixar_e_sai_do_agents_update():
    assert ag.separar_modelo({"model": None, "name": "Nina"}) == ({"name": "Nina"}, True)
    assert ag.separar_modelo({"model": ""}) == ({}, True)
    assert ag.separar_modelo({"model": "x/y"}) == ({"model": "x/y"}, False)
    assert ag.separar_modelo({"name": "Nina"}) == ({"name": "Nina"}, False)


def _gateway(monkeypatch, conf=CONF):
    from app.gateway import patch as patch_gw
    feitos = []

    async def config_do_gateway():
        return agentes_config._mesclar({}, conf), "h1"

    async def aplicar_patch(patch, base, conferir):
        depois = agentes_config._mesclar(conf, patch)
        feitos.append((patch, conferir(depois), conferir(conf)))
    monkeypatch.setattr(patch_gw, "config_do_gateway", config_do_gateway)
    monkeypatch.setattr(patch_gw, "aplicar_patch", aplicar_patch)
    return feitos


def test_desfixar_apaga_a_chave_so_deste_agente(monkeypatch):
    feitos = _gateway(monkeypatch)
    asyncio.run(ag._desfixar_modelo("nina"))
    [(patch, confere_depois, confere_antes)] = feitos
    assert patch == {"agents": {"entries": {"nina": {"model": None}}}}
    assert confere_depois and not confere_antes  # o conferir exige a chave ausente


def test_agente_ja_sem_modelo_nao_mexe_no_gateway(monkeypatch):
    conf = {"agents": {"entries": {"nina": {"name": "Nina"}}}}
    feitos = _gateway(monkeypatch, conf)
    asyncio.run(ag._desfixar_modelo("nina"))
    assert feitos == []


def test_agente_fora_do_gateway_levanta(monkeypatch):
    _gateway(monkeypatch)
    with pytest.raises(ag.ErroGateway):
        asyncio.run(ag._desfixar_modelo("ninguem"))
