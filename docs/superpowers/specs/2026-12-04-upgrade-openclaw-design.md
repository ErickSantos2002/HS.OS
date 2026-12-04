# Upgrade do OpenClaw 2026.7.1-2 → 2026.10.34 (extended-stable)

Decisão do Erick, 04/12/2026: subir o gateway para a linha **extended-stable**
("a linha mais segura") já, sem esperar janeiro. Motivo imediato: o Radar
(especialista do Nicholson) precisa de internet, e a 2026.7.1 prende a gente a
plugins fixados; motivo de fundo: cinco meses de correções de segurança e
estabilidade que não temos.

## Como isto foi levantado

Não por leitura de changelog só — por **ensaio**. O estado inteiro do gateway
(`/root/.openclaw`, 1,5 GB, mais `/opt/hsos-cracha`) foi copiado para esta
máquina, os segredos trocados por `ENSAIO-FALSO`, e rodado em container **sem
rede** (`--network none`): primeiro a 2026.7.1-2 (referência), depois a
2026.10.34 sobre uma cópia limpa, migrada pelo `openclaw doctor --fix`. Nos
dois, `scripts/conferir-contrato-gateway.py` fez **as mesmas chamadas que o
backend faz**, com os parâmetros copiados do código (o arquivo de origem está no
rótulo de cada uma), e o `diff` das saídas é a lista do que mudou.

Material do ensaio (fora do repo, tem dado de conversa): `~/projetos/upgrade-openclaw/`.
Notas de versão filtradas pelo nosso uso: `trabalho/relatorio-notas.md`.

## O que o ensaio provou

### Não quebra (e o DN.OS achava que quebraria)

- `models.list` sem `agentId`, `sessions.list` sem `agentId`, `chat.send` com
  chave composta, `agent.wait`, `cron.add/update/remove`, `agents.create/update/
  delete`, `tools.effective`, `skills.status`, `chat.history` com `maxChars`:
  **todos respondem igual** na 10.34. As quebras que o DN.OS sofreu na 2026.9
  não se repetem aqui (ou foram corrigidas depois).
- Handshake: mesmo `client.id`/`mode`, mesmo protocolo (4), mesmos três scopes.
- `config.patch`: mesmo `raw` + `baseHash`, `config.get` ainda devolve `hash`, e
  a recusa de encurtar array vem com o **mesmo texto** que `_RECUSA_ARRAY` já
  reconhece; com `replacePaths` passa.
- O salto direto 7.1 → 10.34 **funcionou**. As notas sugeriam passar pela 9.5 e
  pela 9.7; o Doctor da 10.34 migrou config, estado e as sete bases SQLite de
  agente (schema v1 → v27) sem recusar. Não há degrau intermediário.

### Quebra — exige mudança nossa

1. **`agents.list` virou `agents.entries.<id>`** na config. O Doctor migra a
   config sozinho, mas **todo `config.patch` no formato antigo é recusado**
   (`agents.list moved to keyed agents.entries`). Afeta backend
   (`agents.py`, `integracoes.py`, `skills.py`, `bots_pessoais.py`, `llm.py`,
   `gateway/client.py`) e os scripts de gateway.
2. **`TOOLS.md` e `HEARTBEAT.md` deixaram de existir.** O Doctor **funde o
   `TOOLS.md` no fim do `AGENTS.md`** (cópia em `backups/tools-md-migration/`) e
   importa o `HEARTBEAT.md` para o monitor de heartbeat. `agents.files.get/set`
   recusam os dois (`unsupported file`). `agents.files.list` passa a devolver
   AGENTS, SOUL, USER, MEMORY (o `IDENTITY.md` continua legível e gravável).
   Consequências:
   - **AGENTS.md acima do teto depois da fusão:** atlas 24.880, flow 27.915,
     bruce 22.029 (teto 20.000) — o fim seria cortado em silêncio. Nina 27.500
     (teto 30.000) e midas 18.480 cabem.
   - Quem grava `TOOLS.md`/`HEARTBEAT.md` passa a falhar: template do Guardi
     (`bots_pessoais.py`), Midas (`agentes/midas.py`, inclusive o HEARTBEAT que
     diz que o turno do setor é do sistema), `PUT /agents/{id}/arquivos/{nome}`,
     exportação (`agent_export.py` lê `TOOLS.md`).
3. **`USER.md` tem teto fixo de 4.000 caracteres** (não configurável para
   cima). Os especialistas têm 6.300–8.700 (metade seria cortada) e **os 23
   Guardis têm ~4.400** — o template "Sobre você" passa do teto por ~400. A alegação do
   DN.OS que descartamos em 23/11 ("USER.md teto 4.000") era falsa na 2026.7.1 e
   **é verdadeira na 10.34**.
4. **Ferramentas novas que os nossos `deny` não cobrem.** A nina foi de 19 para
   37; o **midas**, que perdeu `exec` no PK-05, ganharia `terminal`, `secrets`,
   `plugins`, `portal`, `conversations_send`, `subagents`…; os Guardis ganham
   `presence` e `heartbeat_respond`. É regressão de segurança se subir sem
   `deny` novo.
5. **Funcionalidades que nascem ligadas:** o `memory-core` cria sozinho o cron
   **Memory Dreaming Promotion** (03:00, reescreve o `MEMORY.md` de cada agente,
   gasta turno). Os 28 heartbeats viraram jobs de cron — nascem **desligados**,
   porque `agents.defaults.heartbeat.every` é `0m`.
6. **O provedor DeepSeek virou plugin à parte** (`@openclaw/deepseek-provider`).
   O Doctor instala sozinho — **precisa de rede** no momento da migração.
7. **Node 24.22.1+.** A VPS está na 24.15.

### Ganhos

- Busca na web por **Gemini** (plugin `google` embutido) ou Brave com plugin
  atual; o `browser` segue disponível.
- `models.list` passa a aceitar `agentId`; `chat.history` ganha `hasMore`.
- Cinco meses de correções de gateway (travas de fila, MCP que expira, OOM de
  transcript grande) e de segurança (redação de segredo em saída longa).

## Decisões

- **Destino: 2026.10.34**, não a `latest` (12.2, de ontem). Busca pela DeepSeek
  fica para quando chegar à extended-stable.
- **Salto direto**, provado no ensaio.
- **Código compatível com as duas versões antes do upgrade.** Ler a config
  aceitando `list` e `entries`; escrever no formato que a config viva usar. Assim
  o deploy do backend vai antes, sem pressa, e o gateway sobe depois sem janela
  em que o código esteja errado para a versão no ar.
- **`TOOLS.md` → seção de ferramentas no `AGENTS.md`**, como o próprio OpenClaw
  faz. Os geradores (Guardi, Midas) passam a escrever um arquivo só. Para atlas,
  flow e bruce, **`bootstrapMaxChars` 30.000** (o mesmo da nina, PK-12) — cabe no
  total de 60.000 de cada um, medido; enxugar fica como melhoria, não bloqueio.
- **`USER.md` ≤ 4.000** em todos os agentes antes do upgrade: nos
  especialistas o excedente vai para o `AGENTS.md`; nos Guardis o gerador
  (`bots_pessoais.py`) passa a caber e os 23 são regravados. Vale já na 7.1 (é só texto) e o backend passa a
  recusar `USER.md` acima disso.
- **`deny` das ferramentas novas** aplicado no mesmo passo do upgrade, antes de
  religar o tráfego. Lista medida no ensaio por `tools.effective`.
- **Dreaming desligado.** Nenhuma escrita automática no `MEMORY.md`.
- **Heartbeats continuam desligados** (`every: 0m` sobrevive à migração). O
  texto do HEARTBEAT do Midas vai para o `AGENTS.md` dele.
- **Fora deste pacote:** as senhas em texto aberto na unit systemd (pacote
  próprio), ligar a busca do Radar (vem logo depois, já na 10.34).

## Procedimento de produção (resumo; o passo a passo está no plano)

1. Deploy do backend compatível (na 7.1, nada muda de comportamento).
2. `USER.md` dos especialistas enxugado (na 7.1).
3. Janela calma (fora da rajada 07:30–09:00 e do fim do expediente):
   parar o gateway → backup (`tar` de `/root/.openclaw` + snapshot restic) →
   Node 24.22+ → `npm i -g openclaw@2026.10.34` → `openclaw doctor --fix
   --non-interactive` (com rede) → patch: `deny` novo, dreaming desligado,
   `bootstrapMaxChars` → subir → `conferir-contrato-gateway.py` (só leitura) →
   perguntar a um agente algo que só o texto fundido responde.
4. **Volta:** parar → `npm i -g openclaw@2026.7.1-2` → restaurar o `tar` →
   subir. O schema migrado não volta sozinho; o `tar` é a volta.

Tempo medido no ensaio (NVMe local): Doctor ~6 min na primeira passada (sem rede) + ~3,5 min na segunda (com rede, instala o plugin DeepSeek), subida do gateway ~47 s.
Na VPS (2 vCPU) contar com 15–20 min de agentes parados.
