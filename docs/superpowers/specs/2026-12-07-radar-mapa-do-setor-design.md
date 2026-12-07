# Radar — mapa do setor gravado nele (parte 1 de 3), 07/12/2026

## Por quê

O Radar entrou em 04/12 fiel ao template da DN.IA e sabe da Health & Safety só que
"revende bafômetro". Ele **não guarda nada entre conversas** (sem `memory_search`,
sem escrita, por segurança — ver `2026-12-04-radar-design.md`), então tudo que ele
descobre some. O Erick quer o Radar "show de bola" antes de trazer outros agentes
da DN.IA, e quer um pouco de tudo: consultor do Nicholson, vigia que avisa
sozinho e apoio ao comercial. Nem ele nem o Nicholson têm lista de concorrentes.

Três partes, nesta ordem, uma por vez:

1. **Mapa do setor gravado no Radar** ← este documento
2. Vigia semanal (briefing ao Nicholson por agendamento do gateway, como os resumos
   do Midas; o Radar continua sem `cron`)
3. Apoio ao comercial (visita, battle card, oportunidade; talvez abrir a vendedores)

## Objetivo

Um `MEMORY.md` do Radar com o mapa do setor, conferido e aprovado pelo Erick:

- **Concorrentes** — fabricantes e revendedores de etilômetro/bafômetro no Brasil, com
  site, linha, se têm plataforma conectada/registro auditável, região
- **Regras que movem a venda** — Inmetro (etilômetro), NRs de SST, lei do motorista
  profissional, exigências de seguradora; cada uma com número, data e link
- **Fontes** — onde vigiar cada tema (DOU, Inmetro, portais setoriais, PNCP…)
- **Setores e regiões-alvo** — siderurgia, mineração, logística; sinais de oportunidade
- **Diferencial da HS** para os comparativos — bafômetro conectado, base de sopros auditável

## Abordagem escolhida — os dois pesquisam e comparamos (escolha do Erick)

| abordagem | troca |
|---|---|
| Só o Radar pesquisa | testa o Radar, mas sem referência não dá para saber o que ele perdeu |
| Só o Claude Code pesquisa | rápido e controlado, não diz nada sobre o Radar |
| **Os dois, e comparamos** | o melhor mapa **e** uma medida da qualidade do Radar antes de confiar o vigia a ele; dobro do trabalho |

- O Radar recebe **quatro perguntas** (concorrentes, regras, fontes, setores), cada
  uma numa sessão própria `agent:radar:mapa-20261207-<tema>`, por `chat.send` com
  `agentId` explícito. Perguntas **sem citar nomes** — senão a comparação mede eco.
  Envio é escrita no gateway: payload mostrado e confirmado antes.
- O Claude Code faz a mesma pesquisa com a web daqui, sem ver a resposta do Radar.
- **Comparação:** o que cada um achou e o outro não; amostra de fontes do Radar
  abertas e conferidas (existe? diz o que ele disse? data?); item inventado conta
  mais que item faltando. Relatório em `~/projetos/radar-hs/` (fora do repo público).
- Mapa consolidado → Erick aprova → vai para o `MEMORY` de `backend/app/agentes/radar.py`
  e para o gateway (`agents.files.set`).

## Restrições

- **Repositório público.** No `radar.py` entra só fato público (nomes, normas,
  links). Análise estratégica ("onde a HS é fraca") não entra no repo nem neste mapa.
- `MEMORY.md` dentro do teto do agente (ler `teto_do_agente`, não a constante).
- **Corrigir o `MEMORY.md` atual:** manda guardar pesquisa "na base de conhecimento",
  que o Radar não tem.
- Escopo de ferramentas **não muda** (`radar_esta_fechado` continua passando).
- Conferência final: perguntar ao Radar algo que só o mapa novo responde, sem citar
  o texto.

## Fora do escopo

Vigia semanal, acesso de vendedores, battle cards completos — partes 2 e 3.

## Fica para quem executa

Formato exato do mapa (tabelas curtas, pensado para leitura do modelo); quantos
concorrentes entram; como `criar-radar.py` reescreve só o `MEMORY.md` num agente
que já existe.
