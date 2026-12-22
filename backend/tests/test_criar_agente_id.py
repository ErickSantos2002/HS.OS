"""O gateway tira o id do agente do NOME (PK-15, #2806).

`agents.create` faz `agentId = normalizeAgentId(params.name)` e não aceita id.
O `POST /agents` mandava o nome bonito e gravava o `openclaw_id` da tela sem
conferir: "Inteligência de Mercado" com id `radar` nascia órfão nos dois lados.
"""
import asyncio

import pytest
from fastapi import HTTPException

from app.gateway.client import ErroGateway
from app.routers import agents as ag


class Gateway:
    def __init__(self, devolve="radar", falha_update=False):
        self.devolve, self.falha_update, self.chamadas = devolve, falha_update, []

    async def chamar(self, metodo, params):
        self.chamadas.append((metodo, params))
        if metodo == "agents.update" and self.falha_update:
            raise ErroGateway("fora")
        return {"ok": True, "agentId": self.devolve}


DADOS = ag.AgenteNovoIn(openclaw_id="radar", name="Inteligência de Mercado", specialty="mercado",
                        model="m", workspace="/w", channels=["chat"])


def test_cria_com_o_id_e_depois_poe_o_nome():
    g = Gateway()
    asyncio.run(ag._criar_no_gateway(g, DADOS))
    assert [m for m, _ in g.chamadas] == ["agents.create", "agents.update"]
    assert g.chamadas[0][1]["name"] == "radar"
    assert g.chamadas[1][1] == {"agentId": "radar", "name": "Inteligência de Mercado"}


def test_id_diferente_desfaz_e_recusa():
    g = Gateway(devolve="outro")
    with pytest.raises(HTTPException) as e:
        asyncio.run(ag._criar_no_gateway(g, DADOS))
    assert e.value.status_code == 502
    assert g.chamadas[-1] == ("agents.delete", {"agentId": "outro"})


def test_nome_de_exibicao_que_falha_nao_derruba_a_criacao():
    """O nome que a tela mostra mora no banco; perder o do gateway é cosmético."""
    asyncio.run(ag._criar_no_gateway(Gateway(falha_update=True), DADOS))
