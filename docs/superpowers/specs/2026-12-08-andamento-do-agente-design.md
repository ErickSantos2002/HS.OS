# O que o agente está fazendo agora (design)

08/12/2026. Cartão TaskHS 2880, item 2.4 (PK-21, cartão 2653).

## Antes

`StreamingActivityIndicator` encenava fases por cronômetro: "Buscando na web"
aos 2,5 s, "Lendo arquivos" aos 6 s, "Gerando" aos 10 s — em qualquer agente.
Nada no front emitia atividade real.

## Agora

- `GET /conversations/{agent_id}/andamento?run_id=` (backend, `app/andamento.py`):
  um `chat.history` com textos curtos, as ferramentas depois do corte do turno,
  com rótulo em português ("consultando o DataCore", "abrindo a skill
  caixa-projetado", "perguntando a Midas"). Na 10.34 o nome real vem em
  `arguments.id` do `dispatch_action`. Falha do gateway = lista vazia.
- `agent-chat.ts` pergunta a cada 3 s enquanto o `/reply` espera e emite cada
  ação no evento que o indicador já ouvia.
- O indicador mostra "Pensando" até a primeira ação real; ações iguais em
  sequência viram um chip com ×N; a ação em curso mostra "há N s".
- Celular: a bolha "fulano está pensando…" passa a dizer a ação real.
- Parar: o botão de enviar já vira Parar durante o turno (inalterado).

Fora deste item: o bloco "Nina → Midas" com pergunta e resposta da conversa
entre agentes (só o rótulo "perguntando a Midas" entrou).
