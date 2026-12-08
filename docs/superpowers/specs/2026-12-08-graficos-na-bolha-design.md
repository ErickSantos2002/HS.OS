# Gráficos e KPIs na bolha (design)

08/12/2026. Cartão TaskHS 2880, item 2.1. Portado do DN.OS 1.1.0
(`lib/graficos.ts`, `lib/blocos.ts`, `ChartBlock`, `Blocos`, `EChart`,
`MolduraDoGrafico`, `VisualComAcoes`, tema e testes).

## Como funciona

- O agente manda um bloco ```chart com JSON — só dado. A bolha desenha com
  ECharts (chunk carregado sob demanda, ~250 KB gzip) ou com os blocos
  (kpis, comparação, progresso, linha do tempo, callout, agenda).
- ```json com `tipo` conhecido também desenha (etiqueta errada não custa o desenho).
- Cor e fonte vêm do tema do HS.OS (`--primary`, `--chart-N`), nos dois temas.
  O DN.OS fixava o azul dn.ia no escuro — trocado.
- O agente aprende o contrato pelas instruções da sessão (`GRAFICOS_NA_CONVERSA`
  em `chat-sender.ts`), junto com as de artefato — os Guardis ficam de fora, como já ficam do artefato.

## Adaptações

- `corResolvida`: variável inexistente herdava a cor do pai (branco no escuro) e
  os KPIs saíam brancos. Agora a sonda usa um pai-sentinela e cai no padrão.
- `baixarBlob`: download simples (o DN.OS passa pela casca desktop).
- `import-com-recarga`: sem o caso da ligação de voz.
