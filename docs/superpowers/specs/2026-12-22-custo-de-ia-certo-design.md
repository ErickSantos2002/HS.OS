# Custo de IA certo e em reais (#2820)

## O que estava errado (medido em 14–21/12/2026)

- O coletor gravava a diferença de `totalTokens` do `sessions.list`. Esse campo é o contexto do
  último turno, não um acumulado: o painel perdeu 12% da entrada e nunca registrou o cache
  (134 M de tokens). Some-se o `ts` da última atividade, que jogava consumo no dia errado.
- O preço vinha do `cost` da config do gateway (0,22 / 0,66 / 0,007 US$/M). A tabela pública de hoje
  é 0,15 / 0,60 / 0,003, com o dobro no horário de pico.
- O real era `US$ × 5,80` fixo em uma tela; as outras só mostravam dólar.

## Decisão

1. **Fonte: `sessions.usage`**, que devolve o consumo por conversa em quartos de hora UTC, com cache
   separado. Uma linha por `(sessionId, dia, quarto)`, `source='trajectory'`, com upsert. O
   `sessionId` sobrevive ao "Limpar" (só a chave muda), então conversa zerada não some nem dobra.
2. **Preço no código** (`app/precos.py`), com a fonte e a data; pico por instante. Modelo fora da
   tabela usa o custo do gateway; sem ele, fica nulo ("sem preço conhecido").
3. **Sem contagem dobrada**: linha antiga (`session_delta`) só vale no dia (UTC) em que o agente não
   tem linha nova. Nada é apagado. Na primeira passada, 40 dias são reconstruídos.
4. **Carga**: por ciclo, só os agentes com atividade desde a última leitura; varredura completa 1x/h.
5. **Real**: `app_settings.cotacao_dolar`, editável em Configurações → Servidor. Sem valor, 5,80.
   A cotação vale para todo o período exibido (não guarda histórico).

Descartadas: corrigir o `cost` do gateway (não tem pico e exige `config.patch`); ler a fatura da
DeepSeek (não há rota pública de consumo).

## Limites

Feriado chinês é cobrado fora do pico e aqui conta como dia útil (erro para cima, pequeno). Conversa
já encerrada quando os 40 dias foram reconstruídos aparece como "Conversa encerrada", sem a pessoa.
A conferência contra a fatura do mês depende de alguém com acesso ao painel da DeepSeek.
