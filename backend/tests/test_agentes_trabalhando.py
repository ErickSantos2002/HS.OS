"""Quem está trabalhando agora, na tela de Agentes (#2981).

O selo "ACTIVE" só dizia que o agente existe no gateway: os seis especialistas
apareciam iguais, inclusive o que não era usado havia um mês.
"""
from datetime import datetime, timedelta, timezone

from app.routers.agents import trabalhando_desde

AGORA = datetime(2026, 12, 22, 15, 0, tzinfo=timezone.utc)


def test_vale_o_pedido_aberto_mais_antigo_e_normaliza_o_id():
    linhas = [{"agent_id": "openclaw:Midas", "criado_em": AGORA - timedelta(minutes=2)},
              {"agent_id": "midas", "criado_em": AGORA - timedelta(minutes=9)},
              {"agent_id": "nina", "criado_em": AGORA}]
    assert trabalhando_desde(linhas) == {
        "midas": "2026-12-22T14:51:00Z", "nina": "2026-12-22T15:00:00Z"}


def test_sem_pedido_aberto_ninguem_trabalha():
    assert trabalhando_desde([]) == {}
