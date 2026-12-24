# HS.Estúdio — plano de implementação

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development (recomendada) ou superpowers:executing-plans, tarefa por tarefa. Cada passo tem `- [ ]` para marcar.

**Goal:** criar e editar vídeo dentro do HS.OS, pelo chat com a Cora e por um editor, com tudo o que o dn.estudio faz.

**Architecture:** a tela e as regras de acesso ficam no HS.OS; o processamento, num serviço Node numa VPS só de vídeo. A Cora e o Claude conectado nunca falam direto com essa VPS: passam pela API, que confere quem pede. O motor usa o mesmo `frontend/src/lib/video` da tela, empacotado por script.

**Tech Stack:** FastAPI, asyncpg, Postgres; React 18, Vite 5, esbuild 0.21, three 0.170; Node 20+, playwright-core, ffmpeg, Python (faster-whisper, opencv, onnxruntime, sherpa-onnx); Caddy; Cloudflare R2; OpenClaw 2026.10.34.

**Spec:** `docs/superpowers/specs/2026-12-23-hs-estudio-design.md`

**Origem do código:** `~/projetos/dnos-estudio-1.1.1` (recorte) e `~/projetos/dnos-pacote-1.1.1/pacote-dnos/` (completo: `catalogo.json` + `historico.pack`). Abaixo, `$ORIGEM` é o recorte.

## Global Constraints
- pt-BR em código, comentário, tela e commit. Commit e push direto na `main`; push não publica.
- Repositório público: nenhum segredo, dado de cliente, vídeo de teste ou endereço IP.
- `setup.sh` e `instalar.sh` da dn.ia nunca são executados. Motor de vídeo nunca na VPS de apps nem na do gateway.
- Com autorização do Erick, a cada vez: compra, deploy, migração em produção, mudança em VPS, escrita no gateway. Prévia aprovada antes de publicar tela.
- Sem Supabase no que for portado: login, banco e arquivos são os do HS.OS.
- Portar fiel; cada diferença do original entra em `estudio-video/ORIGEM.md`.
- VPS começa em KVM 2 (2 núcleos, 8 GB, 100 GB). Nada no código supõe o tamanho: é opção do instalador.
- Pacote inicial do front não cresce mais que 20 KB compactado.
- Cor sai de token do design system, menos dentro do vídeo. Changelog no topo de `frontend/src/data/changelog.ts` a cada entrega visível.
- `#2793` (nota no Tiny) segue desligado: um deploy do estúdio leva esse código junto, sem ligar nada.

## Review Focus
1. Celular grava com rotação ou taxa de quadros variável → vídeo sai em pé e com som no tempo certo (Tarefa 0.3).
2. Vídeo sem fala, ou sem trilha de som → análise termina e a Cora diz o que há; não falha nem inventa legenda (Tarefa 0.3).
3. Internet cai no meio de um envio de 3 GB → continua de onde parou; não recomeça (Tarefa 2.4).
4. Duas pessoas falam com a Cora ao mesmo tempo → cada uma só alcança os próprios projetos (Tarefa 1.3).
5. Clique duplo em "Gerar final" ou "Aprovar créditos" → um só trabalho, uma só cobrança (Tarefas 1.5 e 5.2).

## Como este plano se divide
As entregas **0 e 1** estão prontas para executar. As **2 a 6** têm arquivos, contratos, regras e critério de pronto decididos; no começo de cada uma, os passos de teste são escritos com o que a anterior ensinou, sem mudar o que está decidido aqui. O que mudar volta ao Erick.

| Entrega | Pronto quando | Prazo |
|---|---|---|
| 0 | Motor na KVM 2, com os números medidos | 29/12/2026 |
| 1 | Erick e Nicholson editam um vídeo pelo chat | 05/01/2027 |
| 2 | Tela, pastas, envio grande e cópia de segurança | 08/01/2027 |
| 3 | Editor; Marketing começa; segunda medição da KVM 2 | 14/01/2027 |
| 4 | Vídeo com a cara da H&S e catálogo | 20/01/2027 |
| 5 | Higgsfield | 25/01/2027 |
| 6 | Restante da paridade, manual e decisão sobre a KVM 4 | 01/02/2027 |

---

# Entrega 0 — motor funcionando e medido

### Tarefa 0.1: trazer o código
**Files:**
- Create: `scripts/extrair-estudio-dnos.py`, `estudio-video/` (cópia de `$ORIGEM/vps/estudio-video`, sem `instalar.sh`), `estudio-video/ORIGEM.md`
- Create: `frontend/src/lib/video/`, `frontend/src/lib/estudio-{abas,autor,cartao,no-chat,projetos,renovar,resumo}.ts`
- Modify: `frontend/package.json` (e lock), `frontend/eslint.config.js`
- Test: `frontend/src/test/estudio-importacoes.test.ts` e os testes de `src/lib/video` que vieram com o pacote

**Produces:** `extrair-estudio-dnos.py --pacote <pasta> --destino <pasta> [--so-listar] caminho...`, que lê a versão mais nova de cada arquivo pelo `catalogo.json` (`arquivos[caminho]` = lista de `[blob, de, até]`) e pelo `historico.pack`. Só lê; nunca executa nada do pacote.

- [x] Teste `toda importação relativa ou "@/" de src/lib/video resolve para um arquivo que existe`; ver falhar
- [x] Copiar o recorte e, com o script, os arquivos ausentes que `src/lib/video` importa
- [x] Dependências nas versões do original: `three ^0.170.0`, `culori ^4.0.2`, `opentype.js ^2.0.0`; `esbuild 0.21.5` em dev
- [x] `src/lib/video/cenas-prontas/catalogo` fora do ESLint (código de terceiro, MIT); o resto entra no teto sem aumentá-lo
- [x] `ORIGEM.md`: versão do pacote, tabela "de → para", licenças (Remocn MIT, fontes OFL, Kenney e músicas CC0), a ausência de licença da dn.ia e a lista de diferenças
- [x] `npm run test`, `npm run build`, `npm run lint:teto` → passam; o pacote inicial do build não muda, porque ninguém importa ainda
- [x] Commit `feat(estudio): código do estúdio de vídeo trazido do dn.os 1.1.1 (#2801)`

### Tarefa 0.2: refazer o empacotador do motor
**Files:**
- Create: `estudio-video/scripts/empacotar-motor.mjs`, `estudio-video/scripts/comparar-motores.mjs`
- Modify: `estudio-video/lib/video.mjs`, `estudio-video/lib/camadas.js` (passam a ser gerados aqui)
- Test: `frontend/src/test/estudio-motor-empacotado.test.ts`

**Produces:** `npm run motor:empacotar` (em `frontend/`); `comparar-motores.mjs --a <lib original> --b <lib nova> --projeto <json> --midias <pasta>`.

O que se sabe do original, lido nos arquivos gerados:
- `video.mjs`: entrada `motor-entrada.ts`, ESM para Node, tudo embutido, sem minificar.
- `camadas.js`: entrada `camadas-entrada.ts`, IIFE com nome global `DnosVideo`, minificado sem trocar os nomes; os `import()` das cenas embutidos no mesmo arquivo.
- As cenas importam `remotion`, que aponta para `cenas-prontas/remotion.ts`. O Remotion verdadeiro não entra (a licença dele é paga para empresa).

- [x] Teste: `video.mjs` exporta exatamente os nomes de `motor-entrada.ts`; `camadas.js` define `DnosVideo` com `criarCamadaDeLegenda`, `criarCamadaDeEfeitos`, `escondeLegenda`, `esperarMotion` e `medirTextoNaTela`; nenhum dos dois contém caminho de máquina
- [x] Teste: gerar de novo a partir do fonte dá os mesmos bytes do arquivo versionado, para a tela e o motor não se separarem
- [x] Implementar com a API do esbuild
- [x] Comparar com o original, neste PC (ffmpeg e Chrome já instalados): mesmo `planoDeRender`, `catalogoDeMotion` e `catalogoParaAgentes`; no vídeo de teste, quadros a 1, 3 e 5 s com SSIM ≥ 0,99
- [x] Se um quadro divergir, achar a causa antes de seguir. **Esta comparação é a porta da compra da VPS**
- [x] Commit

### Tarefa 0.3: vídeo de teste e motor de ponta a ponta neste PC
**Files:** Create: `estudio-video/testes/gerar-amostras.mjs`, `estudio-video/testes/ponta-a-ponta.test.mjs`

**Produces:** `gerar-amostras.mjs --saida <pasta fora do repositório>` cria, só com ffmpeg e voz sintética, sem pessoa real: `fala-1min.mp4` (1080×1920), `fala-12min.mp4`, `rotacionado.mov` (rotação nos metadados), `fps-variavel.mp4`, `sem-fala.mp4`, `sem-som.mp4`.

- [x] Testes, com `node --test`: prévia, amostra e final de `fala-1min` abrem no ffprobe, em H.264/AAC e com a duração do plano ± 0,1 s
- [x] `rotacionado` sai em pé; `fps-variavel` termina com som e imagem a no máximo 0,1 s um do outro
- [x] `sem-fala` e `sem-som` terminam a análise com zero frases e sem erro
- [x] Os testes de análise pedem Python com faster-whisper; se não couber neste PC, rodam na VPS, na Tarefa 0.5, e isso fica anotado
- [x] Rodar também `parar.test.mjs` e `copiar-estilo.test.mjs`, do pacote
- [x] Commit

### Tarefa 0.4: instalador nosso
**Files:** Create: `estudio-video/instalar-hs.sh`, `estudio-video/desinstalar-hs.sh`, `estudio-video/Caddyfile`, `estudio-video/medir.mjs`; Test: `backend/tests/test_estudio_instalador.py`

**Produces:** `instalar-hs.sh --publico https://hsestudio.healthsafetytech.com --hsos <endereço> [--memoria 6G] [--nucleos N] [--modelo-fala medium|small] [--swap 4G] [--so-conferir]`. Pode rodar de novo; não apaga dado nem troca a chave existente.

- [x] Usuário `estudio` sem login; código em `/opt/hs-estudio`, dados em `/var/lib/hs-estudio`, segredo em `/etc/hs-estudio.env` (0600); serviço `hs-estudio` no loopback, porta 8790
- [x] `servico.mjs` hoje abre em `0.0.0.0` (última linha): passar para `127.0.0.1`, com teste, e anotar no `ORIGEM.md`
- [x] Caddy com HTTPS na frente; firewall 22, 80 e 443; atualização de segurança automática; SSH só por chave
- [x] DeepFilterNet com o SHA-256 do original; pacotes de Node e Python com versão travada; fontes com SHA-256 próprio
- [x] Recusa rodar se achar o OpenClaw, o Docker Swarm ou o Postgres na máquina: é a trava contra instalar na VPS errada
- [x] `medir.mjs` imprime uma linha JSON por vídeo: análise, prévia, final, pico de memória, uso de swap e disco
- [x] Testes de texto: portas, `127.0.0.1`, permissão do segredo, trava da máquina errada, nenhum download sem soma. `shellcheck` sem erro
- [x] Commit

### Tarefa 0.5: comprar, instalar e medir a KVM 2
**Files:** Create: `docs/claude/estudio.md`; Modify: `CLAUDE.md` (tabela "Onde mora o detalhe"), `docs/riscos-e-plano-de-emergencia.md`

- [x] **Erick:** comprar a KVM 2 na Hostinger. Recomendado: **mensal**, R$ 59,99 no 1º mês e R$ 108,99 depois; Ubuntu 24.04 limpo; data center no Brasil, se oferecido. Conferir o preço na tela
- [x] Erick autoriza a chave SSH; entrada `hs-video` em `~/.ssh/config`; `hsestudio.healthsafetytech.com` apontado, com autorização
- [x] `--so-conferir`, depois instalar. Conferir `https://hsestudio.healthsafetytech.com/saude` → `{"ok":true,...}` e, de fora, a porta 8790 fechada
- [x] Reiniciar a VPS e ver o serviço voltar sozinho
- [x] Medir `fala-1min` e `fala-12min`, `medium` e, se faltar memória, `small`. Anotar em `docs/claude/estudio.md` ao lado do esperado e dos critérios de troca do desenho
- [x] Matar um render por memória de propósito (teto baixo e temporário) → o serviço segue e o projeto abre
- [x] Levar os números ao Erick. Se a KVM 2 não terminar `fala-1min`, antecipar a troca (Tarefa T)

**Pronto:** um MP4 legendado feito na VPS, em cor neutra, e a tabela de medidas escrita.

---

# Entrega 1 — editar pelo chat com a Cora

### Tarefa 1.1: banco e regra de acesso
**Files:** Create: `backend/migrations/068_estudio.sql`, `backend/app/estudio/__init__.py`, `backend/app/estudio/acesso.py`; Test: `backend/tests/test_estudio_acesso.py`

**Produces:**
- Tabelas `estudio_pastas`, `estudio_projetos`, `estudio_looks` (juntando as 5 migrações do original) e `estudio_turnos(turn_id uuid PK, user_id uuid, projeto_id text, tipo text CHECK (tipo IN ('pessoa','automatico')), session_key text, criado_em timestamptz)`. `estudio_projetos` ganha `dono_id uuid`.
- Funções SQL `estudio_pode_usar(uuid) RETURNS boolean` e `estudio_pode_ver(uuid, text) RETURNS boolean`, ambas `STABLE`.
- Python: `async def pode_usar(conn, user_id: str) -> bool`; `async def pode_ver(conn, user_id: str, projeto_id: str) -> bool`; `async def exige_estudio(...) -> Usuario` (403).

- [x] Testes: fora da lista → 403; administrador entra sem estar nela; `app_settings.estudio_acesso` ausente ou inválido → só administrador; erro de banco → recusa
- [x] Testes: projeto em pasta "só eu" de outra pessoa → `False` **também para administrador**; sem pasta → só o dono e administradores
- [x] Implementar; RLS nas três tabelas, com as mesmas funções
- [x] `~/aplicar-hsos-068.py`, com `perfil="admin"` e conferência do efeito; rodar com autorização
- [x] Commit

### Tarefa 1.2: cliente do serviço e ponte
**Files:** Create: `backend/app/estudio/servico.py`, `backend/app/routers/estudio_ponte.py`; Modify: `backend/app/main.py`, `backend/.env.example`, `estudio-video/servico.mjs`; Test: `backend/tests/test_estudio_ponte.py`, `estudio-video/testes/avisos.test.mjs`

**Interfaces:**
- Env: `ESTUDIO_URL`, `ESTUDIO_TOKEN`, `ESTUDIO_PONTE_SEGREDO` (na VPS: `HSOS_PONTE_URL`, `AGENT_REPLY_WEBHOOK_SECRET`).
- `async def chamar(acao: str, corpo: dict, *, espera: float = 60) -> dict`; erros `EstudioFora` e `EstudioRecusou(mensagem)`.
- `POST /api/estudio/ponte`, cabeçalho `x-webhook-secret`, com o corpo do original: `estudio_pronto {projeto, agent_id, resultado, detalhe, quando}` → `{ok, aguarde?|novo_turno?}`; `estudio_trabalhando {projeto, agent_id, turn_id?}`; `estudio_intencao {turn_id, pular, video_em_copiar_estilo}`; `ferramenta_pode {ferramenta, turn_id|user_id}` → `{ok, pode, turno}`.
- `assinar` **não** é portada: a API resolve o anexo antes de chamar o serviço (1.3), sabendo de quem é o pedido.

- [x] Testes: segredo ausente ou errado → 404; `estudio_pronto` repetido com o mesmo `quando` → um só turno; conversa ocupada → `aguarde`; projeto sem conversa → `{ok: false, motivo: "sem_conversa"}`; `ferramenta_pode` com turno desconhecido → `pode: false`
- [x] O turno acordado usa a sessão da pessoa, `run_id` `hsos-estudio-<uuid>`, e grava `estudio_turnos` com `tipo='automatico'` e aquele projeto
- [x] No serviço: `BRIDGE` sai de `HSOS_PONTE_URL`; aviso vai para fila em disco, repetido até a entrega ou 24 h; `ferramenta_pode` sem resposta → **recusa**
- [x] Teste do serviço: ponte fora por duas tentativas, processo reiniciado, ponte volta → um aviso entregue
- [x] `estudio_intencao` usa o provedor de LLM do HS.OS; sem ele, `copiar_estilo: null` e `pular_aprovacao: false`
- [x] Commit

### Tarefa 1.3: MCP da Cora
**Files:** Create: `backend/app/routers/mcp_estudio.py`; Modify: `vps-gateway/plugin-cracha/index.js` e `cracha.test.mjs`, `backend/app/main.py`; Test: `backend/tests/test_mcp_estudio.py`

**Interfaces:**
- Consumes: `ler_cracha` (`mcp_email.py`), `assinatura_do_agente`, `SQL_RUN_DA_PESSOA` (`mcp_recado.py`), `pode_ver`, `servico.chamar`.
- Produces: `POST /mcp/estudio/{agent_id}/{assinatura}`, assinatura de `"estudio:" + id`; ferramenta `editar_video`, com o esquema de `estudio-video/ferramenta.mjs` lido de um JSON gerado (`npm run motor:empacotar` também o gera); `ACOES_AUTOMATICAS = {"estado", "ler", "momentos", "olhar", "ver", "montar", "propor", "revisar", "conferir"}`; `ACOES_DA_CORA`, lista fechada; as `oauth_*` e as de administração ficam de fora.

- [x] Testes: sem crachá → recusa; `run` que não é da pessoa em `agent_runs` → recusa; `turn_id` e `autor` mandados pelo modelo são trocados pelos do crachá
- [x] Testes: pessoa A não lê, edita nem **vê em `listar` ou `lixeira`** projeto só de B, com as duas em turno ao mesmo tempo; projeto novo grava `dono_id`
- [x] Testes: turno `hsos-estudio-` só no projeto dele e só em `ACOES_AUTOMATICAS`; `gerar` final e `apagar` → recusa
- [x] `anexo:<uuid>` vira link do R2 de 4 h só se a pessoa alcança o anexo; `caminho` de arquivo local é sempre recusado; link externo só `https` e nunca para endereço interno
- [x] Imagem que o serviço devolve chega ao modelo como conteúdo `image` do MCP
- [x] `ALVO` do plugin passa a `/^(?:mcp__)?hsos-(?:email|bot|recado|plano|estudio|higgsfield)-/`, com teste
- [x] Commit

### Tarefa 1.4: a Cora
**Files:** Create: `backend/app/agentes/dnos/cora_estudio.py`, `backend/skills/hsos-estudio-video/SKILL.md`, `backend/skills/hsos-estudio-direcao/SKILL.md`; Modify: `backend/app/agentes/dnos/__init__.py`, `backend/app/agentes/dnos_ciclo.py`; Test: `backend/tests/test_cora_estudio.py`

**Produces:** `escopo_cora(tools_da_origem: dict, servidores: dict) -> dict`; `fechado_cora(tools: dict, servidores: dict) -> bool`. `dnos.escopo` e `dnos.fechado` desviam para elas quando `aid == "cora"`.

- [x] Testes: a Cora permite só o alerta, `hsos-estudio-cora` e a leitura de skill; `web_search` e `web_fetch` negados; todo outro MCP negado
- [x] Teste: **pausar e religar pela ficha mantém esse escopo**; os outros 18 agentes ficam com o escopo idêntico ao de hoje
- [x] Teste: `hsos-estudio-cora` negado a todos os agentes que não são ela
- [x] `AGENTS.md` dela: ponteiro curto para as skills, dentro do teto de `docs/claude/agentes-arquivos-e-skills.md`; o texto não promete internet
- [x] Skills sem marca da dn.ia nem ferramenta que não temos; o que chega depois (músicas, B-roll, vozes, Higgsfield) sai até a entrega dele
- [x] Acesso à Cora (`access_type='specific_users'`) segue `estudio_acesso`; a mesma ação ajusta os dois
- [x] Commit

### Tarefa 1.5: cartões no chat
**Files:** Create: `frontend/src/components/chat/CartaoDoEstudio.tsx`, `VideoNoEstudio.tsx`, `frontend/src/hooks/use-acesso-estudio.ts`, `backend/app/routers/estudio.py`; Modify: o lugar que desenha os blocos do chat e o equivalente em `frontend/src/celular/`, `frontend/src/data/changelog.ts`; Test: os `estudio-cartao*.test.tsx` do pacote, adaptados, `frontend/e2e/estudio-chat.spec.ts`, `backend/tests/test_estudio_rotas.py`

**Produces:** `GET /api/estudio/acesso` → `{pode, admin, instalado}`; `GET /api/estudio/projetos/{id}/link` → `{url, expira_em}`, assinado pelo serviço e só depois de `pode_ver`.

- [x] Bloco `estudio-video` vira cartão nas cinco formas: montagem, proposta, dois ganchos, amostra e final. Bloco quebrado vira texto simples
- [x] Botão manda a mensagem da pessoa e trava depois do clique; teste de clique duplo → uma mensagem
- [x] Cartão antigo com link vencido pede outro sozinho; sem acesso, mostra "sem acesso", não erro
- [x] Serviço fora → cartão diz isso e o chat segue
- [x] Funciona em 375 px de largura e nos temas claro e escuro
- [x] Prévia aprovada pelo Erick; changelog; commit

### Tarefa 1.6: ligar e conferir
- [x] Medir a memória do gateway antes. Com autorização: plugin do crachá, `hsos-estudio-cora`, skills e deploy de 2.58.0
- [ ] Ligar a Cora para Erick e Nicholson. Medir a memória outra vez, depois de uma hora e no dia seguinte
- [ ] **Prova do modelo:** três vídeos reais curtos, com quem aparece de acordo. Conferir se `deepseek-flash` recebe a imagem de verdade (perguntar por um detalhe que só ela mostra) e se escolhe bem corte e visual. Se não, propor Sonnet 5.6, com o custo medido
- [ ] Uma pessoa fora da lista não vê a Cora nem abre o link da API
- [x] Atualizar `docs/claude/estudio.md`, `gateway-operacao.md` e `docs/CONTINUAR-AQUI.md`; comentar no cartão #2801

**Em 23/12/2026:** ligada na 2.58.1 e provada com vídeo sintético; a Cora lê imagem com `deepseek-flash`. Abertos: três
vídeos reais, memória do dia seguinte e alguém de fora da lista tentando abrir de verdade (hoje, só nos testes).

**Pronto:** Erick manda um vídeo no chat, aprova o corte e baixa o final.

---

# Entrega 2 — tela, pastas, envio grande e cópia de segurança

> **Comece por** `docs/superpowers/plans/2026-12-23-hs-estudio-entrega-2-comece-aqui.md`.

### Tarefa 2.1: API da tela
**Files:** Modify: `backend/app/routers/estudio.py`; Create: `backend/app/estudio/pastas.py`; Test: `backend/tests/test_estudio_rotas.py`, `test_estudio_pastas.py`

Uma rota por ação que a tela usa da `estudio-projetos` (305 linhas): projetos (listar, novo, renomear, mover, arquivar, apagar), lixeira (listar, restaurar, apagar de vez), pastas (CRUD, quem vê, até 3 níveis), pessoas e acesso (`PUT /api/estudio/acesso`, só administrador).
- **Provas:** toda rota com `{id}` tem um teste de pasta invisível → 404, gerado a partir da lista de rotas, para rota nova não escapar; tirar alguém da lista tira também a Cora; mexer em pasta avisa pelo `Hub.publicar(topico, tipo, dados)`.

**Produces** (tudo em `/api/estudio`, atrás de `exige_estudio`; 409 = o motor ou o banco recusou, com o motivo; 503 = estúdio fora):

| Rota | Corpo → resposta |
|---|---|
| `GET /projetos` | → `{projetos: [{...motor, pasta_id, arquivado, dono_id, dono}], guardar_dias}`; sem o link de edição |
| `POST /projetos` | `{nome, bytes, pasta_id?}` → `{projeto, base}`; `base` é o link de envio, só daquele projeto |
| `PATCH /projetos/{projeto}` | `{nome?, pasta_id?, arquivado?}` |
| `DELETE /projetos/{projeto}` | → lixeira por 15 dias |
| `GET /lixeira`, `POST /lixeira/{item}/restaurar`, `DELETE /lixeira/{item}` | |
| `GET /pastas`, `POST /pastas`, `PATCH /pastas/{pasta}`, `DELETE /pastas/{pasta}` | `{nome, cor, pai_id, visibilidade, pessoas}` |
| `GET /pessoas` | → `{pessoas: [{id, nome}], eu}`; `?todas=true`, só administrador: todos, com `usa` e `admin` |

**Decidido ao detalhar:**
- O endereço `novo` do motor cria projeto sem dono e não chega à tela. A API escolhe o id, grava o dono e chama a ação nova `rascunho` do motor, que também recusa quando faltaria espaço. Recusou → a linha sai.
- Apagar não tira a linha de `estudio_projetos`: ela é que diz de quem é o vídeo na lixeira. Só sai em "apagar de vez".
- O aviso vai por `pg_notify('hsos_mudancas')` com `tabela: "estudio"`, sem id: a API tem 2 processos, e `hub.publicar` direto só alcança as telas ligadas ao mesmo. É a `escuta_banco` que chama o `Hub.publicar` nos dois.
- `GET /projetos/{projeto}/link` segue em 403: o cartão do chat distingue "sem acesso" de "não existe mais".

- [x] Motor, `estudio-video/testes/rascunho.test.mjs`: `rascunho` com id escolhido devolve `base` que aceita upload; id repetido é recusado; `bytes` acima do espaço é recusado sem criar pasta; pelo MCP a ação não existe
- [x] `test_estudio_rotas.py`: `test_projeto_invisivel_e_404_em_toda_rota` percorre `router.routes` com `{` no caminho, por HTTP; rota sem corpo de exemplo na tabela do teste reprova
- [x] Listar só o visível e sem `editor`; criar grava o dono antes do motor e desfaz na recusa; nenhuma chamada ao motor com conexão aberta (o banco falso conta as abertas)
- [x] Apagar guarda a linha; lixeira esconde a dos outros; apagar de vez tira a linha
- [x] `test_estudio_pastas.py`: invisível → 404; visível sem permissão → 403; frase do gatilho → 409; aviso nas quatro escritas; mover vídeo para pasta que a pessoa não vê → 404
- [x] As mesmas regras no Postgres: casos novos em `backend/migrations/_testes/068_estudio.test.sql`
- [x] `python -m pytest tests -q` → passa; commit `feat(estudio): API da tela, pastas e lixeira (#2801)`

### Tarefa 2.2: página e lista
**Files:** Create: `frontend/src/pages/EstudioPage.tsx`, `frontend/src/components/estudio/` (lista, lixeira, abas, andamento, exportar, confirmar, avisos); Modify: `frontend/src/App.tsx` (rota `/estudio/*`, `lazy`), o menu; Test: os testes do pacote, `frontend/src/test/estudio-peso.test.ts`, `frontend/e2e/estudio.spec.ts`

Trocas: cliente do Supabase → `frontend/src/lib/api`; `auth-context`, `use-agents` e `use-branding` → os do HS.OS; `campos`, `carregando-marca`, `painel` e `trilho-redimensionavel` → componentes do design system.
- **Provas:** o pacote inicial cresce no máximo 20 KB compactado; as cenas só baixam ao abrir um projeto que as usa; no celular a tela explica que o editor é de computador e mostra os vídeos; VPS fora → aviso na tela, e o resto do HS.OS normal.

Referência visual: a prévia aprovada em 23/12/2026. "Continuar em segundo plano" e o editor abrindo só no computador fazem parte dela; o editor em si é a Entrega 3.

- [x] `estudio-projetos.test.ts` do pacote, com `pasta_id`, `arquivado` e `dono_id` vindo no próprio projeto
- [x] `estudio-lista.test.tsx`: aviso de originais que saem em N dias; pasta fechada com cadeado; estúdio fora → aviso com "Tentar de novo"; quem não é administrador não vê "Quem usa o Estúdio"
- [x] `estudio-novo-video.test.tsx`: cria, envia e inicia nessa ordem; o recado para a Cora só sai depois do iniciar; falha no envio mantém o que foi digitado
- [x] `estudio-peso.test.ts`: nada de `components/estudio` nem de `EstudioPage` é importado direto por quem entra no pacote inicial
- [x] `e2e/estudio.spec.ts`: lista, pasta, lixeira e celular, com a API falsa
- [x] vitest, `lint:teto`, `guarda:visual`, build (medir o pacote inicial antes e depois) e E2E → passam; commit

### Tarefa 2.3: cópia de segurança
**Files:** Create: `estudio-video/copia-de-seguranca.mjs`, `estudio-video/restaurar.mjs`, timer no instalador; Modify: `backend/app/armazenamento.py` (`BUCKETS`), `backend/app/guardiao_backups.py`; Test: `estudio-video/testes/copia.test.mjs`, `backend/tests/test_estudio_final.py`

Toda noite: `projeto.json`, bibliotecas, finais e, do banco, pastas e donos. Prefixo próprio no R2, com credencial que só alcança esse lugar (feito sem credencial nenhuma na VPS: a API assina um endereço por arquivo). Final sobe também ao terminar.
- **Provas:** a limpeza de 14 dias não apaga final que ainda não subiu; `GET /api/estudio/projetos/{id}/final` cai para o R2 quando a VPS não tem mais o arquivo; o guardião avisa se a cópia de ontem não existe; **restauração de verdade numa pasta vazia**, com lista, receita, bibliotecas e finais conferidos um a um.

- [x] `copia.test.mjs`, com um R2 de mentira por HTTP: sobe o que mudou, não repete o que já subiu, confere tamanho e SHA-256; falha no meio não marca como feita
- [x] Limpeza: final sem marca de "subiu" fica, e o motivo sai no log; com a marca, sai
- [x] `restaurar.mjs` numa pasta vazia: lista, receita, bibliotecas e finais iguais byte a byte; pasta com conteúdo é recusada
- [x] `test_estudio_final.py`: invisível → 404; motor tem → link dele; motor não tem → link do R2; nenhum → 404; `estudio` em `guardiao_backups.ORIGENS`, calado enquanto o estúdio não está instalado
- [x] Suítes dos dois lados → passam; commit

### Tarefa 2.4: envio grande
**Files:** Modify: `frontend/src/lib/video/envio-para-estudio.ts`, o anexo do chat; Test: `envio-video-estudio.test.tsx`

Até 100 MB, anexo comum. Acima, até 8 GB, pedaços de 50 MB direto para a VPS, com 409 e retomada (o serviço já faz).
- **Provas:** corta a rede no meio e continua; fecha e reabre a aba e continua; arquivo que deixaria menos de 15 GB livres → recusa antes de enviar, dizendo o motivo; quem está fora da lista vê o limite comum.

O pedaço é de 16 MB (`lib/video/envio.ts`), não de 50: a Cloudflare corta o pedido em cerca de 100 s.

- [x] `envio-video-estudio.test.tsx`: até 100 MB segue como anexo; acima, cria pela API e envia; fora da lista → frase do limite comum e nenhum pedido ao estúdio
- [x] Rede cortada: o 409 com `recebido` diz de onde continuar; reabrir a aba e escolher o mesmo arquivo (nome, tamanho e data) continua, outro arquivo começa do zero
- [x] 507 e recusa de espaço param o envio, sem nova tentativa, com o motivo na tela
- [x] Suítes → passam; commit

**Pronto:** prévia aprovada, deploy, restauração feita, e um vídeo de mais de 1 GB enviado pela tela.

---

# Entrega 3 — editor, e o Marketing começa

Detalhada em 24/12/2026, depois de ler o editor original inteiro (`EstudioVideoPage.tsx`, 1.720 linhas, e os componentes que ele usa).
O recorte não traz `use-projeto-de-video` e outros 18 arquivos: saem do pacote completo pelo `extrair-estudio-dnos.py`.

**O que esta entrega mostra:** prévia, linha do tempo, painel de ajustes, histórico, exportar trecho, narração pelo microfone, e as abas
Mídia, Edição, Legendas, Efeitos, Transições e Sons (com as músicas CC0 já instaladas). **Ainda não:** Presets, Motion e Animações (4), B-roll e
Biblioteca da marca (6), abas de vários vídeos e tema claro. A aba que falta não aparece; o vídeo que já usa algo dela abre e toca igual.
Item de catálogo com nome, cor ou logo da dn.ia não é oferecido até a entrega 4; quem decide é uma lista só (`frontend/src/lib/estudio-catalogo.ts`).

**Diferenças do original** (vão ao `ORIGEM.md`): endereço `/estudio/editar/:projeto` no lugar de `?projeto=<link assinado>`, porque o link é chave de
escrita e ficaria no histórico do navegador; o link novo vem da API a cada abertura e quando o motor responde 403. Looks pela API. Sem os
caminhos do app de computador da dn.ia. Sem a gravação de diagnóstico.

### Tarefa 3.1: a API abre a edição e guarda os looks
**Files:** Modify: `estudio-video/servico.mjs` (ação `editar`), `backend/app/routers/estudio.py`; Test: `estudio-video/testes/link.test.mjs`, `backend/tests/test_estudio_rotas.py`

**Produces:** `POST /estudio/projetos/{projeto}/editar` → `{base, nome}`; `GET /estudio/looks` → `{looks: [{id, nome, grade}]}`; `POST /estudio/looks {nome, grade}` → 201 com o look.

- [ ] Motor: `editar` devolve link que escreve; `link` continua só lendo; projeto inexistente recusa; a ação não é oferecida pelo MCP
- [ ] API: quem vê o vídeo e está na lista recebe o link; quem não vê → 404 **sem pedir ao motor**; fora da lista → 403; motor fora → 503
- [ ] Looks: a leitura e a gravação passam pela RLS da pessoa; nome vazio ou `grade` acima de 4 KB → 422
- [ ] Suítes → passam; commit

### Tarefa 3.2: o projeto aberto, salvo e sem perder nada
**Files:** Create: `frontend/src/hooks/use-projeto-de-video.ts` (do pacote), `frontend/src/hooks/use-projeto-no-motor.ts` (o salvar, o conflito e o acompanhar, que no original moram dentro da página); Test: `frontend/src/test/estudio-projeto-no-motor.test.tsx`

**Produces:** `useProjetoNoMotor({servico, inicial, autor, renovar})` → `{ed, estado: "salvo"|"salvando"|"falhou", salvar(): Promise<boolean>, receberVersao, etapa, aviso}`.

- [ ] Grava 1,2 s depois da última mudança, um salvamento por vez
- [ ] 409: refaz os ajustes da pessoa por cima da versão nova e grava; o que não couber é dito com o motivo
- [ ] **403 (link vencido): pede outro à API e grava; sem acesso, para e avisa, com os ajustes na tela.** No original o salvamento falhava para sempre
- [ ] Rede fora: "Não salvou · tentar de novo", e o próximo sucesso leva tudo; sair da tela grava antes; fechar a aba pergunta
- [ ] Versão nova da Cora entra em até 4 s, menos durante o play; passo de outra pessoa pede confirmação para desfazer
- [ ] Suítes → passam; commit

### Tarefa 3.3: a tela do editor
**Files:** Create: `frontend/src/pages/EditorDeVideoPage.tsx`, `frontend/src/components/estudio/editor/` (`PlayerDoProjeto`, `LinhaDoTempoDoProjeto`, `PainelDeAjustes`, `CatalogoDe{Legendas,Efeitos,Transicoes,Edicao}`, `EfeitosSonoros`, `BibliotecaDeMusicas`, `JanelaDeExportarDoEditor`, `JanelaDeAndamento`, `PreviaNoComputador`, `ReguaDasEtapas`, `Confirmar`), `frontend/src/styles/estudio.css`, `frontend/src/lib/{estudio-catalogo,estudio-autor,salvar-como}.ts`; Modify: `App.tsx`, `VideosDoEstudio.tsx`, `DetalheDoVideo.tsx`, `CartaoDoEstudio.tsx`; Test: `estudio-catalogo.test.ts`, `estudio-peso.test.ts`, `frontend/e2e/estudio-editor.spec.ts`

- [x] `estudio-catalogo.test.ts`: nenhum item oferecido (legenda, efeito, edição, look, transição) tem "dn.ia", "dn.os" ou "dnia" em id, nome, descrição ou opção
- [x] O editor e o `lib/video` pesado seguem fora do pacote inicial e fora da lista de vídeos
- [x] "Editar" na lista, no detalhe e no cartão do chat; em análise, a tela avisa e abre sozinha; vídeos apagados → diz para reenviar
- [x] Área sempre escura; cor da interface sai do design system; menu, janela e lista abertos por ela também ficam escuros
- [x] No celular, a rota diz que o editor é de computador e oferece o vídeo
- [x] Suítes → passam; commit

### Tarefa 3.4: a Cora ao lado
**Files:** Create: `frontend/src/components/estudio/editor/ConversaAoLado.tsx`, `frontend/src/hooks/use-cora-no-video.ts`; Test: `estudio-cora-no-video.test.tsx`

A conversa é a do chat, na mesma sessão, com `useConversaAgente`. Cada mensagem leva o ponto da agulha e o que está selecionado, numa linha que o balão
mostra como etiqueta; antes de enviar, grava. A moldura acende com `estudio-trabalhando` **do projeto aberto** e com versão nova feita por ela; apaga 20 s depois da última.
- [x] Aviso de outro projeto não acende; a linha de contexto não aparece como texto; nome de vídeo com `]` ou quebra de linha não escapa dela
- [x] Suítes → passam; commit

### Tarefa 3.5: provas
- [x] **SSIM ≥ 0,97** entre o quadro da prévia e o do final no mesmo segundo, em cinco pontos: fala com legenda, corte, transição, efeito e cor. Medidas em `docs/claude/estudio.md`
- [x] Duas telas no mesmo vídeo: nenhuma perde o que fez
- [x] Vídeo de 12 min com 200 trechos abre em até 5 s e arrasta sem quadro acima de 100 ms (medido, não estimado)
- [x] Só pelo teclado: tocar, andar, cortar, aparar, desfazer, trocar legenda e exportar; foco sempre visível
- [x] Clique duplo em Exportar → um pedido
- [x] Revisão do código por um agente novo: 5 achados importantes e 8 menores, corrigidos
- [x] Prévia ao Erick: aprovada em 24/12/2026

### Tarefa 3.6: abrir ao Marketing
- [x] Prévia aprovada; deploy do motor, da API e da tela (2.60.0, 24/12/2026)
- [x] Prova da Cora no lugar dos três vídeos reais (não há nenhum disponível agora): bateria em produção com vídeos
  feitos para o teste, do envio ao final, em 24/12/2026. Reel de iPhone com erros e repetições, aula deitada em duas partes
  com foto, 4K a 60 quadros, voz muito baixa, arquivo quebrado e arquivo que não é vídeo. Os defeitos achados saíram na 2.61.0
- [x] Guia de uso na própria tela ("Como usar")
- [x] 2.61.0 publicada e Marketing incluído na lista, em 24/12/2026
- [ ] Acompanhar uma pessoa fazendo um vídeo do começo ao fim, sem ajudar; anotar onde parou
- [ ] **Segunda medição da KVM 2**, já com uso real, contra os critérios de troca. Tempo de fila por dia fica em `docs/claude/estudio.md`

**Pronto:** um vídeo real do Marketing publicado por eles.

---

# Entrega 4 — cara da H&S e catálogo

### Tarefa 4.1: identidade
**Files:** Modify: `presets.ts`, `identidade-dnia.ts` → `identidade-hs.ts`, `logo-dnia-*.ts` → `logo-hs-*.ts`, `avatares-minds.ts`, `tela-de-produto.ts`, `estilos-de-video.ts`, `estudio-video/regras.md`; Test: `frontend/src/test/estudio-marca.test.ts`

Cores e letra do design system; logo oficial; avatares e telas com os agentes da HS; exemplos do setor de segurança do trabalho, sem cliente real. Id interno pode ficar, listado em `docs/claude/rebrand.md`.
- **Provas:** nenhum texto que chega à tela, ao catálogo, ao vídeo ou às skills contém `dn.ia`, `dnia`, `dn.os` ou nome de agente deles (a exceção é a lista do `rebrand.md`); projeto da entrega 1 continua abrindo; folha com um quadro de cada estilo **aprovada pelo Erick**.
- [x] Marca, agentes e exemplos trocados; nome antigo abre projeto salvo (24/12/2026)
- [x] Folha aprovada em 24/12/2026 (`scripts/folha-de-estilos.mjs`)
- [x] 2.62.0 publicada em 24/12/2026 (motor, API e tela); final de teste montado pela Cora com legenda, título, fundo e logo da H&S

### Tarefa 4.2: catálogo
12 estilos, presets próprios, efeitos, as cenas prontas, vídeo só de animação e vídeo de produto. Script grava um quadro de cada cena.
- **Provas:** toda chave de `catalogo-animacoes.json` tem carregador e gera quadro sem erro; cena que falhar sai do catálogo e entra numa lista, em vez de quebrar o vídeo.
- [x] 192 cenas conferidas a olho, 101 fora com motivo; Presets, Motion e Animações no editor (24/12/2026)
- [x] Vídeo só de animação e vídeo de produto gerados pelo serviço (`testes/sem-gravacao.test.mjs`)
- [x] 2.63.0 publicada em 24/12/2026 (motor, API e tela); vídeo só de animação montado pela Cora em 89 s
- [x] 2.63.1 publicada em 24/12/2026: ritmo das animações; no mesmo pedido, a Cora trocou a animação ao receber o aviso de texto comprido

---

# Entrega 5 — Higgsfield

### Tarefa 5.1: provar o login antes de contratar
**Files:** Create: `backend/app/higgsfield/cliente.py`, `backend/app/routers/higgsfield.py`; Test: `backend/tests/test_higgsfield_cliente.py`

- [ ] Reler na fonte: preço, créditos por modelo, termos de uso comercial e servidor MCP oficial. O desenho registra que a página oficial de preços não abriu em 23/12
- [ ] Login OAuth da conta da empresa pela API, feito pelo Erick; token cifrado como os de e-mail e renovado sozinho; consultar saldo e modelos, sem gerar nada
- [ ] **Não funcionou: para aqui e volta ao Erick.** Funcionou: avisar que é a hora de contratar o Plus mensal (US$ 59)

### Tarefa 5.2: trava de crédito
**Files:** Create: `backend/migrations/071_higgsfield.sql`, `backend/app/higgsfield/pedidos.py`, `backend/app/routers/mcp_higgsfield.py`, `backend/skills/hsos-higgsfield/SKILL.md`; Test: `backend/tests/test_higgsfield_pedidos.py`

**Produces:** tabela `higgsfield_pedidos` (pessoa, projeto, modelo, texto, parâmetros, créditos previstos e gastos, estado `aguardando|aprovado|gerando|pronto|falhou|cancelado`); ferramentas `preparar_geracao` e `estado_da_geracao` no MCP; `POST /api/higgsfield/pedidos/{id}/aprovar`, só pela tela.
- **Provas:** o MCP não tem ferramenta que gere: só o clique gera; aprova só quem pediu; dois cliques juntos → uma chamada (`UPDATE ... WHERE estado='aguardando' RETURNING`); pedido mudado depois do cartão → recusa; falha de rede depois de enviar → consulta o estado, nunca repete; preço mudou → pede de novo; saldo curto → diz quanto falta; turno automático não prepara nem aprova.

### Tarefa 5.3: tela e uso
Cartão com ideia, formato, custo e saldo; resultado entra direto no projeto e vai para o R2; imagem, vídeo, áudio e dublagem; uso do mês por pessoa. Rosto de pessoa só com pedido expresso.
- **Aparelho certo:** guia de aparência do Phoebus e do Phoebus Pro (ficha em `~/projetos/hs-estudio/phoebus-device-fidelity.md`, enviada pelo Nicholson em 23/12/2026) entra em `guia_de_edicao`: a Cora lê antes de todo prompt que mostre o aparelho, pergunta qual dos dois quando não estiver claro e usa os negativos do modelo certo
- **Provas:** a soma da tela bate com o saldo do Higgsfield; uma geração real pequena, aprovada pelo Erick.

---

# Entrega 6 — restante da paridade

### Tarefa 6.1: bibliotecas e recursos
Um commit por linha, cada um com a rota, a tela, a ação liberada na Cora, o trecho da skill e o teste: biblioteca da marca (no R2; `midia-da-marca` passa a aceitar só link assinado por nós); B-roll; músicas CC0; vozes (só com autorização registrada da pessoa, e apagável); regras de edição; vídeos aprovados; copiar estilo; dois ganchos; versões; anúncio estático.

### Tarefa 6.2: Claude conectado
**Files:** Create: `backend/app/routers/mcp_estudio_pessoa.py`, `frontend/src/pages/EstudioConectarPage.tsx`; Test: `backend/tests/test_mcp_estudio_pessoa.py`

OAuth com PKCE pela API do HS.OS, no lugar do `oauth.mjs` do serviço, que fica desligado. O `/mcp` da VPS só aceita a chave da API.
- **Provas:** mesma regra de pasta da tela; sair da lista corta a conexão na hora; a pessoa vê e desfaz as próprias conexões; não gasta crédito.

### Tarefa 6.3: paridade, manual e decisão da VPS
- [ ] Percorrer a tabela de paridade do desenho com um vídeo real por linha; a que falhar volta para tarefa
- [ ] Manual em Configurações → Manual, com telas do HS.OS; skill e `docs/claude/estudio.md` atualizados
- [ ] Conferência com o Marketing: continuam com Grok e Flow?
- [ ] Levar ao Erick e ao Nicholson os números da KVM 2 e a recomendação

---

# Tarefa T — trocar a KVM 2 pela KVM 4
Quando um critério do desenho for atingido, ou por decisão na 6.3.

- [ ] Mostrar ao Erick o critério atingido, com os números, e pedir a troca
- [ ] Avisar quem usa; esperar a fila esvaziar; cópia de segurança e snapshot
- [ ] Anotar IP e versão do sistema. **Erick** faz a troca no painel (VPS → ⋮ → Upgrade), conferindo na tela o valor e o que acontece com o período pago
- [ ] Conferir IP, DNS, `/saude`, disco e lista de projetos. Se algo não voltou, restaurar pelo snapshot ou pela cópia
- [ ] Rodar `instalar-hs.sh` com `--memoria 12G --modelo-fala medium`; repetir a medição e anotar ao lado da KVM 2
