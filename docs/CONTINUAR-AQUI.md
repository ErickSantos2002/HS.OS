# Continuar aqui

## ▶ 23/12/2026 — pendências pequenas fechadas; estúdio (#2801) em andamento

**Em produção:** 2.59.0. **No ar, mas desligada:** nota no Tiny pelo Guardi (#2793, prazo 08/01).
Não falta código conhecido; falta o Financeiro. O que ligar, e em que ordem: Tarefa 6 de
`docs/superpowers/plans/2026-12-23-emitir-nota-pelo-guardi.md` e fim de `docs/claude/guardi.md`.

**Conferências com data:** #2926 e #2995 (28/12), #2994 (05/01), #2894 (11/01), #2996 (12/01).
**Esperam a volta do pessoal:** #2921, #2972, #2825, #2799, #2800.

**Estúdio de vídeo (#2801), entrega 1 ligada em 23/12/2026** para o Erick e o Nicholson. Plano:
`docs/superpowers/plans/2026-12-23-hs-estudio.md`; guia: `docs/claude/estudio.md`.
- **Falta na entrega 1:** a prova com três vídeos reais (a Cora já lê imagem, com `deepseek-flash`) e a memória do
  gateway no dia seguinte. O Marketing entra depois da prova.
- **Entrega 2 (a tela, a cópia noturna e o envio grande) no ar em 23/12/2026**, migrações 069 e 070 aplicadas. Conferido
  em produção: cópia (92 arquivos), restauração idêntica numa pasta vazia, envio de 1,26 GB com interrupção e retomada
  (pela API, não pela tela). **Falta:** um vídeo grande de verdade pela tela e a cópia sozinha de 24/12, 02:40.
- **Próximo passo: entrega 3** (o editor), no plano.
- ⚠️ Os scripts do pacote do DN.OS (`setup.sh`, `instalar.sh`) nunca rodam nas VPS da HS.

## ▶ 09/12/2026 — Novo visual (TaskHS 2889): Fase 0 feita

Fundação do Design System da H&S na `main` (falta deploy): tokens oficiais em
`frontend/src/design-system/`, ponte gerada do shadcn, Plus Jakarta Sans, tema
claro por padrão, vidro/aurora/gradiente da dn.ia redesenhados no CSS global,
`npm run guarda:visual` (partida 503). Retratos antes/depois em
`~/projetos/hsos-visual/trabalho/`.

**Fase 1 feita em 22/12/2026 e aprovada pelo Erick na prévia (2.56.0)** (retratos: `RETRATOS_DIR=... npx playwright test
e2e/retratos.spec.ts`). Guarda visual: 478. Sobra para a Fase 2: cores
cruas dentro das telas (`lib`, `pages`, `components/chat`, wiki, usuários).

**Fase 2 pronta em 22/12/2026 (2.57.0) e aprovada pelo Erick na prévia.**
As telas por dentro, G1 a G6. Guarda visual: 94 (era 420; parte da queda são
exceções novas, de cor que é dado, listadas no script). Retratos dos estados
cheios (cartões, gravação, mapa, agenda): `e2e/estados.spec.ts`.

**A Fase 1** (casca, login, primitivos, gráficos) era o que ficou de fora
da Fase 0 por estar escrito dentro dos componentes —
- `backdrop-blur` em 56 `.tsx`, o botão azul→violeta do aviso de notificações,
  a sombra pesada do painel de DMs;
- o seletor "cor primária" em Configurações → Marca agora só muda o
  `theme-color`: esconder ou rotular;
- **o app do celular entra no DS** (decisão do Erick, 09/12): trocar a paleta
  própria do `celular.css` pelos tokens, mantendo os nomes `cel-*`;
- ✅ contraste de `--text-muted` corrigido no DS oficial em 09/12 (slate-600) e
  recopiado — MarketingHS e DataCoreHS ainda têm o valor antigo.

## ▶ 08/12/2026 — Mega atualização do front (TaskHS 2880): checklists 1–4 quase inteiros, no ar

**Retomar em 09/12 pelo cartão 2880** (lista 368), item por item. Em produção:
hsos-api + hsos-sistema, front **2.40.1** (o deploy do front estoura o tempo da
chamada do EasyPanel mas sobe; conferir pela versão no bundle). Specs de cada item em
`docs/superpowers/specs/2026-12-08-*.md`.

**Feito e marcado (23 itens):** 1.1–1.4 e 1.7 (campo, áudio, menu +, menu "/",
busca/rolagem do Encaminhar), 2.1–2.8 (gráficos, mermaid, faixa de imagens, andamento
real, tempo de resposta, botões de opção, cartão de documento, cartão decidido
compacto), 3.2 (push com foto), 3.4 (defeitos herdados PK-27), 4.1–4.6 (menu do dia +
"Mais", Sistemas HS, Configurações em grupos, cor do agente, organograma, ficha em
abas), 4.9 (rolagem do "O que há de novo?"), 5.2 (páginas mortas apagadas).

**Abertos, em ordem sugerida:**
1. ~~3.3 ajuste de notificações (PK-50)~~ — **retirado do cartão em 09/12** (o Erick: ninguém reclama de notificação hoje).
2. ~~4.7 aba Erros~~ — **na main 09/12 (front 2.41.0), 057 aplicada, falta deploy**
   (hsos-api + hsos-sistema) e conferir: um erro real aparece na aba; 1º resumo
   semanal na segunda 14/12 08:00.
3. ~~4.8 manual por departamento~~ — **na main 09/12 (front 2.42.0), falta deploy** e
   conferir; depois fechar o cartão 2830. Validar os pedidos com os coordenadores.
4. ~~5.1 aposentar Arenas/Automações/Tasks/ClawHub~~ — **na main 09/12 (front 2.43.0), falta
   deploy**. Tabelas ficam até a migração de limpeza (ver spec 2026-12-09-aposentar-telas-mortas).
5. ~~**5.3** rebrand~~ — **na main 09/12 (2.44.0)**: o que sobrou de `dnos` é compatibilidade deliberada (tabela no CLAUDE.md, seção Rebrand). ~~5.4 Playwright próprio~~ — **na main 09/12**: `npm run test:e2e`, 10 testes com API falsa, Chrome da máquina.

**Sobras anotadas:** ficha do agente sem histórico/propostas e sem ir ao
`hsos:roster` (medir teto antes); 2823 sem o "não precisa" cancelar cartão de ação;
2829 sem lixeira.

**Mudou no banco em 08/12:** `056_ficha_do_agente` aplicada; `agent_profiles.color`
preenchida para os 9 agentes com foto (`~/aplicar-hsos-cores.py`).

**Armadilhas descobertas hoje:**
- `/storage/{bucket}/…` redireciona ao R2 e um `fetch` CORS que segue o 302 chega com
  `Origin: null`, recusado — o navegador mostra a foto mas não a LÊ (canvas, PNG). Para
  ler, `GET /storage/foto/agent-files/avatars/…` (sem redirect; `lib/foto-direta.ts`).
  Por isso a cor do agente é calculada no ENVIO da foto.
- `DialogContent` envolve os filhos num `div`; diálogo em `flex flex-col` precisa do
  `[.flex-col>&]:contents` que está lá agora, senão a lista não rola.
- O `use-persistent-draft` tinha carga e tempo real DUPLICADOS desde 07/08 (removido).

**Cartões para o Erick fechar:** 2791, 2824, 2654, 2815, 2817, 2653, 2818, 2836;
parciais 2811, 2821 (falta 3.3), 2823, 2829.

**Fora do HS.OS:** a CentralHS tem o link da War room com token no código
(`centralhs-sistema/src/App.tsx`) — trocar o token se o repo for público.


## ▶ 26/11/2026 — Onda 0 fechada (12 de 12)

- **Aviso de pedido de ausência ao RH (26/11, fora da Onda):** pedido pendente
  no TalentHS → recado + cartões Aprovar/Recusar na conversa da Lidisay
  (`lidisay-bot`), sem turno de agente. `044` e `045` aplicadas e conferidas.
  1ª ligação provou o fluxo (aviso do Welton, 26/11 10:58) e foi APAGADA a pedido
  do Erick, chave desligada (`~/apagar-aviso-welton.py`). **Falta:** deploy do
  cartão único → `backend/scripts/avisos-ausencia.py --ligar
  adm01@healthsafetytech.com --aplicar` → conferir recado + 1 cartão. Ver
  `docs/claude/guardi.md` § "Aviso de pedido de ausência".

**Retomar em 27/11:** (1) rajada das 07:30 sem `Request timed out`
(`/tmp/filtro_prep.py` na VPS); (2) `backups_execucao` com as linhas das
03:20 (banco) e 03:30 (gateway); (3) primeiro `exec` natural da nina no
contêiner. Pendências soltas: Guardi sem o carimbo "quem fala neste turno"
do PK-07 (o `miguel-bot` tratou o Erick como Miguel — candidato à Onda 1);
`relatorio_espelhos` com a Lidisay; CSV fictício em `tmp/` do workspace do
Bruce (inofensivo, apagar quando quiser).

- **Rajada das 07:30 reprovou e foi corrigida.** 23 `Request timed out` (lane
  wait sumiu, sem OOM). Causa: sem `requestTimeoutMs`, o OpenClaw dá **1,5 s**
  ao `tools/list` de cada MCP; a ponte respondia do cache (log vazio) e o
  `banco-mcp` caía igual — o atraso era o laço do gateway. 3 falhas = 60 s fora.
  `scripts/prazo-catalogo-mcp.py --aplicar` pôs `requestTimeoutMs: 60000` nas
  87 entradas (backup `/root/openclaw.json.antes-prazo-catalogo`); o
  `entrada_mcp_banco` já o leva para banco novo (**sem deploy**).
  **Conferir na rajada de 27/11 07:30:** zero `Request timed out`.
- **Resumo das 8h do Midas:** os dois entregues; o alerta "precisa ter R$ 78.262"
  bate com `fluxo_acumulado_conservador` da semana 0 da `gold.caixa_semanal`. A
  tabela de 7 dias (+R$ 524 mil) é outra régua: vai até 03/12 e não conta os
  R$ 101.605 de a pagar em aberto da semana — certo, mas lê como contradição.
- **Quadro da Nina 08:30:** entregue, 22 de 22.
- **PK-10 fechado no papel:** `docs/riscos-e-plano-de-emergencia.md` (02-37).
  Escrevendo, achei o **backup do banco morto desde 08/09** (último dump bom
  07/09): container errado (`pgweb`) e `service_role` sem `SELECT` em 3
  sequences. `042` aplicada e conferida; `scripts/instalar-backup.sh` corrigido
  (container pelo label `erick_hsos-banco`, falha não deixa 0 byte). Reinstalado
  pelo Erick às 08:54: dump de 10,9 MB, restore com 0 erro e contagens iguais
  às do banco vivo. **Conferir o dump automático de 27/11** (> 50 KB). Próximo do plano: alarme de backup que falha (§4 item 1).
- **Alarme de backup (26/11, §4 item 1 do plano):** `backups_execucao`
  (`043`, aplicada e conferida) + `app/guardiao_backups.py` (avisa quando a
  última falhou ou 26 h sem sucesso, inclusive nunca; 1×/dia por origem) +
  `POST /backups/registro`. **Ligado de ponta a ponta em 26/11, 09:08:**
  backup do banco reinstalado, deploy `4e4d61f`, `configurar-registro.sh`
  rodado e um backup real do gateway gravou a linha. Os dois `veredito` dão
  "tudo certo". **Conferir em 27/11** as linhas das 03:20 e 03:30.
- **PK-06 no ar para nina e atlas (26/11):** Docker na VPS do gateway (sem
  iptables), sandbox `mode: all`, `elevated` fechado por agente. Conferido:
  `sandbox explain`, `docker inspect` do contêiner real, e a nina respondeu pela
  MCP de dentro da sandbox (28 contas). O `exec` dela ainda não foi visto rodando
  lá dentro — ela recusou o `ls /root` pelas regras-base do PK-07. **Conferir no
  próximo `exec` natural** (painel HTML): `docker exec` no
  `openclaw-sbx-agent-nina-*` deve ter o arquivo no `/tmp`.
- **Bruce na sandbox (26/11)**, sem esperar a Lidisay: o único `exec` real dele
  (espelhos do Flash, 24/11) lia a própria SESSÃO para levar o CSV ao python —
  caminho que na sandbox não existe. `scripts/bruce-calculo-em-arquivo.py` pôs
  no `TOOLS.md` o caminho novo (`write` em `tmp/` → conferir linhas → python).
  Testado com CSV **fictício** de espelhos: números certos, e no 2º pedido o
  `write`+`exec` rodou em `/workspace/tmp` dentro do contêiner. ⚠️ No 1º ele
  contou de cabeça (6 linhas) e disse "conferido" — texto reforçado ("sempre,
  mesmo com poucas linhas"). **Com a Lidisay:** ferramenta `relatorio_espelhos`
  no molde da `relatorio_ponto` (a resposta de 24/11 é o rascunho). Depois, PK-11.
- **PK-11 no código (26/11):** plugin `vps-gateway/plugin-cracha/` +
  `app/cracha.py` + `_contexto` do e-mail e do bot. Spec
  `docs/superpowers/specs/2026-11-26-pk11-cracha-do-turno-design.md`.
  **No ar (26/11, 10:10):** deploy `d6b23e1`, plugin carregado (9 plugins no
  boot), segredo nas duas pontas. Provado: (1) a API de produção aceita o
  crachá do plugin instalado e recusa o forjado (rodado dentro do contêiner);
  (2) o Erick pedindo a agenda ao `miguel-bot` recebeu "esta é de outra
  pessoa" — frase que só o caminho do crachá produz. ⚠️ O log de produção NÃO
  mostra `INFO` da aplicação: o "crachá ok" do `ler_cracha` não aparece lá.
  **ONDA 0 FECHADA (12/12).**
- **PK-07 fechado em produção:** deploy `3839428` no ar desde 07:57; regras-base
  gravadas nos cinco `SOUL.md`; a `nina`, perguntada pela conta do Erick,
  identificou pelo carimbo (e-mail primeiro, nome editável, última linha).

## ▶ Retomar em 26/11/2026 — fechar a Onda 0

1. **07:30–08:30, conferências:** rajada (`/tmp/filtro_prep.py` na VPS: zero
   `Request timed out`, `bundle-tools` ~5 s, `lane wait exceeded` sumiu com a
   fila de 6); resumo das 8h do Midas (caixa com o fix do DataCore); quadro da
   Nina das 08:30.
2. **Se o Erick deu o deploy:** `scripts/regras-base-especialistas.py --aplicar`
   e perguntar à `nina` quem fala com ela (com ok dele) → PK-07 fechado.
3. **PK-10:** escrever o plano de emergência do gateway (item 02-37).
4. **PK-06:** sandbox da nina/atlas (sem Docker na VPS — ver o levantamento
   abaixo) e o Bruce sem `exec` depois de falar com a Lidisay sobre o ponto.
   PK-11 vem depois.

TaskHS: o Erick marca PK-02, PK-04, PK-08 (Onda 0) e PK-12, PK-47 (Onda 1); o
PK-10 está marcado sem o plano de emergência.

## ▶ Retomar em 25/11/2026 — Onda 0 do remix do DN.OS (sessão de 24/11)

A análise do remix de novembro (8 seções, 45 pacotes em ondas) mora **fora do
repo**, em `~/projetos/analise-dnos-2026-11/` (o repo é público e ela lista
defeitos vivos). As escolhas do Erick estão no README de lá.

**Feito em 24/11, tudo em produção e marcado no TaskHS** (cartão "HS.OS — Onda 0 ·
Segurança"). Cada um tem spec em `docs/superpowers/specs/2026-11-24-*`:

| pacote | o quê |
|---|---|
| PK-47 | os 9 `banco-*` viraram o serviço `banco-mcp` (loopback da VPS do gateway) — o OpenClaw subia 9 `npx` **por sessão**, sem olhar o `deny`, e a VPS entrava em OOM. Swap de 2 GB. Ver `vps-gateway/banco-mcp/` e `docs/claude/gateway-operacao.md` |
| PK-05 | Midas/Flow sem `exec`/escrita; os 4 não-orquestradores sem `sessions_list/history`; ninguém com `memory_search` (quebrado). Conferido por `tools.effective` |
| PK-01 | prévia HTML só com chave e endereço próprios, SVG/XML baixam, `enderecoSeguro` nos nós, `_para_html` com filtro em duas passadas |
| PK-48 | autor de mensagem de canal sai do token e do perfil |
| PK-03 | `/uso/*` e `/gateway/agents|sessions` só admin; relatório recusa sem `solicitante`; `test_portas_fechadas.py` |
| PK-09 | não havia anexo antigo público (só os 20 avatares); wiki com nome uuid |
| PK-10 | backup `restic` cifrado no R2 (bucket `hsos-backup-gateway`, bloqueio de 30 dias provado) e reinício que confere runs ativos. Ver `vps-gateway/backup/` |

**Conferir de manhã:** o 1º backup automático (03:39 BRT,
`journalctl -u backup-openclaw`), a rajada das 07:30 sem OOM, e o **conteúdo**
da varredura e do resumo das 8h do Midas (em 24/11 só se viu que rodaram).

**PK-08 em produção (25/11, `c62b93e`):** as 18 senhas dos 9 conectores de
banco cifradas por valor (`app/credenciais.py`, chave derivada da
`EMAIL_CHAVE_CIFRA`; prefixo `cifra:v1:` vindo de fora é 400) e `ler_segredo`
que não cacheia falha. Conferido pela API: listagem com os nomes das chaves e
`testar-banco` ok nos 9. A senha segue em claro no `openclaw.json` da VPS
(cabeçalho `X-Banco-Url`) — fecha com o PK-06.

**PK-02 em produção (25/11, `965de8e`):** a ponte do artefato vivo só atende
o dono (servidor exige `artefato_id`), `hsos.user` sem e-mail e CSP no iframe.
Conferido pela API: painel da Nina (dono Nicholson) pedido pelo Erick →
`not_owner`; painel do próprio Erick → responde; sem `artefato_id` → 422.

**PK-04 em produção (25/11, `39fe5e9`, migração 041):** admin só pelo SSO
Microsoft (senha certa → 403; o Erick entrou pelo SSO como `ti@` antes do
deploy) e limite no login por senha (5 falhas/e-mail ou 30/IP em 15 min → 429).
Conferido contra produção: e-mail inexistente 401 ×5 com o mesmo tempo de
bcrypt (0,47 s), 6ª tentativa 429; 5 linhas na `login_tentativas` com o IP real
(não o do proxy). Emergência: `LOGIN_SENHA_ADMIN_EMERGENCIA=true` no EasyPanel.
MFA é configuração do Entra.

**PK-12 (25/11, `a3f590f`):** no gateway, fila `maxConcurrent` 6 e a `nina` com
teto próprio (30.000/80.000) — gravado e conferido relendo (28 agentes, só a
nina mudou). O backend que lê o teto por agente está na `main` **sem deploy**
(até lá ele segue recusando acima de 20.000, o lado seguro). Compactação com
roteiro: inviável pelo RPC (ver `docs/claude/gateway-operacao.md`). **Conferir na
rajada de 26/11:** `lane wait exceeded` no log.

**PK-07 (25/11, `f3ebafb`, na `main`, sem deploy):** carimbo "quem fala neste
turno" no fim de cada turno dos especialistas e regras-base no `SOUL.md` dos
cinco. **Ordem:** deploy → `scripts/regras-base-especialistas.py --aplicar`
(nunca antes: a regra negaria autoridade a quem chega sem carimbo) → perguntar
à `nina` quem fala com ela (combinar antes, é `chat.send`).

**PK-07 fechado no código (25/11, até `e0fc82e`):** cinco rodadas da revisão de
segurança aplicadas — carimbo com o e-mail primeiro, nome entre aspas JSON,
desarme normalizado em todos os caminhos, e a defesa é a POSIÇÃO (só a última
linha vale). Produção: deploy → `regras-base-especialistas.py --aplicar` →
perguntar à `nina` (com ok do Erick).

**PK-06 — levantamento feito em 25/11, nada mudado ainda.** Decisão do Erick
(25/11): o Bruce também perde `exec`; quando o ponto precisar, ajustamos.
- ⚠️ **A VPS do gateway não tem Docker** — a sandbox padrão do OpenClaw
  (`agents.list[].sandbox`, backend `docker`) exigiria instalá-lo na máquina
  que já teve OOM. Alternativa da doc: backend `ssh` para um usuário sem
  privilégio. Ler `docs/gateway/sandboxing.md` do OpenClaw antes de escolher.
- Uso real em 30 dias (sessões na VPS): **nina** 47 `exec` (python3 e awk
  montando painel HTML a partir de TSV em `/tmp`, 2 `curl`); **atlas** 27
  (python3 de dias úteis e geração de HTML em `/tmp`); **bruce** 43 — ⚠️ é o
  **ponto do Flash**: lê as próprias sessões `.jsonl` e `marcacoes.tsv`/
  `espelhos.tsv`, `/tmp/flash/calc.py`, procura o CSV com `find /`. Ou seja,
  o ponto USOU o terminal nos últimos 30 dias (o `relatorio_ponto` é que nunca
  foi chamado) — tirar o `exec` do Bruce quebra esse fluxo; avisar o Erick e a
  Lidisay antes.
- O que a sandbox da nina/atlas precisa: python3, `/tmp` gravável, workspace;
  rede quase nada.

**Resta da Onda 0:** PK-06 (exec fora do root —
inclui decidir o Bruce: o ponto do Flash passa por `exec` dele, e o
`relatorio_ponto` nunca foi chamado; ver com a Lidisay), PK-07 e PK-11 (dependem).
**mcp-ponte no ar (25/11, `6e13948` + `132801e`):** os 78 MCP `hsos-*` passam
pela ponte no loopback da VPS (`vps-gateway/mcp-ponte/`), com `initialize` e
`tools/list` em cache. `bundle-tools` caiu de ~20 s em toda mensagem para 5,3 s;
o resto é do próprio OpenClaw (87 clientes, ~1.350 ferramentas). **Conferir na
rajada de 26/11 07:30:** zero `Request timed out` e nenhum bot sem a própria
ferramenta (`python3 /tmp/filtro_prep.py <desde> < /tmp/openclaw/openclaw-2026-11-26.log`).

**Ritmo combinado:** um pacote por vez, conferido em produção antes do
próximo; spec → plano → execução sem pedir aprovação, dentro de três limites —
não atrapalhar o que funciona, não piorar a eficiência, não gastar mais.

## Retomar em 10/11/2026 (sessão de 09/11)

No ar e publicado em 09/11: Guardi (renomeação), membros de tarefa no TaskHS,
acrescentar itens a checklist existente, anexo e imagem no `ler_anexo`, e-mail
marcar como lido e **agenda e lembretes** (`/agenda`, migração `032`, disparador).
Ferramentas publicadas no gateway e `AGENTS.md` dos 23 Guardis reescritos.

**10/11:** o Erick conferiu a agenda — o lembrete das 12:29 disparou na hora,
apareceu na `/agenda` e o Guardi mandou a mensagem. Entrou o changelog
("O que há de novo?", v2.2.0) — a partir daqui toda mudança fecha com entrada
em `frontend/src/data/changelog.ts`. Celular e Iris ficam para depois, por
decisão dele (o celular vai ganhar uma rodada de ajustes de uma vez).

**Deploy pendente (10/11)** — v2.2.0: changelog, Responder citando e conversa
consigo mesmo. As migrações **033, 034 e 035 já estão aplicadas** em produção
(a tela nova chama `GET /channels/pessoal` ao carregar, então a 035 tinha que
vir antes). O `banco-hsos` da `nina` já foi republicado com `hsos_agente`.
Depois do deploy: conferir no navegador a conversa pessoal (desktop e celular)
e o Responder.

**11/11:** no ar a v2.2.0 e, no gateway, a `iris` com `inadimplencia` (como o
Nicholson) e os 23 Guardis com `datacore_consultas`/`datacore_consultar` (login
do dono). DataCore aceita token de agente em 27 leituras (`8086a6a`) e confere
papel nas rotas irmãs (`5d12b61`, `673a0b9`). Conferido perguntando: `iris`
deu R$ 806.877,01 / 179 empresas; `atlas` não enxerga a ferramenta;
`erick-bot` lista as duas. Testado pelo Erick no chat (faturamento, estoque,
"vendemos para a Aperam?"). Notas de entrada no catálogo (DataCore `4fb20e4`,
só a DIRETORIA: `erick-bot` e `djalma-bot`); backend em produção `96a4857`.

**Próximos (11/11):**
- Avisar o time para testar o DataCore no Guardi (texto pronto no clipboard do
  Erick em 11/11 — refazer se perdeu).
- Proposta pendente de ok: no `AGENTS.md` dos Guardis trocar "Recusou? … não
  contorno" por "tento outra consulta do catálogo que o login permita; só se
  nenhuma servir, digo que é permissão" (o modelo pode parar no 403 de
  `clientes` quando `vendas` responderia).
- Deploy do front para a v2.3.0 aparecer no "O que há de novo?" (se ainda não).
- DeepSeek recebendo dado do DataCore de todos: confirmar com o Erick que o
  risco LGPD aceito no piloto vale para todos.

Pendente, em ordem:
1. ~~Iris → Inadimplência~~ feito em 11/11.
2. **Conferir a agenda** com o Erick: o lembrete de teste das 12:29 de 09/11 no
   `erick-bot`; a página `/agenda` no navegador (nunca vista); e o risco
   documentado — responder ao recado enquanto o turno do lembrete roda (bolhas
   coladas?).
3. **Celular sem atalho para a Agenda** (o `AppCelular` não tem menu inferior) —
   decidir com o Erick.
4. Risco aceito e revisável: instrução de lembrete plantada por e-mail lido roda
   depois no turno autônomo (ver a seção da agenda em `docs/claude/guardi.md`).

Ponto de retomada da portagem. Atualizado em **03/09/2026**. Leia isto, depois
`CLAUDE.md` e `docs/ROADMAP.md`.

👉 **Voltando na segunda (17/08)?** Pule para
[*Segunda-feira — por onde pegar*](#segunda-feira--por-onde-pegar).

🎉 **O front saiu do Supabase.** Nenhuma chamada `.from()`, nenhum
`functions.invoke`, nenhum `supabase.channel`. O único arquivo que ainda
importa o client é o próprio `integrations/supabase/client.ts`, que existe só
para lançar caso alguém o use. **Zero** edge functions por portar.

👉 **Arena e voz seguem pausadas; a War room voltou em 01/09** — ver
[`EM-CONSTRUCAO.md`](EM-CONSTRUCAO.md).

👉 **Vai testar o sistema?** [`TESTAR-SEGUNDA.md`](TESTAR-SEGUNDA.md) é o roteiro
da **fase da migração** (escrito em 07–10/08), e essa fase fechou. Continua útil
para o básico — túnel, subida, login. Para o que mudou depois, veja
[*Conferir no navegador*](#conferir-no-navegador) logo abaixo.

🏢 **EscritorioHS (escritório virtual) — retomar por
[`ESCRITORIOHS-CONTINUAR.md`](ESCRITORIOHS-CONTINUAR.md).** No ar com mapa
próprio da HS; próximo é o sub-projeto B (ligação com o HS.OS).

---

## O que aconteceu em 03/09/2026

**A cauda do tempo real tinha causa, e eram dois defeitos no cliente.** A
seção *O que NÃO foi conferido* de ontem registrava "a cauda existe; não se
sabe de onde ela vem". Sabe-se agora, e nenhum dos dois é rede:

1. **Reconexão fantasma, que vira cascata.** Os tópicos vão na URL, então
   trocar de canal refaz a conexão. O `onclose` da conexão substituída chegava
   com `socket` já apontando para a nova e **mesmo assim agendava outra
   reconexão**; passado o backoff, ela derrubava a saudável, cujo `onclose`
   agendava mais uma. Medido em teste: **7 sockets em 60 segundos** a partir de
   uma única troca de canal. A escada de espera é 1, 2, 4, 8, 16, 30s — e a
   entrega de **11,6s** cai entre 8 e 16.
2. **Conexão aberta e morta.** Sem vigia de silêncio, `readyState` fica `OPEN`
   para sempre e a aba fica surda até alguém recarregar. O servidor já contava
   com esse vigia: o comentário de `_INTERVALO_PING` afirma que "o cliente usa o
   silêncio prolongado como sinal de queda". **O cliente não usava.**

E ao reconectar agora **ressincroniza** — não há replay do que passou durante a
queda. ⚠️ **Mas medir derrubou a justificativa que eu tinha escrito para ela:**
sem ressincronizar a tela também se recuperava, e mais rápido (33,5s contra
55,9s), porque a cascata fazia a aba reconectar sem parar. O defeito trabalhando
a favor, ao custo de 113 conexões por minuto.

Matar a cascata trocou um problema visível por um invisível: a aba passou a
esperar o backoff inteiro, até 30s. O conserto disso é `0879d60` — voltar para a
aba reconecta na hora, e a recuperação virou **124 ms** depois de a pessoa
olhar.

Tudo isto foi medido na pilha local, com navegador de verdade:
[`CONFERENCIA-REALTIME-2026-09-03.md`](CONFERENCIA-REALTIME-2026-09-03.md) —
incluindo o que **não** foi conferido.

⚠️ **E não prova que aquelas duas medições de 02/09 foram estes defeitos.** Prova
que os defeitos existem e produzem exatamente esse sintoma. A confirmação é a
próxima medição com uso real, **trocando de canal**, que é o gatilho.

**O guardião refazia briefing no fim de semana.** `_hora_marcada` lia só o
minuto e a hora do `expr` e ignorava `* * 1-5`. No sábado o cron corretamente
não roda, o documento corretamente não existe, e o guardião concluía que tinha
falhado: 20 documentos e 20 reservas `briefing_refeito:*` em sáb 22, dom 23,
sáb 29 e dom 30/08 — vinte execuções de agente e vinte alertas ao administrador
anunciando falha que não houve.

**A tela mostrava o horário do cron em UTC sem dizer que era UTC** — "Dias úteis
às 10:30" para um briefing que chega 07h30. Duas cópias de `describeCron`
viraram uma função pura, agora em Brasília e com a etiqueta.

**Varredura das pendências: três já não existiam.** As skills saíram para
`backend/skills/` (o 404 morreu), o `agentToAgent.allow` tem os cinco agentes,
e `cron` está negado em todos — inclusive na `nina`, que é quem se agendou em
25/08. A senha do superusuário e as feature flags estavam descritas errado
neste arquivo; corrigidas acima.

**O que continua aberto:** a `nina` segue com `channels` vazio em
`agent_profiles` (as outras quatro têm `{webchat}`), e `role` está vazio nos
cinco — quem carrega o papel é `specialty`.

---

## O que aconteceu em 02/09/2026

**A empresa entrou.** De 4 contas para **27**, e a conversa entre pessoas voltou
ao produto. O registro medido está em
[`CONFERENCIA-CHAT-PESSOAS.md`](CONFERENCIA-CHAT-PESSOAS.md) — leia de lá a
seção *O que NÃO foi conferido* antes de continuar o trabalho.

O que entrou em produção: as migrações `014` (a regra de quem vê um agente vira
função SQL com trigger) e `015` (canal de grupo só o administrador cria), os
dois canais DM órfãos apagados, e as 23 contas que faltavam do quadro do
TalentHS. Front deployado e confirmado no bundle.

**Onde pegar amanhã: os Passos 1, 2 e 4 da Tarefa 8.** As rotas de produção com
token de colaborador e de administrador, e a conversa no navegador com duas
contas. Nenhum dos três rodou. A conversa entre pessoas **nunca teve uma
mensagem sequer** neste sistema — nada em produção comprova aquele caminho.

⚠️ **Comparar `openapi.json` NÃO diz se o backend novo subiu.** Tentei: 195
rotas dos dois lados, nenhuma diferença — e não prova nada, porque esta entrega
não criou rota nenhuma, mudou o comportamento dentro das existentes. Método
errado para a pergunta. Quem responde é o Passo 1.

**Dado de pessoa em repositório público.** O `005` e o `006` descreviam a
coordenadora do RH pelo nome, com e-mail e cargo, em comentário; o teste da
carga tinha o mesmo registro. Trocado por gente inventada — e a branch foi
reconstruída commit a commit antes do push, porque limpar só o arquivo deixaria
o dado vivo no histórico que sobe junto. A branch original ficou guardada em
`backup/chat-entre-pessoas-pre-limpeza`. **Não devolva nome real ao fixture.**

**A senha antiga do superusuário do Postgres não autentica mais** em
`62.72.11.28:2222` — a rotação, dada como pendente desde ago/2026, foi feita.
Conferido só nesse host/porta/banco. Sobrou `backend/.env.superusuario` com a
credencial morta dentro: vale apagar.

---

## O que aconteceu em 01/09/2026

Dia de conferir o que 31/08 deixou marcado, e o que mais apareceu ao conferir.
O registro medido está em [`CONFERENCIA-2026-09-01.md`](CONFERENCIA-2026-09-01.md).

**Os cinco briefings passaram de primeira** (07:32–07:50), confirmando o conserto
da janela de contexto. O `/monitoring` encheu. Os `conversation_resets` caíram de
31 para 11 por semana — mas **sem tráfego que prove**: 14 mensagens em 31/08,
nenhuma em 01/09. Zero reset sem uso não separa conserto de silêncio; reconferir
na primeira semana de uso real.

**A lição do dia, que se repetiu três vezes: contar linha não é conferir dado.**

- Dei o `/monitoring` por resolvido olhando `count(*) > 0`. O coletor gravava
  **seis campos chumbados** — `version`, `uptime_seconds`, `messages_total`,
  `cache_hit_rate`, `error_rate`, `tool_calls`. De nove, três eram medidos.
- A War room ia mostrar todos os agentes apagados: `agent_stats.status` vale
  `"ok"`, não `"online"` — é resultado da última execução, não sinal de vida.
- Os nós iam subir sem rótulo: `agent_profiles.role` está **vazio** nos cinco;
  quem carrega o papel é `specialty`.

A régua que ficou no código, em `app/warroom.py` e `app/coletor_metricas.py`:
**medido ou `NULL`, nunca zero inventado.** Numa parede vista de longe, `0%` é
lido como medição.

**E dois bugs que só apareceram renderizando**, não na suíte: o rótulo de um nó
cuspiu o CSS de um artefato publicado pela tela toda, e o `dangerouslySetInnerHTML`
herdado transformava mensagem de agente em DOM — XSS numa tela que qualquer um
com o link da TV enxerga. Ver [`EM-CONSTRUCAO.md`](EM-CONSTRUCAO.md).

**A War room voltou**, re-fonteada: 6 das 12 tabelas que a `warroom-feed` lia
estão vazias, então portar fiel teria subido uma TV em branco. A constelação
original é a mesma; só a origem dos dados mudou.

⚠️ **Front e back sobem separados no EasyPanel.** Deployar um só descasa as
versões, e foi o que deu tela branca em produção. `lib/warroom-feed.ts` agora
normaliza a resposta na fronteira, então a tela degrada em vez de quebrar — mas
a regra continua: mexeu nos dois, sobe os dois.

**Três contradições entre documentos** foram corrigidas — o Lote 6, o Lote 7 e o
bloqueio do Lovable descreviam estado que não existia mais. Todas da mesma forma:
um documento recebeu o fato novo e o outro não foi visitado. Nenhuma aparece
lendo; só cruzando. O `ROADMAP.md` é o que mais atrasa, por ser o mais citado.

---

## O que aconteceu em 26/08/2026

Voltando depois de quatro dias, a Base de Conhecimento estava **impossível de
ler**: 237 documentos, dos quais **197 eram ruído de um único cron**. O pedido
era "melhorar a organização dos documentos"; o problema era outro.

**Uma torneira aberta desde 25/08 às 05:25.** A `nina` criou para si um cron
`everyMs: 180000` — 3 em 3 minutos, sem prazo e sem condição de saída — para
vigiar se a `iris` desbloqueava. **560 execuções em 28 horas**, um documento novo
a cada uma. Ainda estava rodando quando a sessão começou; só parou porque o Erick
abriu a tela e estranhou.

⚠️ **Ela acertou o diagnóstico e errou a ação.** Escreveu "a sessão dela segue
travada no contexto estourado" e tinha `avisar_administrador` liberado — usou na
mesma conversa, para outra coisa. Escolheu patrulhar.

⚠️ **E o pedido nem era da `iris`.** Era "quem comprou bafômetro e não tem
calibração": calibração mora no GestorHS, que é do `flow`. O roster dela já dizia
isso, em texto corrido. Só pegou quando virou palavra nominal na tabela.

**O que foi feito, em três camadas independentes:**

1. `cron` negado aos cinco agentes, e posto em `_DENY_NAO_MCP` para não sumir na
   próxima publicação de conector. Conferido perguntando a ela.
2. `AGENTS.md` da `nina`: `bruce` entrou na tabela (faltava), calibração ficou
   nominal, pedido que cruza dois domínios volta para quem pediu, e a seção
   "Heartbeat" — que **convidava** a verificações periódicas — virou "eu não me
   agendo, e não fico vigiando", com o incidente escrito por extenso.
3. `app/guardiao_crons.py`: o disjuntor, na ronda do vigia.

**Achado de brinde, e grave:** `Hub.publicar` é síncrono e de três argumentos; o
`mcp_alerta` chamava com dois e com `await`, dentro de um `except`. **O push do
alerta ao administrador nunca funcionou** — só aparecia ao recarregar a tela.

⚠️ **Fica em aberto, e é de negócio:** o CEO pediu a lista de compradores de
bafômetro sem calibração e **nunca recebeu**. Está registrado num documento na
base, marcado como pendente, com os números parciais e o motivo de eles estarem
inflados (a régua pegava bocal e sensor, não só aparelho). Refazer o pedido, ao
`flow`, com a régua fechada antes e em duas etapas, é o próximo passo natural.

## O que aconteceu em 21/08/2026

Dia que começou com "o dia começou certo?" e terminou com **dois defeitos que se
escondiam bem**: um como ausência, o outro como número exato. O tema é o mesmo de
14/08 — conferir o efeito, não a configuração — com uma variação nova: **conferir
a coisa errada e dar certo**.

**A meta do trimestre saía com R$ 787 mil a mais.** `MESES_ANALISE` era lido
0-based pelo painel do DataCoreHS e 1-based pela skill: mesma chave, trimestres
diferentes. O briefing dizia 78,6% e faltando R$ 678 mil quando era **53,7% e
faltando R$ 1,46 milhão**, na véspera do fechamento. Normalizado nos dois lados.
⚠️ E o número errado tinha ✅ em **três** lugares, incluindo a âncora de
conferência da própria skill — porque a âncora conferia janeiro, que passa igual
com o trimestre errado. Ver *Config compartilhada* no `CLAUDE.md`.

**O briefing de Serviços não saía havia dias.** A sessão `cron:<jobId>` do `atlas`
acumulava entre execuções (`isolated` **não** é sessão nova) e estava em 40.588 de
uma janela útil de 41.536. O vigia não a via porque media contra a janela crua —
seu limiar caía **depois** do ponto de falha. Corrigido para `janela − reserveTokens`.

**E o agente gastava o contexto atrás de uma comparação que não existe:** o funil
de serviços do HSGrowth só entrou em uso em **20–22/07/2026** (antes: 6 cards de
teste em junho). Não é coleta quebrada — `audit_logs` registrou ~6.000/semana o
tempo todo. Está escrito na skill `funil-servicos` e no texto do cron.

**Os quatro itens que ficaram em aberto foram fechados:** `delivery: none` nos
cinco briefings (o `announce` sem canal fazia toda execução dizer `error`, mesmo
quando o documento saía), o cron de Serviços reescrito, o buraco do HSGrowth
explicado, e **agendar pela tela**, que nunca teve um chamador sequer.

⚠️ **A frente seguinte não foi escolhida.** O backlog de 15/08 fechou. Os
candidatos são a varredura do idioma `(r.get("payload") or r)` — 18 ocorrências,
e já mordeu uma vez — e o `delivery.mode: "webhook"`, que trocaria o
monitoramento puxado por aviso ativo quando um briefing termina ou falha.

## O que aconteceu em 14/08/2026

Dia longo e de tema único: **quase tudo que parecia funcionar estava conferindo a
configuração em vez do efeito.** Sete frentes, e o mesmo defeito de método em
todas.

**A Nina foi liberada para o CEO** (Nicholson, `np@`, `colaborador`). O acesso já
estava certo; o que faltava era o resto desta lista.

**Um agente falar com outro.** O `agent_to_agent` **não é uma ferramenta** — quem
conversa é o `sessions_send`, e `tools.agentToAgent` é a política que o deixa
cruzar a fronteira. E o `allow` lista **quem participa, não quem recebe**: com
`[iris, atlas]`, tanto `iris→nina` quanto `nina→iris` foram recusados. Só com os
três na lista funcionou. Quem *inicia* se controla por agente, com `deny`, que
**remove a ferramenta da lista** em vez de recusá-la em runtime.

**O roster do time foi para o `AGENTS.md`** dos três, não para o `USER.md` —
pessoa se descobre pela chave de sessão, agente se roteia por tabela. Com o
protocolo de perguntar antes de delegar. Testado ponta a ponta: a Nina reconhece
que faturamento é da Iris, oferece as duas saídas, e traz a resposta atribuindo.

**Todo agente alcançava os nove bancos.** `alsoAllow` é **aditivo** sobre o perfil
`coding`, que já libera todo servidor MCP; a publicação por agente organizava sem
isolar. Quem exclui é o `deny`, agora recalculado a cada publicação em
`_deny_de_mcp`. ⚠️ **O `deny` casa pelo nome SEM o prefixo `mcp__`**; a primeira
tentativa gravou com prefixo, passou na conferência e não removeu nada.

**O `avisar_administrador` nunca chegou em ninguém.** Apontava para `172.18.0.1`,
que é a bridge vista de dentro do backend — sem sentido a partir do gateway, que
vive noutra máquina. Corrigido para o domínio público. Hoje ele recusa jailbreak
e dispara de verdade: a linha está em `conversations` e `notifications`.

**Senha virou responsabilidade do administrador.** A HS é fechada e as pessoas
entram pelo **FortiPAM**; colaborador trocando a própria senha dessincronizaria o
cofre. `POST /profiles/{id}/senha` para o admin, `/auth/trocar-senha` restrito.
⚠️ **Não copie esta restrição para outra instalação sem o cofre junto.**

**O colaborador via administração de agente.** `GET /agents/{id}/arquivos` estava
em "só logado" — são os sete arquivos, ou seja, o prompt de sistema que o próprio
agente recusa mostrar. E os `crons` estavam abertos para **escrita**. Treze rotas
passaram a exigir admin; `/agents` continua aberta porque o mapa da frota é visão
do time, com o `AgentResumoPanel` no lugar do painel completo.

**DeepSeek entrou no lugar do Claude.** Provedor não-embutido precisa ser
**declarado** (`baseUrl` + `api` + lista de modelos), não só ter chave. Os três
agentes rodam nele, com delegação e guardrail **reverificados** — tinham sido
testados só em Claude, e trocar o modelo invalida o teste.

**A skill de faturamento tirou um erro de 48% do caminho da diretoria.** A Iris
somava toda nota "emitida" e devolvia R$ 654.645,95 para agosto; o certo é
R$ 441.712,80. A régua veio de `~/projetos/extracao-consultoria`, já conferida
contra a página Financeiro do DataCore.

⚠️ **E a descoberta que mais vale: skill publicada não é skill usada.** Publicada,
listada pelo gateway, e a Iris confirmando que a enxergava — ela respondeu errado
assim mesmo. Carregar sob demanda depende de o agente **lembrar**, e isso varia
com o modelo. O que resolveu foi um **ponteiro curto no `AGENTS.md`**: "pergunta
sobre X começa abrindo a skill Y".

**O painel do agente parou de mostrar zero.** `usage_events` e
`agent_integrations` têm zero linhas e nunca tiveram escritor, enquanto o gateway
tinha 38 sessões, 1,01 milhão de tokens e US$ 4,77. Os dois passam a cair para o
gateway quando a tabela está vazia — o coletor retoma a precedência sozinho
quando existir.

### O fio que costura o dia

Cada uma dessas frentes falhou do mesmo jeito: **alguém conferiu a configuração e
chamou de verificado.** O `deny` gravado que não removia nada; a auditoria
aprovando o alerta pelo `alsoAllow`; a skill listada e não usada; a tela dizendo
US$ 0,00 por ler tabela vazia.

O que funcionou, sempre, foi **perguntar ao agente** ou **olhar o efeito final**.
Deixe isso valer para o que vier na segunda.

---

## O que aconteceu em 13/08/2026

Dia inteiro na tela de **Conectores**, que passou de "parece funcionar" para
funcionando. Quatro consertos e uma descoberta que muda o desenho.

**Conectores (APIs de terceiros).** Editar um conector apagava as chaves que
você não redigitou. A tela nunca recebe os valores — está certo —, mas também
não sabia que existiam, então abria em branco e o servidor tratava o que a
pessoa digitou como o conjunto final. Agora a listagem devolve `credential_keys`
(os **nomes**, nunca os valores) e o PATCH mescla por chave.

**Provedores de LLM.** O card da Anthropic dizia "não conectado" sobre a
credencial que estava alimentando a `nina` naquele instante. O front já tinha a
lógica certa (`nativas`, em `LlmProvidersSection.tsx`); o backend é que nunca
mandava `perfis`. Mesma família do `useAgents` que derrubava quatro campos
declarados — **TypeScript afirma, não confere**.

**E o principal: configurar LLM pela tela funciona.** Passei o dia afirmando o
contrário, três vezes, e o Erick segurou o argumento de que o pessoal da dn.ia
não toca a VPS. Ele estava certo. Detalhes e os erros de raciocínio estão em
`docs/claude/gateway-operacao.md`, seção *"Configurar LLM"* — vale ler antes de mexer em `llm.py`.

A `nina` ficou muda por horas por causa de uma chave inválida, não por nada
disso. Quem resolveu foi o log do gateway
(`journalctl --user -u openclaw-gateway.service`), que desfez **cada** palpite
que fizemos por correlação. É a primeira ferramenta a usar quando um agente
falha, não a última.

**Limpeza feita no mesmo dia:** 6 sessões de teste no gateway, o log de criação
de dois agentes que não existem, 6 mensagens de canal de teste, e as 4
tentativas que gravaram *"The agent run failed"* **como se fosse fala da
`nina`** — ela relia a conversa e via aquilo como coisa que tinha dito. Backup
em `~/backups/limpeza-2026-08-13/*.csv`. Na VPS saíram as pastas de agente
morto e os workspaces órfãos (`~/limpar-vps.sh`, com arquivo `.tar.gz` antes de
remover).

### Bancos de dados viraram o quarto tipo de conector

E a `nina` já consulta o banco do HS.OS pela tela — cadastro → `mcp.servers` no
gateway → `tools.alsoAllow` do agente, tudo por `config.patch`, sem tocar a VPS.

**Banco é tool, não skill.** Consultar é ação; o agente não precisa reaprender a
consultar, precisa poder executar. Skill continua sendo o certo para
procedimento com julgamento nosso dentro — como criar um agente. A troca custa
contexto (tool ocupa o prompt todo turno, skill só quando invocada) e para banco
compensa.

⚠️ **O usuário do banco é a trava, não a nossa coluna.** `db_somente_leitura` só
escolhe qual credencial usar. O usuário `leitura` do HS.OS tem
`pg_read_all_data`, `default_transaction_read_only = on` e **`BYPASSRLS`** — os
dois primeiros recusam escrita antes de olhar permissão; o terceiro foi preciso
porque as 191 policies de RLS exigem `auth.uid()`, que só existe quando o
backend emite `SET LOCAL app.current_user_id`. O servidor MCP abre a conexão e
manda SQL puro, então **sem `BYPASSRLS` as 69 tabelas devolviam zero linhas** e
a agente concluía que o banco estava vazio.

⚠️ **`sslmode=prefer` não quer dizer o mesmo em todo driver.** O libpq (psql,
asyncpg) rebaixa para texto puro quando o servidor recusa SSL; o node-postgres,
que roda dentro do MCP, trata como exigência e falha. O teste passava e o agente
falhava. Use `disable` para servidor sem SSL — a tela avisa e a publicação
recusa.

⚠️ **Dívida conhecida:** o servidor MCP recebe a URL por argv, e argv aparece no
`ps`. Contido enquanto só o root roda na VPS; **deixa de ser aceitável quando
existir escrita**, e o conserto é um servidor MCP nosso lendo do ambiente. Por
isso publicar banco marcado como leitura-e-escrita responde 501 hoje.

---

## Segunda-feira — por onde pegar

O que estava aqui era a ordem de 12–13/08, e ela **fechou**: a aba Empresa, os
sete arquivos da `nina`, a skill `criar-agente` e a criação do primeiro agente
pela orquestradora. A `iris` (DataCoreHS) e o `atlas` (GrowthHS) existem, e os
três passam no `python scripts/auditar-agente.py <id>`.

✅ **A lista de 17/08 fechou** — Skills, guardrails, sessões recentes e o
coletor. O que cada um virou está abaixo, riscado, porque o **porquê** de cada
decisão ainda vale na hora de mexer.

A frente seguinte ainda não foi escolhida. Os candidatos naturais são o
[backlog do primeiro uso real](#-backlog-do-primeiro-uso-real-1508--não-é-a-frente-atual)
— a skill do CRM para o Atlas e o preço do DeepSeek são os dois que produzem
número errado — e as pendências de produção logo abaixo.

Ordem que foi combinada e cumprida em 17/08:

1. ~~**Skills — a página.**~~ ✅ Hoje `/skills` lê `public.skills`, que tem **zero
   linhas**, enquanto `/skills/catalogo` já lê o gateway e devolve **55**. A
   página mostra a tabela vazia. O dado está a uma chamada de distância; é o
   mesmo conserto do consumo e das integrações, já feito em `agents.py`.

   ⚠️ Distinga **nossas** de **embutidas**: `skills.status` traz `bundled` e
   `source` (`openclaw-managed` são as nossas — hoje `criar-agente` e
   `faturamento`). Das 55, 51 são do próprio OpenClaw.

2. ~~**Guardrails no painel.**~~ ✅ `GET /agents/{id}/guardrails` lê `agent_profiles` e
   devolve `[]`. É a área que mais mexemos esta semana e a tela não mostra nada
   do que foi configurado. Ver onde a configuração real mora antes de escrever:
   parte está no `SOUL.md`, parte em `tools.*` do gateway.

3. ~~**Sessões recentes.**~~ ✅ O gateway tem **38 sessões** com modelo, duração,
   status, tokens e custo. É a base do diagnóstico quando alguém disser "o
   agente não respondeu" — e hoje não aparece.

4. ~~**O coletor de histórico.**~~ ✅ Decisão do Erick: consumo ao vivo **primeiro**
   (feito), coletor **depois**. Enquanto ele não existir, "quanto gastamos em
   julho" não tem resposta — sessão podada leva o histórico junto. Quando
   entrar, ele enche `usage_events` e o `/consumo` volta a preferi-la sozinho,
   sem mexer na tela.

   ⚠️ O `docs/DEPLOY.md` diz que o serviço `worker` **ainda não está no deploy**.

~~**Cron jobs saiu da lista de consertar.**~~ ⚠️ **Isto envelheceu mal e virou o
oposto.** Escrito em 17/08 quando não havia agendamento nenhum. Em 19/08 nasceram
os briefings da manhã e em 21/08 a tela passou a agendar de verdade — hoje são
**nove** jobs no gateway (cinco ligados) e `POST /agents/{id}/crons` fala com o
`cron.add`. Ver *21/08* abaixo.

### 📋 Backlog do primeiro uso real (15/08) — **não é a frente atual**

O Nicholson (CEO, `colaborador`) usou os três agentes no sábado: Atlas 06:20,
Nina 09:10, Iris 18:43. Três sessões, três `done`, nenhuma falha. Analisado em
17/08. **Nada disto entra antes do que está na lista acima** — a decisão do
Erick é ajustar tudo antes de liberar para as demais pessoas.

**O que funcionou, e vale preservar ao mexer:**

- **A identidade resolveu sozinha.** O Atlas consultou o Diretório e abriu com
  "Nicholson, bom dia", sabendo o cargo. O desenho de chave de sessão +
  `USER.md` funcionou com alguém que não somos nós.
- **A Iris recusou premissa errada.** Ele pediu "painel com todas as 106
  empresas"; ela respondeu que no banco dela são **91** e perguntou de onde veio
  o 106 antes de montar qualquer coisa.
- **Roteamento fora de escopo correto:** "oportunidades é do GrowthHS, quem
  trata é o Atlas".
- **O Atlas desconfiou do próprio número** (186 por vendedor contra 555 no
  total) e foi investigar em vez de entregar. Não estava escrito em lugar
  nenhum.

**O que consertar, em ordem de dano:**

1. ~~**O Atlas precisa da skill do CRM.**~~ ✅ **feito em 17/08.** Skill
   `pipeline-crm` publicada, concedida só ao atlas, com ponteiro no AGENTS.md
   dele. A mesma pergunta que gerou o erro passou a responder **82 cards
   parados de 141 abertos na Aquisição**, dizendo o board e explicando por que
   não somou a Prospecção. ⚠️ Ela nasceu bloqueada nos três — lista fixa não
   recebe skill nova — e precisou de concessão explícita. Contexto original: Ele apresentou ao CEO **369 cards sem
   vendedor** como "risco de ninguém responsável". Conferido no banco: dos 696
   parados >3 dias, **593 estão na Prospecção**, e é lá que estão 484 dos 488
   sem vendedor — board de SDR, onde **não ter vendedor é o normal**. As regras
   já estão escritas em `~/projetos/extracao-consultoria/DESIGN.md`: `is_won = 0`
   é card **aberto** (não perdido), "Negócio Perdido" na Prospecção é descarte
   de lead, e o denominador do indicador de SDR é o outbound. É a mesma
   história da skill `faturamento` — e vai precisar do mesmo **ponteiro no
   `AGENTS.md`**, senão ele não abre.

2. ~~**Custo aparece US$ 0,00 para DeepSeek.**~~ ✅ **resolvido em 17/08.**
   `deepseek-chat` é alias de `deepseek-v4-flash` — confirmado no painel do
   DeepSeek, que atribuiu a ele os 86 requests e 2,31M de tokens. O `cost` por
   modelo está declarado com os preços **fora de pico** (input 0.22, output 0.66,
   cacheRead 0.007), e a unidade é **US$ por 1M de tokens** — medido, não
   suposto: a conta fechou no centavo em duas execuções. O gateway aplica o
   `cacheRead` separado, e é isso que explica a fatura real ser tão baixa (de
   ~22 mil tokens por mensagem, ~13 mil vêm do cache). ⚠️ Cron noturno cai em
   pico e apareceria pela metade. Detalhe antigo, mantido para contexto: O gateway não tem tabela de preço
   para provedor customizado; as sessões em `claude-sonnet-4-6` têm custo e as
   em `deepseek-chat` vêm zeradas. O painel de custo entregue em 14/08 mostra
   zero **justamente para o modelo que passou a rodar tudo**. O schema aceita
   `cost` (`input`/`output`/`cacheRead`/`cacheWrite`) por modelo dentro de
   `models.providers.<id>.models[]`. ⚠️ Confirmar o preço vigente do DeepSeek
   com o Erick — não inventar número.

3. **"pergunta a eles" — e a Iris não pôde.** O CEO pediu que ela acionasse o
   Atlas; ela explicou que não tem a ferramenta e ele respondeu *"serio mesmo
   iris?"*. A decisão de 14/08 (só a Nina inicia, via `deny` de `sessions_send`)
   colidiu com a expectativa de quem usa. Reabrir: o `agentToAgent.allow` é
   global e não tem lista de destino por agente, então "a Iris fala só com a
   Nina" **não** é configurável hoje — a saída seria soltar o `deny` dela e
   aceitar que alcance o Atlas também.

4. **`/new to start a fresh session` foi enviado como mensagem.** Ele digitou
   uma dica da interface e ela virou pergunta para a Iris. Defeito de tela.

5. **A Iris ofereceu "arquivo/planilha exportável (CSV/HTML)".** As ferramentas
   dela são três consultas e o alerta. Conferir se ela entrega arquivo ao
   usuário de fato; se não, é promessa que não se cumpre e sai do `IDENTITY.md`.

6. **A Nina foi a mais fraca.** Recebeu "bom dia" e respondeu "Bom dia! Em que
   posso ajudar?", sem identificar quem era — enquanto o Atlas identificou. É a
   primeira impressão da orquestradora com o CEO.

**Dado de custo que vale ter em mente:** cada sessão nova custa **~22 mil
tokens** antes da primeira palavra — são os sete arquivos entrando no contexto.
Com DeepSeek é barato; foi por isso que a troca importou.

### Conferir no navegador

⚠️ **Tudo de 14/08 foi verificado por API e perguntando aos agentes — nada foi
aberto na tela.** É uma lacuna real, e é o tipo de lacuna que o próprio dia
ensinou a não ignorar. Dez minutos resolvem:

| Onde | O que tem que aparecer |
|---|---|
| `/agents/nina` → painel | custo **≠ US$ 0,00** e tokens ≠ 0 · ferramentas, canais e skills preenchidos |
| `/agents` como colaborador | mapa abre · clique num agente abre o **resumo**, não o painel completo |
| `/agents` como colaborador | **sem** botão "Salvar layout" no grafo |
| `/settings` → Perfil, como colaborador | **sem** "Alterar Senha"; no lugar, a linha do FortiPAM |
| `/settings` → Usuários, como admin | botão **Senha** por pessoa, e ele funciona |
| Conectores → provedores LLM | DeepSeek aparece conectado, com V3 e R1 |
| Chat com a Nina | pergunta de faturamento → ela oferece perguntar à Iris |

Entre como **colaborador** para metade disso. Use a conta do Nicholson (a senha
está no arquivo de credenciais, e você a trocou em 14/08 — o arquivo está
desatualizado para ele) ou crie uma conta de teste em Usuários.

⚠️ **O deploy dos dois serviços é obrigatório antes de conferir.** Backend e
frontend mudaram em 14/08, e o EasyPanel só constrói quando alguém manda.

### A base de conhecimento chegou nos agentes (17/08/2026)

`hsos-documentos` está declarado em `mcp.servers` apontando para
`https://hsosapi.healthsafetytech.com/mcp/wiki`, com as quatro ferramentas
(`documento_listar`, `ler`, `criar`, `editar`) concedidas aos cinco agentes. Eles
leem todos os espaços e escrevem só em **"Documentos dos agentes"**.

⚠️ **Declarar não bastou, e isso já era esperado.** O ponteiro entra no
`TOOLS.md` de cada um, entre `<!-- base-de-conhecimento:inicio -->` e `:fim`, e é
ele que faz o agente lembrar da ferramenta na hora certa — a mesma lição que a
skill `faturamento` custou. Sem o bloco, o agente tem a ferramenta e responde do
zero.

Conferido pelos dois lados: o `atlas` listou os 3 documentos de produção, e a
`iris`, perguntada sobre fechamento mensal **sem menção a ferramenta nenhuma**,
abriu o documento sozinha, disse que estava só esboçado e devolveu a parte de
Pipeline para o `atlas`.

**Ao escrever nos sete arquivos por script, escreva em bloco marcado e faça
backup.** Uma geração automática já apagou conteúdo editorial do roster da
`nina` neste mesmo dia. Os backups vão para `.backups-agentes/`, ignorada.

### A frota, e o que a criação de agente aprendeu em 17/08

São **cinco agentes**. `nina` orquestra; os outros quatro são especialistas com
lista fixa de skills, sem `sessions_send` e sem `skill_workshop`.

| agente | domínio | conectores |
|---|---|---|
| `nina` | orquestradora | HS.OS, Diretório |
| `iris` | DataCoreHS — faturamento, notas, contas | DataCoreHS, Diretório |
| `atlas` | GrowthHS — pipeline comercial | HSGrowth, Diretório |
| `flow` | operações — fluxos, calibração, chamados TI | TaskHS, GestorHS, ChamadosHS, Diretório |
| `bruce` | TalentHS — cadastro de pessoas | TalentHS, Diretório |

⚠️ **`bruce` é o único com acesso a dado de remuneração**, e por isso é
`specific_users` com duas pessoas. Hoje `profiles.current_salary` tem **1 de 28**
preenchido; no dia em que o RH preencher o resto, isso vira a folha inteira ao
alcance de quem conversar com ele. A restrição é o que segura.

**A `help` (HelpHS) foi adiada**: o sistema tem 14 chamados e não está no ar. O
schema é bom para SLA, mas com N=14 qualquer percentual é ruído — e soaria
analítico, que é o defeito que este repositório passou o dia corrigindo. Também
**não existe campo de satisfação** ali; se for pedido, precisa ser criado antes.

**A criação de agente foi provada nesta sequência.** O `flow` nasceu com 3
defeitos e o `bruce`, criado depois dos consertos, passou na auditoria **de
primeira** — o primeiro que não precisou de conserto nenhum:

| | iris | atlas | flow | bruce |
|---|---|---|---|---|
| consertos manuais | 3 | 4 | 3 | **0** |

Os quatro consertos que fizeram a diferença estão no commit `f724866` e
`9ccd3ce`: espera do `retry after` do `config.patch`, concessão automática do
alerta, travas de especialista, e entrada no `agentToAgent.allow` + roster.

⚠️ **A troca para Sonnet 5 na escrita dos sete arquivos estreou e funcionou**:
16:07 trocou, 16:10 devolveu. É global enquanto dura — quem falar com a
orquestradora nesses minutos é atendido por ela.

⚠️ **`bruce` recusa listar as próprias ferramentas**, por guardrail — os outros
três respondem. É comportamento correto e mais rígido, e **tira um método de
verificação**: com ele, confira pelo efeito, não pela auto-listagem.

### A regra dos três erros do fim de semana

Os três achados do primeiro uso real eram do mesmo tipo — **número certo, régua
errada** — e nenhum foi bug de código. Em todos, o agente aplicou uma régua
plausível que ninguém tinha escrito:

| | o agente disse | era |
|---|---|---|
| faturamento | R$ 654.645,95 | R$ 441.712,80 — faltava CFOP e marcador |
| cards parados | 369 "sem dono", risco | 82 na Aquisição — faltava separar board |
| contas antigas | "não achei" | "esta base começa em 2026" |

Os três se resolveram igual: **régua escrita, número de conferência dentro dela,
e gatilho num dos sete arquivos**. A última parte é a que não é óbvia — sem o
gatilho a régua existe e não é aberta, que foi o que aconteceu com a
`faturamento` em 14/08.

⚠️ O terceiro virou regra nos **três** agentes em vez de skill: "não achei" não
é "não existe" vale para qualquer pergunta com corte de tempo. E o horizonte é
**por tabela**, não por banco — no DataCoreHS as notas vão a 2015 e o contas a
receber começa em 2026; no GrowthHS os cards vêm de 2024 e a tabela de clientes
começa em 2026. Decorar a data de uma tabela não protege da próxima.

### Pendências que 17/08 criou

- ⚠️ **Deploy pendente.** Backend e frontend mudaram bastante hoje e nada foi
  reconstruído no EasyPanel. Tudo foi verificado em `localhost`.
- ~~⚠️ **`GET /skills/{slug}/conteudo` dá 404 em produção.**~~ ✅ **Resolvido.**
  A pasta foi movida para `backend/skills/`, dentro do contexto de build, e o
  `Dockerfile` define `SKILLS_DIR=/app/skills`. Conferido em 03/09/2026: as sete
  skills estão lá e não existe mais `skills/` na raiz. Mover a pasta foi o
  conserto certo — levar o contexto para a raiz quebraria o deploy, porque o
  EasyPanel tem o caminho fixo em `code/backend/`.
- **Os dias 15 e 17/08 seguem zerados na série de custo.** O preço é carimbado
  quando a sessão roda, e recalcular retroativamente exigiria inventar a
  repartição entre cache e não-cache. De 17/08 em diante o valor é real.
- **Os três agentes estão com lista fixa de skills** desde a separação de
  `criar-agente` (só nina) e `faturamento` (só iris). O painel de guardrails
  mostra isso como o único ponto de atenção dos três. Skill nova do OpenClaw não
  chega neles até a lista ser refeita — religar pela tela refaz.

### Pendências curtas, que cabem em qualquer intervalo

- **`agentToAgent.allow` é manual** — e continua sendo, embora hoje esteja
  completo. Conferido em 03/09/2026 no `config.get`: `allow` traz os cinco
  (`atlas`, `bruce`, `flow`, `iris`, `nina`), então `flow` e `bruce` foram
  incluídos à mão quando nasceram. O buraco não fechou; só não está aberto agora.
  Agente novo criado pela tela **continua** não entrando na lista, e nasce sem
  falar com a Nina e sem ser alcançável por ela, em silêncio. É o mesmo tipo de
  buraco que o `_deny_de_mcp` fechou — a diferença é que aquele é recalculado a
  cada publicação e este depende de alguém lembrar.
- **A `nina` está com `channels` vazio** em `agent_profiles`, e `iris`/`atlas`
  com `{webchat}`. Ela conversa normalmente — é o registro que está incompleto.
  Mesma família do `model` vazio que apareceu no mesmo dia. Testar
  `POST /agents/sync` e ver se realinha.
- **Marcador na skill `faturamento`**: uso `LIKE '%texto%'` e a régua oficial do
  `tiny-integrador` usa **igualdade exata**. Deu no mesmo em janeiro e agosto,
  mas são critérios diferentes — o meu excluiria uma nota cujo marcador apenas
  *contenha* "cancelar". Trocar e revalidar contra os dois números de referência.
- **O fluxo de criação de agente nunca rodou inteiro com o código corrigido.**
  O `atlas` nasceu antes de quatro dos cinco consertos e foi remendado à mão. O
  próximo agente é o teste — e ele exercita, de quebra, o reparo automático de
  provedor LLM em `llm.py`, que também não foi exercitado.

### Segurança, ainda em aberto

Nada disso é novo de 14/08, e nada disso bloqueia o trabalho acima:

- ~~🔴 **A senha padrão do superusuário do Postgres**~~ — **rotacionada.** A
  senha antiga não autentica mais em `62.72.11.28:2222` (conferido em
  02/09/2026, **só nesse host/porta/banco** — os outros dois que compartilham a
  conta não foram testados). O valor estava escrito nesta linha, em texto
  aberto, num repositório público; removê-lo do texto **não revogou nada** — ele
  segue no histórico do git e nos três outros repos onde vazou em set/2026. O
  que resolveu foi a rotação, que o torna inútil.

  ⚠️ Esta linha dizia "ainda não rotacionada" até 03/09/2026, enquanto a tabela
  de *Decisões pendentes*, no mesmo arquivo, já a dava como feita. Duas seções
  do mesmo documento em desacordo: quem lesse esta primeiro iria rotacionar de
  novo.
- ✅ **Fechado em 24/11/2026 (PK-09), e esta seção estava velha.** Desde 13/10 o
  anexo de conversa vai para o bucket privado `anexos` (232 mensagens de canal
  com anexo, nenhuma em `agent-files`), e `audio-messages` também é privado. O
  inventário do R2 de 24/11: `agent-files` tem **só os 20 avatares** (que são
  públicos de propósito) e `wiki-uploads` está **vazio** — não havia anexo
  antigo público a apagar (a decisão do Erick era apagar os de +30 dias). Uma
  conversa ainda cita um anexo antigo que já não existe no R2: link quebrado
  de antes, não piora. O upload morto para `agent-files` saiu, e o nome dos
  arquivos da wiki passou a ser uuid (`caminhoNaWiki`). O que segue público por
  caminho, com nome não adivinhável: avatar e arquivo da wiki.

  O texto abaixo é o histórico da decisão.

- 🟠 *(histórico)* **Anexo de conversa privada é servido sem token, e a URL é permanente.**
  Levantado em 03/09/2026 na pilha local, com três contas: num canal
  **privado**, a API recusa corretamente quem não é membro (devolve lista
  vazia) e o arquivo é entregue a uma requisição anônima.

  Não é regressão: `agent-files` é público desde sempre, por dois motivos que
  continuam válidos — avatar aparece em `<img src>` (sem `Authorization`) e o
  **agente busca o arquivo do lado do gateway**, sem o nosso token.

  O que já foi feito (`25714e1`): o nome do arquivo virou uuid. O caminho era
  `<epoch em ms>_<nome original>`, e o epoch fica a ~65 ms do `created_at` da
  mensagem — quem conhecesse o canal e o nome reconstruía a URL. Isso fechou.

  ⚠️ **O que continua aberto é maior, e é decisão sua:** URL pública é
  permanente e repassável. Quem sai da empresa fica com o link dos anexos que
  viu; quem recebe o link nunca precisou ter acesso. O conserto é **URL
  assinada com prazo**, que atende `<img src>` e o agente ao mesmo tempo — e
  muda o contrato dos três buckets públicos de uma vez (`agent-files`,
  `audio-messages`, `wiki-uploads`), então não fiz por conta própria.

- **`integrations.credentials` em texto puro** — nove senhas de banco.
- **`sandbox` por agente**: um agente ainda alcança o SQLite do outro via `exec`.
  A tentativa com `tools.fs.workspaceOnly` foi revertida por não fechar isso e
  quebrar o trabalho da `nina`.
- ~~**O sanitizador da exportação** não remove `usuario:senha@` de URL.~~
  ✅ **Fechado em 03/09/2026**, com teste (`tests/test_sanitizacao_export.py`).
  A regra roda **antes** da de IP, e o motivo está no comentário: a de IP
  trocava o host e deixava a senha encostada no placeholder —
  `postgresql://usuario:senha@{{IP_ADDRESS}}/banco`, que tem cara de arquivo
  limpo. Some o sinal e fica o segredo, que é o pior resultado possível.

  ⚠️ **Lacuna que fica, e é decisão sua.** O bloco `agent` do `.hsos`
  (`role`, `department`, `description`) sai **sem passar pelo sanitizador** —
  só os arquivos e as skills passam. Conferido no histórico: a edge original
  fazia igual, então a portagem é fiel e isto é herdado, não regressão. Mexer
  tem risco real: a terceira passada é agressiva (qualquer palavra de 4+ letras
  dos campos de gente vira `{{COMPANY_REF}}`) e o `name` do agente **precisa**
  sobreviver, senão a importação quebra. Hoje os cinco agentes têm descrição
  inócua ("Gerente do comercial."), então não é vazamento ativo.

---

## Placar — medido, não mantido à mão

O contador deste arquivo já mentiu **duas** vezes. Na primeira, eu vinha
incrementando a cada port sem conferir e ele chegou a dizer "72 de 73
resolvidas" com 13 functions ainda na pasta. Na segunda — 14/08/2026 — dizia
**240 rotas** enquanto o comando ao lado devolvia **186**.

**Todo número aqui vem de um comando**, e o comando está ao lado. Rode-os ao
retomar; a tabela envelhece sozinha e ninguém percebe.

| | Hoje | Total | Como medir |
|---|---|---|---|
| Edge functions **por portar** | — | **0** | `ls backend/supabase/functions \| grep -vE "_shared\|_pausado\|_portado" \| wc -l` |
| Portadas | 65 | 73 | as outras 8 estão em `_pausado/` — ver [`EM-CONSTRUCAO.md`](EM-CONSTRUCAO.md) |
| Arquivos do front com Supabase | **1** | 278 | `grep -rl "integrations/supabase/client" frontend/src \| grep -v _legado \| wc -l` |
| Rotas na API própria | **186** | — | `curl -s localhost:8002/openapi.json \| jq '.paths \| length'` |
| Chamadas `.from("…")` vivas | **0** | — | `grep -rln '\.from(\s*"' frontend/src \| grep -v _legado \| wc -l` |

**Duas linhas têm que andar juntas.** "Tem substituto no backend" e "a tela usa o
substituto" são coisas diferentes, e confundi-las já deixou telas quebradas em
produção — ver *Armadilhas*, abaixo.

---

## Estado por subsistema

Sair do Supabase é substituir cinco coisas. Elas estão em estados muito
diferentes, e o resumo antigo ("Realtime ✅ portado") escondia isso:

| Subsistema | Substituto | Front religado | O que falta |
|---|---|---|---|
| **Auth** | ✅ JWT próprio (PyJWT + bcrypt) | ✅ **completo** | o *reset por e-mail* não existe — sem envio de e-mail, quem esquece a senha pede uma temporária ao admin |
| **Storage** | ✅ `UPLOADS_DIR` em disco | ✅ **completo** | nada |
| **Realtime** | ✅ WebSocket + LISTEN/NOTIFY (`app/escuta_banco.py`) | ✅ **completo** | nada — `postgres_changes` zerado, e o "está digitando" também passou para o `/ws` |
| **Edge Functions** | ✅ 73 de 73 | ✅ sem pendências | nada — 65 portadas, 8 arquivadas por decisão |
| **Banco** (RLS direto do browser) | ✅ 240 rotas | ✅ **completo** | nada — 0 chamadas vivas (9 em `_legado/`, fora da compilação) |

O **banco é o único subsistema que ainda pesa.** Os outros quatro estão prontos
ou perto disso.

### Nenhuma chamada viva

As duas que restavam saíram: `SkillsPage` passou a falar com o router
`skills.py`, e o `ResetPasswordPage` deixou de consultar `profiles`.

Sobram **9 chamadas em `_legado/`**, distribuídas em cinco arquivos do wizard de
setup antigo. Nada ali é compilado nem roteado — o `grep` as encontra e é só
isso. Conferir com nome de arquivo, não com `-h`:

```bash
grep -rln '\.from(\s*"' frontend/src | grep -v _legado | wc -l   # 0
```

⚠️ O comando do placar acima usava `grep -rho`, que descarta o nome do arquivo e
faz o `grep -v _legado` seguinte não filtrar nada — ele reportava 9 chamadas
"vivas" que não existem. Corrigido; use o `-l` acima quando for medir.

---

## O que já funciona, verificado no navegador

- **Banco próprio** no Postgres da VPS — 69 tabelas, 191 policies de RLS ativas
  de verdade (o backend conecta como `hsos_app`, não como superusuário)
- **Autenticação própria** — JWT + bcrypt, com troca de senha exigindo a atual
- **Agentes** — criar, editar todas as abas, sincronizar, verificar modelo,
  liderança, acesso, excluir, exportar, arquivos do workspace
- **Chat com agente** — envio e resposta por long-poll do `agent.wait`
- **Canais** — criar, editar, mensagens, membros, anexos, resposta de agente
- **Automações** — CRUD, gatilho, disparo, importar crons, sincronizar status
- **Tarefas** (Loop Architecture) — checkpoint, pausar, retomar, concluir
- **Arquivos** — storage próprio em disco, cinco buckets, gerar PDF e DOCX
- **Arenas** — persistência completa (a voz ainda não)
- **Integrações** — a ponte `window.dnos.invoke()` dos live artifacts
- **Deploy** — `hsos.healthsafetytech.com` e `hsosapi.healthsafetytech.com`

---

## A coisa que trava o resto

Não é técnica. É decisão sua. **Eram duas até 10/08/2026** — a outra saiu.

### ✅ Lovable AI Gateway — resolvido em 10/08/2026

`transcribe-audio`, `chat-image-vision` e `parse-company-context` foram portadas
para OpenAI em `app/routers/ia.py` e estão ligadas em tela viva (conferido em
01/09). Não é mais decisão pendente.

### 🟠 ElevenLabs

`list-elevenlabs-voices`, `elevenlabs-tts`, `arena-convai-create/update/signed-url`
e `arena-generate` — a voz da Arena. Mesma natureza: chave própria ou o recurso
sai do produto.

**Estratégia acordada:** portar tudo menos a chamada ao provedor, deixando-a
parametrizada. Assim a decisão vira configuração, não código.

---

## ✅ Conversas anteriores com o agente — feito em 14/10/2026

Pedido da Lidisay. Botão "Conversas anteriores" na conversa com agente: lista
das conversas encerradas por "Nova conversa", leitura, Copiar e Citar na
conversa atual; a busca global abre direto na conversa antiga. Sem migração —
só deploy. Spec e plano em `docs/superpowers/{specs,plans}/2026-10-14-conversas-anteriores*`.

⚠️ **A planilha de eventos do Flash ela já mandou ao `bruce` em 13/10 às 12:24**
(atestados e declarações, 22 eventos de setembro). Conferir se é o "terceiro
CSV" da seção abaixo antes de esperar por ela.

## ✅ Visto por mensagem, igual ao WhatsApp — feito em 14/10/2026

✓ enviada · ✓✓ cinza entregue · ✓✓ azul lida, em cada mensagem minha, em DM,
grupo, thread e conversa com agente; "Dados da mensagem" no menu da seta (DM e
grupo). Spec e plano em `docs/superpowers/{specs,plans}/2026-10-14-vistos-*`.

- **Migração `020` já aplicada em produção** e conferida
  (`~/aplicar-hsos-020.py`). Falta só o **deploy** do backend e do front.
- **Até o deploy, o trigger já cria recibo** para cada mensagem nova — inofensivo,
  ninguém lê ainda.
- `dm_reads` ficou sem leitor nem escritor; as rotas `/dm-reads` saíram.
- Fora do escopo (pedir se quiser): desligar o visto por privacidade.

## 👉 Próxima sessão — o terceiro CSV do Flash (Eventos)

Em 13/10 às 15:24 a coordenadora de RH mandou ao `bruce` um export que não
conhecíamos: `Eventos_Empresa_5747_*.csv` — atestados, declarações de horas,
abonos do gestor, férias e day-off, com status (aprovado/cancelado). É
provavelmente a peça que explica os ajustes à mão no "Dados e-mail": o caso do
Lucas (contou 3 "após jornada" onde a régua conta 8) tem atestado em 03/09 e
abono de 4h30 em 01/09; o Hyago estava de férias de 08 a 23/09.

A fazer: confirmar com ela a regra ("dia/horário coberto por evento aprovado não
conta"), incluir o CSV de eventos no `relatorio_ponto` como terceiro arquivo
(opcional) e medir de novo contra setembro — hoje 130/150 no "Dados e-mail".
O anexo está em `public.anexos` (dono `adm01@`), 7.575 bytes.

## Estado em 13/10/2026 (fim do dia) — esperando deploy

Na `main`, sem deploy ainda (o Erick sobe front e back no fim do dia):
- **Resumo em áudio** dos agentes (spec `superpowers/specs/2026-10-13-resumo-em-audio-design.md`).
  Migração `019` **já aplicada**. Conferir ao vivo depois do deploy: pergunta curta e
  longa à `nina`, menção num canal.
- **Áudio de canal privado**: `audio-messages` fechado. ⚠️ **Logo depois do deploy**,
  rodar `cd backend && PYTHONPATH=. .venv/bin/python scripts/migrar-audio-anexos.py --aplicar`
  — os 4 áudios antigos ficam mudos até isso. Depois, com ok do Erick, apagar os originais.
- Voz → agente (transcrição), thread de mensagem apagada, áudio em 0:00.

## Próximo passo, em ordem de valor

### 0. Régua do ponto (Lidisay/RH) — PRÓXIMA SESSÃO COMEÇA AQUI

⚠️ O nome é **Lidisay** (Sena Vieira, `adm01@healthsafetytech.com`, coordenadora
de RH) — "Lindsay" era grafia errada e fazia a busca no banco não achar ninguém.

**Estado em 13/10/2026 (fim da sessão):** anexos e storage no R2 estão **em
produção e testados de ponta a ponta** — bucket `hsos-arquivos`, migração `017`
aplicada, disco antigo migrado e volume removido, `hsos-anexos-<agente>`
publicado no gateway com o escopo fechado (cada agente vê só a sua entrada,
conferido perguntando ao `bruce` e à `nina`). O `bruce` leu uma planilha de teste
certo e devolveu xlsx como anexo, ao vivo. `ler_anexo`/`enviar_arquivo` só valem
durante o turno em curso da pessoa (`agent_runs`, janela de 30 min).

O `bruce` já sabe (está no `AGENTS.md` dele) que **ponto vive no Flash, sistema
externo, e é dele com a RH** — e os cinco `SOUL.md` têm "Não afirmo o que não sei
— nem número, nem fato". Antes disso ele deduziu que ponto era do Flow.

✅ **Login com Microsoft em produção desde 13/10/2026** (migração `018`, desenho
do DataCoreHS — ver `DEPLOY.md`). Quem já tem conta aqui com o mesmo e-mail entra
sem senha; conta convidada do tenant não entra.

**O que falta, em ordem:**
1. ✅ **Lidisay liberada** (13/10): `colaborador`, `pode_ver_agente` verdadeiro
   só para o `bruce`. Ela entra pelo botão "Entrar com Microsoft".
1b. ✅ **Planilhas recebidas e régua levantada (13/10)** — anexos de setembro no R2:
   dois CSV do Flash (`MarcacoesOriginaisJustificadas_*`, `BancoHoras_*`) e a
   ajustada `09.HROS_SETEMBRO.xlsx` (8 abas). O que se sabe:
   - A aba "Lista de Marcações" é o CSV de marcações **colado sem alteração**
     (476 linhas, conferido célula a célula); "Saldos-Banco de Horas" é o outro CSV.
   - Por dia: entrada = 1ª batida (antecipada `<7:29`, atraso `>=7:46`); intervalo =
     3ª − 2ª (`<1h` / `>1h`); saída = **4ª** batida (antecipada `<16:59`, após
     jornada `>17:01`). Por pessoa: 10+ ocorrências num indicador = recorrente;
     3+ recorrentes CRÍTICO, 2 ATENÇÃO, 1 ACOMPANHAMENTO, 0 REGULAR. Recalculado
     do bruto, **149/150** células do "Controle Principal" batem (a outra foi
     digitada por cima da fórmula).
   - Ajuste de ponto conta, **menos** os de trabalho (Externo, Viagem, Home Office,
     atendimento a cliente): 88 de 97.
   - A aba "Dados e-mail" (resumo para o Nicholson) segue outra régua, a escrita
     no topo da planilha (`até 7h19`, `atraso 7h50`, `antecipada até 16h49`,
     `extra 17h20`) — e mesmo com ela só 121/150 batem: há correção na mão.
   - Defeitos da planilha dela: dia com 6 batidas usa a 4ª como saída; o total de
     "Intervalo <1h" no Resumo soma uma faixa deslocada (F6:F39).
   - **Perguntas mandadas à Lidisay por WhatsApp em 13/10, aguardando:** qual das
     duas réguas de horário vale; o que ela tira na mão no "Dados e-mail"; se a
     regra dos ajustes é "trabalho não conta"; a célula digitada; usar a última
     batida como saída.
   Os arquivos ficaram só no scratchpad da sessão — rebaixar do R2 pelos ids em
   `public.anexos` (enviados por `adm01@`).
1c. ✅ **Ferramenta `relatorio_ponto` pronta (13/10)** — régua em
   `backend/app/relatorios/ponto.py`, no `hsos-anexos`, só para o `bruce`
   ([spec](superpowers/specs/2026-10-13-relatorio-ponto-design.md)). Conferida
   contra setembro: status 5 críticos / 13 atenção / 3 acompanhamento, igual ao
   dela. ✅ Em produção (`3e95aab`), skill `ponto-flash` publicada e ponteiro no
   `AGENTS.md` do `bruce` (9.129 chars) — conferido perguntando a ele. ⚠️ Saldo do banco de
   horas sai do Flash — a planilha dela tinha um período editado à mão.
2. Ela manda pelo chat com o `bruce` a **planilha bruta do Flash** e a **ajustada**
   do mesmo mês.
3. Levantar a régua comparando as duas (o que ela corta, recalcula, agrupa) e
   **conferir com ela** — a régua é dela, não nossa (memória
   `regras-de-negocio-ficam-em-projetos`).
4. Virar **ferramenta determinística** (padrão `app/relatorios/compradores.py`,
   recebe o id do anexo) + skill `ponto-flash` + ponteiro curto no `AGENTS.md`
   do `bruce` (hoje 8.937 de 20.000 caracteres — **medir antes**).
5. Duas saídas: os dados para ela e o relatório para o Nicholson.

⚠️ O xlsx que o `enviar_arquivo` monta grava **toda célula como texto** —
`SOMA` no Excel não funciona sem converter. A ferramenta da régua deve gerar o
xlsx dela com números de verdade, não passar pelo `enviar_arquivo`.

⚠️ Pendências menores catalogadas e não bloqueantes: bolha extra "O agente
terminou sem produzir texto" na `nina` logo depois de uma resposta normal;
`agent_runs.agent_id` gravado sem normalizar no `/send`; extração de uma página
de PDF enorme não tem teto dentro da página.

### 1. O banco — é o que sobrou

**124 chamadas `.from("…")` vivas.** Eram ~222 no início de 07/08, então já caiu
quase pela metade — mas é o único subsistema que ainda pesa, e portá-lo é o que
falta para o front deixar de ser um cliente Supabase com endpoints por cima.

Portar por **tabela**, não por tela. Foi o que funcionou: uma tabela some do
front de uma vez, e o endpoint nasce coerente em vez de recortado pela
necessidade de uma tela só.

**Comece pelos conectores.** O CRUD já está pronto e testado no backend
(`GET/POST/PATCH/DELETE /integracoes/conectores` e
`GET /integracoes/modelos-de-conector`) e o front **não** foi religado — 9
chamadas em 5 arquivos, sendo `ConnectorsTab` a maior. É trabalho mecânico com o
servidor já verificado.

Depois, por tamanho: `channel_members` (9) e `channel_messages` (9), que
compartilham o `channels.py` e boa parte dos endpoints já existe;
`agent_profiles` (10, metade já saiu); `agent_results` (6).

### 2. As 4 edge functions de trabalho real

| Function | Linhas | Observação |
|---|---|---|
| `turn-reconciler` | 864 | precisa do serviço `worker` — não há `pg_cron` na VPS |
| `skill-manage` | 647 | tela de Skills, viva |
| `collect-agent-stats` | 552 | webhook do coletor da VPS; **duas formas de payload**, e o payload real não está documentado — conferir antes |

### 3. Resíduos de autenticação

11 chamadas a `supabase.auth.` espalhadas, quase todas `getSession()`/`getUser()`
que já não fazem falta — o token vem do `lib/api`. A exceção é a
`ResetPasswordPage`, que depende do fluxo de recuperação por e-mail; esse não
existe mais e o destino dela está em *Decisões pendentes*.

---

## ⚠️ Armadilhas que já custaram tempo

### Do projeto

- **`npx tsc --noEmit` não checa nada.** O `tsconfig.json` da raiz tem
  `"files": []`. O comando correto é `npx tsc --noEmit -p tsconfig.app.json`,
  rodado de dentro de `frontend/`.
- **Arquivo em `pages/` não quer dizer tela em uso.** Só **onze** páginas estão
  roteadas. Em 07/08 religuei a `ProfilePage`, que está morta, e deixei a
  `SettingsPage` — a viva, que serve `/settings` **e** `/profile` — quebrada.
  A conferência que funciona:
  ```bash
  grep -oP '<Route[^>]*element=\{<\K[A-Za-z]+' frontend/src/App.tsx | sort -u
  ```
- **Portar o backend não religa a tela.** Já aconteceu doze vezes: a edge sai da
  pasta, o endpoint entra, e a tela continua chamando `supabase.functions.invoke`
  de algo que não existe mais.

  ⚠️ **E a régua ingênua não pega tudo.** Um `grep 'invoke("nome")'` perde as
  chamadas quebradas em várias linhas — foi assim que
  `notify-orchestrator-onboarding` passou por dois audits antes de aparecer em
  07/08. A conferência que funciona:

  ```bash
  # forma 1 e 2: supabase.functions.invoke, inclusive quebrado em várias linhas
  grep -rzoP 'functions\.invoke\(\s*\n?\s*"[a-z0-9-]+"' frontend/src \
    | tr '\0' '\n' | grep -oP '"\K[a-z0-9-]+' | sort -u

  # forma 3: fetch cru para a URL da edge — não usa invoke nenhum
  grep -rn 'functions/v1/' frontend/src --include=*.ts --include=*.tsx | grep -v _legado
  ```

  Depois cruze cada nome com `ls backend/supabase/functions/`.

  ⚠️ **A terceira forma passou por dois audits.** Em 10/08 quatro chamadas
  ainda apontavam para edges apagadas por `fetch` direto, e o sintoma que
  chegou foi "No suitable key or wrong key type" — o Supabase recusando a
  chave, numa mensagem que não diz nada sobre a causa.
- **`$N::jsonb` com uma string do Python guarda um jsonb *string*, não objeto.**
  O asyncpg deduz o tipo do cast. Use `$N::text::jsonb`. Vale igual para
  `$N::timestamptz` → `$N::text::timestamptz`.
- **Ordem de rotas no FastAPI.** Prefixo fixo tem que ser declarado **antes** do
  parametrizado, senão o genérico engole. Já mordeu seis vezes: `/documentos/gerar`
  virava bucket, `/minhas/respostas` virava agente, `/produtividade` virava id.
- **`channels` não tem `updated_at`.** Um `SET updated_at = now()` ali dá 500.
- A coluna da senha é **`password_hash`**, não `encrypted_password` (esse era o
  nome no Supabase).

### Do gateway

- Ele **conecta com sucesso** e nega tudo com `missing scope` quando a identidade
  do cliente está errada — ou quando o scope não foi **pedido** no handshake
  (`SCOPES` em `client.py`).
- O **handshake dá timeout de vez em quando** com o túnel de pé e `/health` em
  200. Repita antes de concluir que caiu.
- O `model` é **assimétrico**: `agents.list` devolve `{"primary": "…"}`,
  `agents.update` exige string nua.
- As rotas REST de monitoramento (`monitoring/gateway/status`, `processes`,
  `events`, `cleanup-chrome`, `gateway/restart`) **respondem 404** nesta versão.
  Conferido ao vivo em 07/08.

### Do banco e do deploy

- **Superusuário bypassa RLS** — as policies ficam no catálogo sem proteger nada.
- No **PG 16+** a herança de role é gravada por associação: `ALTER ROLE NOINHERIT`
  posterior não altera GRANTs já feitos.
- `VITE_*` é embutido em **build**, não em runtime — no EasyPanel tem que ser
  *build arg*.
- `pg_cron` **não existe** na VPS; jobs agendados vão para um serviço `worker`.
- O Postgres da VPS **não suporta TLS**.
- **`integrations.integration_type` só aceita** `api_key`, `multi_key`, `mcp` —
  nunca `meta`. A Meta é reconhecida pelo nome ou pelo `key_name`.

---

## ⚠️ Erro de operação — não repita

Em 06/08/2026, uma sondagem mandou `agents.update` com um modelo inválido de
propósito, **esperando que o gateway recusasse**. Ele aceitou e gravou: a `nina`,
que é o `defaultId`, ficou com `model: "isto-nao-e-um-modelo"` em produção até
ser restaurada à mão. Na mesma sessão, outra sondagem sem `agentId` mandou uma
mensagem de verdade para ela.

**Regra:** leitura no gateway (`*.list`, `*.get`, `*.status`) é livre. Escrita,
combinar antes. Para descobrir formato de parâmetro, use um **`agentId`
inexistente** — a chamada falha na busca do agente, antes de gravar. E confira
que **toda** chamada do lote leva o alvo inexistente: basta uma sem ele.

---

## Ainda por verificar junto com o Erick

Escrito e testado só nas guardas, porque o caminho feliz tem efeito real:

- **`PUT /agents/{id}/acesso`** — manda mensagem ao agente líder
- **Resposta de agente em canal** — dispara o agente de verdade
- **`DELETE /agents/{id}`** — apaga no gateway e em três tabelas
- **Disparo de automação** — executa no gateway

---

## Antes de escrever qualquer linha

1. **Suba o túnel SSH.** Sem ele, tudo que toca o gateway falha com
   `Connection refused` e o sintoma parece bug de código.
2. **Confira `CLAUDE.md`** — as armadilhas do gateway e do banco estão lá, e
   cada uma custou horas.
3. **Leia a edge function correspondente antes de portar.** As que restam em
   `backend/supabase/functions/` são a especificação: descrevem um sistema que
   funcionava. Foi assim que descobrimos que o protocolo do gateway tinha mudado.

---

## Pendências de infraestrutura que a portagem criou

- ~~**`UPLOADS_DIR` volume persistente**~~ — confirmado montado no EasyPanel
  pelo Erick em 12/08/2026.
- ~~**Backup do banco**~~ — instalado em 12/08/2026, diário às 03:20 com 14
  dias de retenção e restauração verificada. Ver [`DEPLOY.md`](DEPLOY.md).
  **Falta**: cópia para fora da máquina.
- **O WebSocket exige `wss://`** em produção: o token vai na query (a API do
  navegador não permite cabeçalho), então em `ws://` viajaria em claro.
- **Desligar a ponte `dnos-files-bridge` na VPS** — pendência aberta em
  11/08/2026, **de propósito com data para depois**.

  Ela copiava os arquivos dos agentes para a tabela `agent_files` a cada 60s.
  Existia porque o gateway não deixava lê-los direto; hoje deixa, e painel,
  exportação e importação já falam com o gateway. A tabela está com **zero
  linhas** — nesta instalação a ponte nunca escreveu nada.

  ⚠️ **Não desligue antes de importar um agente pela tela, de ponta a ponta.**
  O caminho novo foi testado (agente `testo`, sete arquivos, criado e apagado
  em 11/08), mas a importação completa pela interface ainda não rodou. A ponte
  parada não faz mal; religá-la depois de desligada exige entrar na VPS.

  Quando for: `systemctl disable --now dnos-files-bridge` no 62.72.11.28.

- **O tempo real vive na memória de um processo.** Com mais de um worker do
  uvicorn, quem está no worker A não recebe o que foi publicado no B. Hoje roda
  em processo único e está correto — **mas isso vira problema ao escalar.**

---

## Decisões pendentes

| Decisão | Por quê importa |
|---|---|
| ~~**Trocar a senha do `super_admin`**~~ | ✅ Feito em 01/09/2026. ⚠️ Trocar não apaga o histórico do git: a antiga segue nos commits anteriores deste repositório público — o que a rotação faz é torná-la inútil. |
| ~~Flags `dnos_flag_*` viram padrão?~~ | ✅ **Resolvida, e a pergunta estava errada.** Nunca foram 4: eram 3 no código, 2 delas já não faziam nada (morreram quando o `agent-chat.ts` substituiu o miolo de rede do `chat-sender`), e sobrou `hsos_flag_real_stop` — **ligada por padrão desde 31/08/2026**, não desligada. Conferido no código em 03/09: `cancelamentoRealLigado()` em `lib/chaves-locais.ts` é `lerChave(...) !== "off"`. |
| Manter as 191 policies de RLS? | Funcionam, mas duplicam a autorização do FastAPI. Se aposentar, vira a `003`. |
| **Reescrever a documentação oficial** | Ela avisa que a parte técnica está defasada (11/08), mas continua descrevendo edge functions que não existem. São 2.791 linhas misturando material que vale com material errado. Adiado de propósito: com uso real dá para saber quais seções as pessoas consultam e corrigir essas primeiro. |
| Fluxo de "esqueci minha senha" | Sumiu com o Supabase Auth. A `ResetPasswordPage` ainda existe e não funciona. |
| Variante do wordmark para tema escuro | O "OS" cinza tem contraste baixo no escuro. |

### Resolvidas

- ~~Credencial da Anthropic expirada~~ — **alarme falso.** O `models.authStatus`
  diz `expired` no perfil `anthropic:claude-cli`, mas a `nina` responde. Existe
  credencial que o `authStatus` não enxerga; `POST /agents/test-model` avisa,
  não condena.
- ~~Convite por e-mail~~ — **removido do produto** por decisão sua: a conta do
  colaborador é criada direto no sistema.

---

## Onde está o resto

- `CLAUDE.md` — arquitetura, convenções, o estado híbrido
- `docs/ROADMAP.md` — os lotes, princípios e o histórico
- `docs/DEPLOY.md` — EasyPanel, variáveis, o túnel, diagnóstico
- `docs/AUDITORIA-ESTABILIDADE-2026-07-16.md` — os 49 achados herdados (A1–A19,
  B1–B10); leitura obrigatória antes de mexer no caminho do chat
- `frontend/src/_legado/README.md` — o que sobrou do wizard
