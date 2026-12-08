"""Ficha do agente (056, item 4.6, 08/12/2026).

O que custaria: `responsabilidades` é NOT NULL — um `null` da tela virava
erro de driver e a ficha inteira não salvava; e sem teto, um texto colado
sem querer ia parar no banco inteiro."""

import pytest
from pydantic import ValidationError

from app.routers.agents import PerfilAgentePatch


def test_aceita_a_ficha_e_corta_o_exagero():
    ok = PerfilAgentePatch(responsabilidades=["Fechar o caixa"], quando_chamar="Dúvida de faturamento")
    assert ok.responsabilidades == ["Fechar o caixa"]
    with pytest.raises(ValidationError):
        PerfilAgentePatch(responsabilidades=["x"] * 21)
    with pytest.raises(ValidationError):
        PerfilAgentePatch(quando_chamar="x" * 2001)


def test_null_explicito_chega_ao_patch_como_campo_presente():
    assert "responsabilidades" in PerfilAgentePatch(responsabilidades=None).model_dump(exclude_unset=True)
