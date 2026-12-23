# Motor do dn.estudio

Lê um **projeto de vídeo** (a receita: pedaços dos originais, apoios, estilo, legenda)
e gera o vídeo. O projeto e as operações moram em `src/lib/video/` — o mesmo código
que o editor e a Cora usam. Aqui chega uma cópia empacotada em `lib/`:

```bash
node scripts/build-video-lib.mjs   # rodar (e commitar lib/) sempre que mudar src/lib/video
```

## Uso

```bash
node motor.mjs --projeto projeto.json --midias pasta-dos-originais/ --saida video.mp4 \
  --modo final|previa|amostra [--de 0 --ate 8.8] --fontes pasta-de-fontes/ \
  [--threads 4] [--nice 10] [--abas 3] [--chromium /caminho/chrome] [--trabalho pasta/] [--manter]
```

- **previa**: metade do tamanho, rápida, para conferir a montagem.
- **amostra**: só a janela `--de/--ate`, na qualidade final (a "amostra de 8 s").
- **final**: o vídeo inteiro.

No fim imprime uma linha JSON com o tempo e o pico de memória de cada etapa.

## Como funciona

1. `planoDeRender` (src/lib/video/plano-de-render.ts) traduz o projeto em trechos de
   imagem e de som. Onde há cena de apoio, a imagem vem dela e o som continua o da fala.
2. **Legenda**: gravada quadro a quadro num Chrome invisível com o mesmo desenho da
   prévia do editor (`src/lib/video/legenda.ts`), só a faixa da legenda, com quadros
   repetidos reaproveitados. Roda em paralelo com a imagem, dividida em `--abas`
   navegadores (cada um ~150 MB; padrão: até 3, nunca mais que `--threads`).
3. **Imagem**: cada trecho cortado sozinho do original, com zoom/foco e cor do preset.
   Render por pedaços = pouca memória e dá para refazer só o trecho corrigido.
4. **Som**: os pedaços da fala com rampas de 20–30 ms (sem estalo), depois redução
   de ruído e volume no padrão de redes (−14 LUFS) conforme o preset.
5. Junta imagem + legenda + som num MP4 H.264/AAC.

## Fontes

Só fontes livres (Google Fonts, OFL). A pasta `--fontes` precisa ter os arquivos que
os presets pedem (`src/lib/video/presets.ts`): `Sora-SemiBold.ttf`,
`PlayfairDisplay-Regular.ttf`, `PlayfairDisplay-Italic.ttf`, `BebasNeue-Regular.ttf`.
Sem o arquivo, a legenda sai com a fonte reserva e o motor avisa.

## Medido em 02/10 (Rock, 42,6 s, 1080×1920, Mac)

| Modo | Núcleos | Tempo | Pico de memória (FFmpeg) |
|---|---|---|---|
| final | 1 | 240 s | 596 MB |
| final | 4 (3 navegadores) | 58 s | 554 MB |
| prévia | 1 | 63 s | 197 MB |
| amostra 8,8 s | 1 | 60 s | 594 MB |

Antes do render por pedaços, o mesmo vídeo pedia ~4 GB.

## Análise (`analise/analisar.py`)

Levanta os fatos de cada arquivo para a montagem, sem decidir nada: fala palavra por
palavra em frases curtas (faster-whisper), pausas reais pela energia do som, planos
(rosto / sem rosto) e câmera mexendo (deslocamento da imagem inteira por correlação
de fase — mão passando na frente não conta), e takes repetidos.

```bash
python3 analise/analisar.py --midia bruto.mov --id rock --saida analise.json --termos "dn.ia, Rock, CRM" --threads 4
```

Precisa de `faster-whisper`, `numpy` e `opencv-python-headless<5` (o 5.x tirou o
detector de rosto usado aqui). Rock (86 s, Mac, 4 núcleos, modelo medium): 79 s,
quase tudo na fala.

A escolha do que fica é da Cora (ou da pessoa); `src/lib/video/montagem.ts`
transforma a escolha em montagem: corta no limite das palavras, tira pausas (tela
> 0,45 s, rosto > 0,9 s), põe zoom na tela, sugere tela de apoio onde a câmera mexe
e avisa das regras (pedido a agente cortado, trecho protegido pelo briefing, take
repetido, duração).

## Serviço (`servico.mjs`)

O que a Cora (ferramenta `editar_video`) e o editor do dn.os usam. Uma fila: um trabalho
pesado (análise ou render) por vez.

```bash
ESTUDIO_TOKEN=<24+ caracteres> ESTUDIO_AGENTES="Rock,Kira,Milo,Lia,Cora" \
node servico.mjs --porta 8790 --dados /var/lib/dnos-estudio --publico https://<endereço público> \
  --python /opt/estudio/venv/bin/python --fontes /opt/estudio/fontes --threads 4 --dnos https://<dn.os>
```

- `POST /mcp` (Bearer): **servidor MCP** com a ferramenta `editar_video` (esquema e limpeza
  em `ferramenta.mjs`). É assim que os agentes usam o dn.estudio — e também Claude Code, Codex
  ou outro cliente MCP: todos editam o mesmo projeto, com o nome de quem fez no histórico.
- `POST /api` (Bearer): as mesmas ações em JSON simples: `novo` (baixa e analisa), `estado` (espera até 55 s), `montar`
  (escolha → montagem + prévia), `operar`, `gerar` (prévia/amostra/final), `ler`.
- `GET /a/<assinatura>/<projeto>/<arquivo>`: arquivos por link assinado (7 dias);
  `estado.json` diz quais saídas estão prontas (o cartão do chat usa para a prévia).
- Link com escopo de edição (`.e.`): o editor salva (`PUT projeto.json`, recusa com 409
  se a Cora mexeu enquanto a pessoa editava) e pede o final (`POST gerar`).

Medido no Mac (02/10, Rock 86 s, 4 núcleos): análise 82 s, prévia 16 s, amostra de 8 s
11 s, final 42 s ≈ 1 min.

## Ligar nos agentes (MCP)

Pela tela de **Conectores** do dn.os: MCP personalizado, nome `estudio`, transporte
streamable-http, URL `https://<máquina de vídeo>/mcp`, token = `ESTUDIO_TOKEN`. O
sincronizador leva ao gateway (`openclaw mcp set` + `reload`, sem reiniciar). No
OpenClaw a ferramenta aparece como `estudio__editar_video`.

- MCP no OpenClaw é **global**: todos os agentes enxergam (MCP por agente está no backlog).
  A skill `dnos-estudio-video` (em `recursos-dnos.json`) ensina o uso.
- Rotinas do dn.os rodam como turno normal e enxergam o MCP; só o cron isolado do
  OpenClaw não carrega conectores MCP.
- Claude Code: `claude mcp add --transport http estudio https://<máquina>/mcp --header "Authorization: Bearer <token>"`.

## Instalado na VPS de produção (02/10/2026)

- `bash instalar.sh --memoria 2G --nucleos 1 --modelo-fala small --publico https://estudio.dnia.ai --agentes "<nomes>"`:
  usuário `estudio`, código em `/opt/dnos-estudio`, dados em `/var/lib/dnos-estudio`, token em
  `/etc/dnos-estudio.env`, serviço systemd `dnos-estudio` (MemoryMax 7G, OOMPolicy=continue, CPUQuota 100%, Nice 15).
- Endereço público: rota do túnel Cloudflare `conexoes_agentes_dnia` → `estudio.dnia.ai` →
  `http://127.0.0.1:8790` (o túnel manda direto para as portas, sem nginx).
- Conector MCP `estudio` cadastrado pela tela de Conectores (`http://127.0.0.1:8790/mcp`, token);
  `openclaw mcp probe estudio` → 1 ferramenta.
- Quando houver máquina só de vídeo: mesma instalação sem freio, outra rota no túnel, trocar a URL do conector.

## Conectar um Claude (login pelo dn.os)

Qualquer pessoa com acesso ao dn.estudio conecta sozinha: em Conectores do Claude (claude.ai, app ou Claude Code) adicione `https://estudio.dnia.ai/mcp`. O Claude abre a tela `/estudio/conectar` do dn.os, a pessoa entra e aprova, e o histórico dos vídeos passa a mostrar "claude (fulano)". Claude Code: `claude mcp add --transport http --scope user estudio https://estudio.dnia.ai/mcp` e depois `/mcp` para entrar.

Como funciona: `oauth.mjs` (OAuth do MCP: registro dinâmico, PKCE S256, refresh com rotação; tokens só com hash em `<dados>/oauth.json`). A aprovação vem pela função `estudio-projetos` do dn.os (confere sessão e papel super_admin). O serviço precisa saber o endereço do dn.os: `DNOS_URL` no `/etc/dnos-estudio.env` ou `--dnos`. Os agentes continuam usando a chave do dn.estudio (`ESTUDIO_TOKEN`). Para cortar o acesso de alguém: `POST /api {"acao":"oauth_revogar","usuario_id":"<id>"}` com a chave.
