"""Falha do agente com motivo, em português (PK-13, 07/12/2026).

O que custou: em 30/09/2026 o saldo da DeepSeek acabou e o CEO recebeu SEIS
vezes "The agent run failed before producing a reply." — em inglês, sem motivo,
e ninguém soube que era saldo até alguém abrir o `.jsonl` da sessão na VPS. A
HS usa um provedor só, pré-pago: saldo zerado cala os 29 agentes de uma vez.

Na 2026.10.34 o `chat.history` continua apagando `errorMessage`, mas no lugar
põe um texto FIXO por classe (`ASSISTANT_REQUEST_FAILURE_COPY` em
`dist/assistant-request-failure-copy-*.mjs`). É esse texto que se reconhece —
nada de regex sobre a mensagem crua do provedor, que não chega até nós.
"""

from app.gateway.falhas import (
    AVISAR_ADMIN,
    classe_da_falha,
    traduzir_falhas,
)

HINT = " For details, open Settings → Logs in the Control UI or run `openclaw logs --follow` in your terminal."


def test_saldo_vira_motivo_em_portugues_e_classe_billing():
    bruto = ("⚠️ The AI service reported a billing problem. Check your account's credit "
             "balance and usage limits before trying again.")
    texto = traduzir_falhas(bruto)
    assert "sem crédito" in texto
    assert "billing" not in texto.lower()
    assert classe_da_falha(texto) == "billing"
    assert "billing" in AVISAR_ADMIN


def test_limite_de_uso_e_timeout_tem_classes_proprias():
    limite = traduzir_falhas("⚠️ The AI service needs a short break. Please try again in a few minutes.")
    demora = traduzir_falhas("⚠️ The request took too long. Check the conversation for any "
                             "completed work before trying again.")
    assert classe_da_falha(limite) == "rate_limit"
    assert classe_da_falha(demora) == "timeout"
    assert "rate_limit" not in AVISAR_ADMIN  # passa sozinho; não acorda ninguém


def test_generico_sem_motivo_tambem_sai_em_portugues():
    texto = traduzir_falhas("The agent run failed before producing a reply.")
    assert "não disse o motivo" in texto
    assert classe_da_falha(texto) == "desconhecida"


def test_dica_do_painel_do_openclaw_some():
    texto = traduzir_falhas("⚠️ Couldn't connect securely to the AI service." + HINT)
    assert "Control UI" not in texto
    assert "openclaw logs" not in texto


def test_texto_parcial_do_agente_e_preservado_depois_da_falha():
    """O gateway PREFIXA o aviso ao que o agente já tinha escrito (`prependText`)."""
    bruto = ("⚠️ The AI service is busy. Please try again in a moment, or choose another model."
             "\n\nO faturamento de novembro foi")
    texto = traduzir_falhas(bruto)
    assert texto.endswith("O faturamento de novembro foi")
    assert classe_da_falha(texto) == "overloaded"


def test_resposta_normal_passa_intacta():
    normal = "O faturamento de novembro foi R$ 441.712,80. Fonte: DataCore."
    assert traduzir_falhas(normal) == normal
    assert classe_da_falha(normal) is None


def test_traduzir_duas_vezes_nao_muda_nada():
    """`/reply` e `/recuperar` podem passar o mesmo texto pelo mesmo caminho."""
    uma = traduzir_falhas("⚠️ The AI service needs a short break. Please try again in a few minutes.")
    assert traduzir_falhas(uma) == uma


def test_alerta_so_para_o_que_exige_agir_e_uma_vez_por_hora():
    """Na falta de saldo 29 agentes falham juntos: a chave é por classe e hora."""
    from datetime import datetime, timezone

    from app.alerta_provedor import alerta_da_falha

    agora = datetime(2026, 12, 7, 13, 5, tzinfo=timezone.utc)  # 10:05 em Brasília
    saldo = traduzir_falhas("⚠️ The AI service reported a billing problem. Check your account's "
                            "credit balance and usage limits before trying again.")
    a = alerta_da_falha(saldo, "nina", agora)
    b = alerta_da_falha(saldo, "midas", agora)
    assert a and b and a[0] == b[0] == "falha_provedor:billing:2026-12-07-10"
    assert "nina" in a[2]
    limite = traduzir_falhas("⚠️ The AI service needs a short break. Please try again in a few minutes.")
    assert alerta_da_falha(limite, "nina", agora) is None
    assert alerta_da_falha("resposta normal", "nina", agora) is None
