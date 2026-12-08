"""Falha do agente com motivo, em português (PK-13, 07/12/2026).

⚠️ **O motivo exato do provedor NÃO chega até nós.** O `chat.history` da
2026.10.34 apaga `errorMessage`/`errorCode` (`sanitizeAssistantErrorDisplayMessage`
em `dist/chat-display-projection.core-*.mjs`) — igual à 7.1. A diferença é que a
10.34 escreve no lugar um texto FIXO por classe (`ASSISTANT_REQUEST_FAILURE_COPY`
em `dist/assistant-request-failure-copy-*.mjs`), e é esse texto que se reconhece
aqui. Na 7.1 vinha só "The agent run failed before producing a reply.".

Custo de não ter isto: em 30/09/2026 o saldo da DeepSeek acabou e o CEO leu
seis vezes a frase genérica em inglês, sem motivo, até alguém abrir o `.jsonl`
da sessão na VPS.

⚠️ **Os textos em inglês são do OpenClaw e podem mudar num upgrade.** Se mudar,
o defeito é silencioso: a falha volta a chegar em inglês. O teste
`test_falhas_do_provedor.py` tranca as frases da 10.34; num upgrade, confira
`ASSISTANT_REQUEST_FAILURE_COPY` no `dist/` da versão nova.
"""

from __future__ import annotations

import re

# ⚠️ **A 10.34 não aceita `NO_REPLY` depois de ferramenta.** Trata como "faltou
# a resposta", pede o final mais duas vezes sem ferramentas e, quando o agente
# repete `NO_REPLY`, cola esta frase como última mensagem do turno
# (`settled-turn-finalization.ts`, `MAX_EMPTY_SETTLED_FINALIZATION_ATTEMPTS = 2`).
# Não há parâmetro do `chat.send` que diga "silêncio é esperado" — sai da
# proveniência interna do OpenClaw. Custou 24 mensagens em inglês aos Guardis
# entre 04 e 08/12/2026 e um diário do Radar "entregue" com ela.
RESERVA_DA_FINALIZACAO = "The tool run finished, but no final summary was produced."


def eh_reserva_da_finalizacao(texto: str) -> bool:
    return (texto or "").strip().startswith(RESERVA_DA_FINALIZACAO)


# Classes cuja falha não passa sozinha: alguém precisa agir na conta/config.
AVISAR_ADMIN = frozenset({"billing", "auth", "model_not_found"})

# (classe, começo da frase do OpenClaw, texto em português)
# O começo basta e é mais estável que a frase inteira; o resto da frase do
# OpenClaw (até o ponto final da última oração) é consumido pela regex abaixo.
_FALHAS: tuple[tuple[str, str, str], ...] = (
    ("billing", "The AI service reported a billing problem.",
     "Não consegui responder: a conta do provedor de IA ficou sem crédito. "
     "O administrador foi avisado — tente de novo mais tarde."),
    ("rate_limit", "The AI service needs a short break.",
     "Não consegui responder agora: o provedor de IA atingiu o limite de uso. "
     "Tente de novo em alguns minutos."),
    ("overloaded", "The AI service is busy.",
     "Não consegui responder: o provedor de IA está sobrecarregado. Tente de novo em instantes."),
    ("server_error", "The AI service is having trouble.",
     "Não consegui responder: o provedor de IA está com problemas. Tente de novo em instantes."),
    ("server_error", "The AI service returned an internal error.",
     "Não consegui responder: o provedor de IA teve um erro interno. Tente de novo em instantes."),
    ("timeout", "The request took too long.",
     "A resposta demorou demais e foi interrompida. Parte do trabalho pode ter sido "
     "feita — confira antes de pedir de novo."),
    ("auth", "Couldn't sign in to the AI service.",
     "Não consegui responder: o provedor de IA recusou o acesso. O administrador foi avisado."),
    ("auth", "The AI service isn't accepting your login.",
     "Não consegui responder: o provedor de IA recusou o acesso. O administrador foi avisado."),
    ("model_not_found", "This model was not found.",
     "Não consegui responder: o modelo deste agente não existe mais no provedor. "
     "O administrador foi avisado."),
    ("empty_response", "The AI service returned an empty reply.",
     "O provedor de IA devolveu uma resposta vazia. Tente de novo."),
    ("context_overflow", "Context overflow: prompt too large for the model.",
     "A conversa ficou grande demais para o modelo. Comece uma nova conversa no botão acima."),
    ("conexao", "Couldn't connect securely to the AI service.",
     "Não consegui me conectar ao provedor de IA. Tente de novo em instantes."),
    ("conexao", "Couldn't connect to the AI service.",
     "Não consegui me conectar ao provedor de IA. Tente de novo em instantes."),
    ("conexao", "Lost the connection to the AI service.",
     "Perdi a conexão com o provedor de IA no meio da resposta. Confira a conversa "
     "antes de pedir de novo."),
    ("formato", "The AI service couldn't accept this request.",
     "O provedor de IA recusou o pedido. Comece uma nova conversa no botão acima."),
    ("formato", "The AI service couldn't accept this conversation.",
     "O provedor de IA recusou a conversa. Comece uma nova conversa no botão acima."),
    ("incompleta", "The task couldn't finish.",
     "A tarefa não terminou. Algumas ações podem ter sido feitas — confira antes de continuar."),
    # A reserva da finalização (`SETTLED_TOOL_FINALIZATION_FALLBACK_TEXT`): o
    # agente usou ferramenta e não escreveu nada visível. Quando ele tinha dito
    # `NO_REPLY`, o coletor descarta a reserva antes de chegar aqui (silêncio);
    # se chegou, é porque o turno de fato terminou mudo.
    ("incompleta", RESERVA_DA_FINALIZACAO,
     "Terminei as consultas, mas não consegui escrever a resposta. Nada foi repetido — "
     "pergunte de novo."),
    ("desconhecida", "The agent run failed before producing a reply.",
     "Não consegui terminar esta resposta, e o gateway não disse o motivo. Tente de novo; "
     "se repetir, avise o administrador."),
    ("desconhecida", "OpenClaw couldn't finish this reply.",
     "Não consegui terminar esta resposta, e o gateway não disse o motivo. Tente de novo; "
     "se repetir, avise o administrador."),
)

_MARCA = "⚠️ "

# A dica de painel que o OpenClaw cola no fim — aponta para uma tela que a
# pessoa não tem.
_DICA = re.compile(r"\s*For details, open Settings → Logs in the Control UI or run "
                   r"`openclaw logs --follow`(?: in your terminal)?\.")


def _padrao(comeco: str) -> re.Pattern[str]:
    # A frase do OpenClaw até o fim da linha (uma ou mais orações), com o
    # "⚠️ " opcional na frente.
    return re.compile(r"(?:⚠️\s*)?" + re.escape(comeco) + r"[^\n]*")


_PADROES = tuple((classe, _padrao(comeco), _MARCA + pt) for classe, comeco, pt in _FALHAS)
_CLASSE_POR_TEXTO = {pt: classe for classe, _, pt in _PADROES}


def traduzir_falhas(texto: str) -> str:
    """Troca o aviso de falha do OpenClaw pelo motivo em português.

    O resto do texto (o que o agente já tinha escrito antes de falhar) fica.
    Idempotente: o português não casa nenhum padrão.
    """
    if not texto:
        return texto
    saida = _DICA.sub("", texto)
    for _, padrao, pt in _PADROES:
        # função, e não string: o português não pode ser lido como template.
        saida = padrao.sub(lambda _: pt, saida)  # noqa: B023 — consumido na hora
    return saida


def classe_da_falha(texto: str) -> str | None:
    """A classe da falha num texto JÁ traduzido, ou `None` se não é falha."""
    if not texto:
        return None
    for pt, classe in _CLASSE_POR_TEXTO.items():
        if pt in texto:
            return classe
    return None
