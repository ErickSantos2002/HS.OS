"""O custo do painel não batia com a tabela pública da DeepSeek.

Até 22/12/2026 o preço vinha do `cost` escrito à mão na config do gateway
(0,22 / 0,66 / 0,007 US$ por milhão), e a tabela pública já era 0,15 / 0,60 /
0,003 fora do pico. Sem horário de pico, nenhum número único acertaria.
"""
from datetime import datetime, timezone
from decimal import Decimal

import pytest

from app import precos

M = 1_000_000


def em(dia, hora, minuto=0):
    return datetime(2026, 12, dia, hora, minuto, tzinfo=timezone.utc)


def test_fora_do_pico_usa_a_tabela_publica():
    # 14h de Brasília de uma terça: 17h UTC.
    assert precos.custo_usd("deepseek-chat", em(22, 17), M, 0, 0) == Decimal("0.15")
    assert precos.custo_usd("deepseek-chat", em(22, 17), 0, M, 0) == Decimal("0.003")
    assert precos.custo_usd("deepseek-chat", em(22, 17), 0, 0, M) == Decimal("0.6")


def test_no_pico_custa_o_dobro():
    assert precos.custo_usd("deepseek-chat", em(22, 2), M, M, M) == Decimal("1.506")


@pytest.mark.parametrize("hora,pico", [
    (0, False), (1, True), (3, True), (4, False), (5, False), (6, True), (9, True), (10, False),
])
def test_bordas_do_pico(hora, pico):
    assert precos.no_pico(em(22, hora)) is pico


def test_fim_de_semana_nao_tem_pico():
    assert precos.no_pico(em(19, 2)) is False   # sábado
    assert precos.no_pico(em(20, 7)) is False   # domingo


def test_modelo_desconhecido_nao_ganha_preco_inventado():
    assert precos.custo_usd("modelo-novo", em(22, 17), M, 0, 0) is None
    assert precos.custo_usd(None, em(22, 17), M, 0, 0) is None


def test_aceita_o_modelo_com_o_provedor_na_frente():
    assert precos.custo_usd("deepseek/deepseek-chat", em(22, 17), M, 0, 0) == Decimal("0.15")
