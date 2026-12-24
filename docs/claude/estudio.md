# HS.Estúdio — o motor de vídeo

Ler antes de mexer em `estudio-video/`, `frontend/src/lib/video/` ou na VPS de vídeo.
Desenho: `docs/superpowers/specs/2026-12-23-hs-estudio-design.md`. Plano: `docs/superpowers/plans/2026-12-23-hs-estudio.md`.
O que veio do dn.os e o que mudamos nele: `estudio-video/ORIGEM.md`.

## Onde está
| | |
|---|---|
| VPS | só de vídeo, `ssh hs-video` (KVM 2: 2 núcleos, 8 GB, 96 GB), Ubuntu 24.04, no ar desde 23/12/2026 |
| Endereço | `https://hsestudio.healthsafetytech.com` (`/saude` responde sem chave; `/api` e `/mcp` pedem a chave) |
| Serviço | `hs-estudio` (systemd, usuário `estudio`), só em `127.0.0.1:8790`; de fora, Caddy |
| Código / dados / chave | `/opt/hs-estudio` / `/var/lib/hs-estudio` / `/etc/hs-estudio.env` (0600, nunca imprimir) |

## Cópia de segurança
Toda noite, 02:40 em Brasília (`hs-estudio-copia.timer`): receitas dos projetos e da lixeira, bibliotecas, finais e, do
banco, pastas e donos. O final sobe também assim que fica pronto. **Originais não vão.** Guarda 30 dias.

- ⚠️ **A VPS de vídeo não tem credencial do R2, de propósito.** O token do R2 se restringe por bucket, não por prefixo, e
  não tem modo "escreve sem apagar". Ela pede à API (`/estudio/ponte/copia/*`, segredo da ponte) um endereço assinado
  por arquivo. Tudo cai em `estudio/` no bucket do HS.OS: `objetos/<sha256>` (nunca regravado) e `listas/<quando>.json`.
- **Final sem cópia não é apagado** pela limpeza de 14 dias (`[limpeza]` no registro diz qual). Depois dela,
  `GET /estudio/projetos/{id}/final` entrega o do R2.
- **O guardião de backups cobra** (origem `estudio`, migração 069): falha com motivo, ou 26 h sem cópia boa. Cópia sem
  nenhum projeto, quando a anterior tinha, é recusada: é disco trocado, não faxina.
- **Apagar de vez é só do administrador**; quem vê o vídeo manda para a lixeira e restaura.
- Apagado de vez some da tela na hora e da cópia em 30 dias.
- ⚠️ **Arquivo acima de 5 GB não entra** (teto de um envio só do R2): o resto é copiado e a noite sai como falha, com o
  nome dele. Antes um só final desse tamanho parava a cópia inteira.
- Projeto editado ou apagado no meio da cópia: ela soma de novo (até 5 vezes) e fecha com o que vale na hora.

```bash
ssh hs-video 'systemctl start hs-estudio-copia; journalctl -u hs-estudio-copia -n 5 -o cat'
```

**Restaurar** (também é o teste; a pasta tem de estar vazia, e nada em uso é tocado):

```bash
ssh hs-video 'set -a; . /etc/hs-estudio.env; set +a; cd /opt/hs-estudio && node/bin/node restaurar.mjs --dados /var/lib/hs-estudio-restaurado'
```

Para valer: parar o `hs-estudio`, trocar a pasta de lugar com `/var/lib/hs-estudio`, `chown -R estudio:estudio`, criar
`casa/` e subir. O `banco.json` traz pastas e donos daquela noite; o banco do HS.OS tem a cópia dele.

## Instalar ou atualizar
Nada sobe sozinho. Da raiz do repositório, com tudo commitado:

```bash
git -c core.autocrlf=false archive HEAD:estudio-video | ssh hs-video 'rm -rf /root/hs-estudio-origem && mkdir /root/hs-estudio-origem && tar -x -C /root/hs-estudio-origem'
ssh hs-video 'cd /root/hs-estudio-origem && bash instalar-hs.sh --publico https://hsestudio.healthsafetytech.com --hsos https://hsos.healthsafetytech.com'
```

- ⚠️ Sem o `core.autocrlf=false`, o `git archive` no Windows põe CRLF e o bash recusa o script (`invalid option name`).
- Pode rodar de novo: não troca a chave nem apaga dado. **Reinicia o serviço**: veja antes `"ocupado":false` em `/saude`.
- `--so-conferir` só olha a máquina. Ele recusa OpenClaw, Docker, EasyPanel e Postgres: **nunca** contorne essa trava.
- Aumentou a VPS? Rode de novo, para o motor usar os núcleos novos.
- Mexeu em `frontend/src/lib/video`? `npm run motor:empacotar` (em `frontend/`), commit e instalar.

## Editar pelo chat com a Cora (entrega 1)
Pessoa manda o vídeo → a Cora chama `editar_video` → o motor trabalha → avisa a API (`/estudio/ponte`) → a API abre um
turno da Cora na conversa da pessoa → ela responde com um cartão.

- **O aviso "análise pronta" não se perde nem se repete**: a API reserva o turno, envia ao gateway e só então marca
  `disparado_em`. Reserva sem marca há mais de 2 minutos é enviada de novo com o mesmo `run_id`, que o gateway
  deduplica; até lá o motor recebe `aguarde` e guarda o aviso.
- **Vídeo sem fala**: o aviso vai com `sem_fala`, e `montar` recusa dizendo isso (ele escolhe pelas frases). A Cora
  olha o vídeo e pergunta.
- **Formato**: vale o pedido (`briefing.formato`); sem pedido, o do primeiro vídeo.
- **Marca da dn.ia**: o motor trazia o logo e textos deles ligados por padrão. Saíram do catálogo e dos valores de
  fábrica; `video-marca-de-fora.test.ts` tranca. Vale conferir a cada atualização do motor original.

| O quê | Onde |
|---|---|
| Ferramentas da Cora (`editar_video`, `guia_de_edicao`), dono por projeto | `backend/app/routers/mcp_estudio.py` (o texto vem do motor: `app/estudio/ferramenta.json`; guias em `app/estudio/guias/`) |
| Avisos do motor e turno automático (limite por projeto) | `app/routers/estudio_ponte.py`, `app/estudio/turnos.py` |
| Quem usa: lista de pessoas + admin | `PUT /estudio/acesso` (grava o acesso ao estúdio **e** à Cora juntos), `app/estudio/acesso.py` |
| Escopo da Cora no gateway | `app/agentes/dnos/cora_estudio.py` |
| Cartões e andamento | bloco `estudio-video` no texto → `components/chat/CartaoDoEstudio.tsx`; `VideoNoEstudio.tsx` |

- ⚠️ **O gateway junta a mensagem da pessoa ao turno automático em andamento**, e o crachá continua com o run do aviso
  (`hsos-estudio-…`). `_quem_pede` procura a mensagem dela no meio (`SQL_PESSOA_NO_MEIO`) e trata como pedido dela; sem
  isso, quem mandava dois vídeos seguidos ouvia "não achei". O run engolido também não conta mais como conversa ocupada:
  segurava os avisos dos outros vídeos por 30 minutos.
- **`remover` apaga a fala junto.** O `operar` devolve `fala_que_saiu`, e o cartão mostra a frase do meio que ficou de fora
  (`buracosNaFala`), menos o que saiu por erro ou repetição.
- **Tamanho de efeito é `largura / 1080`**: em 16:9 tudo fica 1,78 vez maior com metade da altura. Efeito novo com texto
  entra na lista de `estudio-video/testes/quadro.test.mjs`.
- **Um cartão manda uma mensagem.** Qualquer botão de envio trava os outros; com a Cora respondendo, avisa e destrava.
- **Links do motor valem 7 dias** e servem a quem os tiver. Cartão antigo pede outro em
  `GET /estudio/projetos/{id}/link`, que confere quem pode ver: 403, 404 e 503 viram avisos diferentes no cartão.
- ⚠️ **Lista dentro de cartão no chat precisa de `!list-none !pl-0`**: a mensagem põe marcador e recuo em todo `ol`/`ul`,
  e o link herda a cor do texto. Só apareceu nos retratos do celular.
- E2E: `frontend/e2e/estudio-chat.spec.ts` (retratos com `RETRATOS_DIR`). ⚠️ No Git Bash, subir o Vite com
  `VITE_API_URL=/api` vira `C:/Program Files/Git/api`: deixe o Playwright subir, ou use o PowerShell.

### Ligar, nesta ordem (feito em 23/12/2026)
1. Migração 068.
2. API: `ESTUDIO_URL`, `ESTUDIO_TOKEN` (o de `/etc/hs-estudio.env`) e `ESTUDIO_PONTE_SEGREDO`.
3. VPS de vídeo: `HSOS_PONTE_URL` (API + `/estudio/ponte`) e `AGENT_REPLY_WEBHOOK_SECRET` (o mesmo segredo da ponte) em
   `/etc/hs-estudio.env`; instalar o motor atual.
4. Deploy da API e do front.
5. Gateway: `vps-gateway/plugin-cracha/index.js` em `/opt/hsos-cracha` e reinício sem resposta em andamento. ⚠️ Só o
   arquivo: o `configurar.sh` troca o segredo.
6. `scripts/publicar-estudio-mcp.py`: ensaio, depois `--aplicar`. Nega a ferramenta a todos os outros agentes, e só isso.
7. Ligar a Cora (sem o passo 6 a API recusa) e dizer quem usa em `PUT /estudio/acesso`.

- ⚠️ **Gravar o `/etc/hs-estudio.env` a partir do Windows põe CRLF**, e o endereço da ponte fica inválido sem erro à
  vista (`curl` devolve `000`). Confira com `grep -c $'\r'`; teste a ponte da VPS: segredo certo → 400, errado → 404.
- ⚠️ **O ensaio do passo 6 tem de mostrar só `deny +hsos-estudio-cora__*`.** A primeira versão realinhava todas as
  permissões e abriria a emissão de nota aos Guardis.
- **O motor acorda a Cora no fim da análise e do final ou amostra que ela pediu** (`t.avisar`). Exportar pela tela não
  avisa: quem está nela vê o andamento.
- **Modelo da Cora: `deepseek/deepseek-flash`, o único do DeepSeek que lê imagem** (`input: ["text","image"]` em
  `models.providers.deepseek.models`). Com `deepseek-chat` o gateway descarta a imagem do `olhar` sem erro. Para
  conferir, pergunte algo que só o quadro mostra ("que cores você vê?"). Os outros agentes seguem no `deepseek-chat`.
- ⚠️ Modelo novo na config demora a aparecer no `models.list` (catálogo publicado), e o teste de modelo do HS.OS diz
  `nao_registrado`. Quem diz a verdade é `openclaw models list --all --provider deepseek`, na VPS do gateway.

## A tela (entrega 2)
| O quê | Onde |
|---|---|
| Página, detalhe, trilho, lixeira, janelas | `frontend/src/pages/EstudioPage.tsx`, `components/estudio/` |
| Regras sem React (filtro, árvore, dias que faltam) | `lib/estudio-projetos.ts` |
| Envio de vídeo novo, fora do React: sair da página não para o envio | `lib/video/novo-video.ts` |
| API: projetos, pastas, lixeira, exportar, final | `backend/app/routers/estudio.py`, `app/estudio/pastas.py` |

- **Vídeo acima de 100 MB no chat da Cora** (`lib/video/envio-para-estudio.ts`, `use-chat-media.ts`) usa o mesmo envio
  da tela: o texto da mensagem é o recado e só chega à Cora quando a análise começa. Outro agente, ou quem está fora da
  lista: vale o limite comum.
- **Retomar depois de fechar a aba**: o navegador não devolve o arquivo; a pessoa escolhe de novo e nome, tamanho e data
  dizem se é o mesmo. O `localStorage` guarda o projeto, nunca o link (é chave de escrita). O motor recolhe envio parado
  há 1 dia, mesmo com arquivo já completo. A trava `hsos-estudio-envio` (Web Locks) impede duas abas de mandarem o mesmo vídeo.
- ⚠️ **`/link` só lê; para continuar um envio é `POST /projetos/{id}/retomar`**, só do dono e só antes de a análise
  começar. A primeira versão usava o `/link` e o motor respondia 403: os testes passavam porque o servidor falso
  aceitava qualquer chave. O falso agora recusa como o motor.
- ⚠️ **Todo `/upload` leva `n`, o lugar do arquivo no pedido** (`envios.json`). Sem ele, resposta perdida no último
  pedaço criava `a-1.mp4`: 8 GB de novo e o vídeo duas vezes na montagem.
- **Apagar pasta nunca aumenta quem vê** (migração 070): de pasta fechada os vídeos vão para "sem pasta"; com subpasta
  que abriria, o banco recusa.
- **A lista nunca traz o link de edição**: é chave de escrita por vídeo. Exportar passa pela API.
- **O pacote inicial não pode importar a tela** (`estudio-peso.test.ts`). ⚠️ O PWA guarda todo pedaço em segundo plano:
  o do editor (1 MB) está em `globIgnores`.
- Ordem ao publicar: migração, API, front, e o motor da mesma versão (a tela usa `rascunho`, `retomar` e `final`).

## O editor (entrega 3)
- `/estudio/editar/<projeto>` → `pages/EditorDeVideoPage.tsx` (abre) → `components/estudio/editor/EditorDeVideo.tsx` (edita).
  Só no computador. O link do motor é **chave de escrita por 7 dias**: vem de `POST /estudio/projetos/{id}/editar`, fica na
  memória da página, nunca no endereço.
- Gravar, receber mudança dos outros, link vencido: tudo em `hooks/use-projeto-no-motor.ts`. O motor recusa versão velha
  (409) e o hook refaz os ajustes da pessoa por cima da nova. Não grave `projeto.json` por outro caminho.
- Sempre escuro: menu, lista ou janela que abre fora da página leva `ESCURO` (`escuro.ts`); o teste `estudio-catalogo` cobra.
- **Cora ao lado** (`ConversaAoLado.tsx`): a mesma conversa do chat. Cada mensagem digitada começa com
  `[dn.estudio · projeto … · agulha em …]`, contrato com `estudio-video/regras.md`; o chat mostra como etiqueta
  (`lib/estudio-no-chat.ts`). A moldura acende com `estudio-trabalhando` do vídeo aberto ou versão nova dela.
- E2E: `e2e/estudio-editor.spec.ts` com o motor de mentira `e2e/motor-falso.ts`. `RETRATOS_DIR=<pasta>` guarda as telas.
- **Prévia × final**, medido em 24/12/2026 com `e2e/estudio-fidelidade.spec.ts` (usa o motor de verdade; SSIM, meta 0,97):
  legenda 0,978, corte 0,978, efeito 0,977, cor 0,976, transição 0,972 a 0,986. A transição só existe tocando, e uma
  passagem só dá de 0,918 a 0,980 conforme o instante em que a tela pinta: por isso a prova toca até um quadro coincidir.
  Na prévia ela começa no corte, 0,2 s depois do final (veio do original). Rode ao mexer em `lib/video/` ou no player.
- **Vídeo longo** (12 min, 200 trechos), medido com o pacote publicado (`e2e/estudio-medida.spec.ts`): abre em 1,7 s e o
  pior quadro ao arrastar a agulha ficou entre 39 e 63 ms. Foi neste PC, com o motor de mentira: não mede a internet.
- ⚠️ **A chave de escrita (`/a/<venc>.e.<ass>/`) nunca vai para `localStorage`, endereço ou registro**: escreve no vídeo sem
  login por 7 dias. O que precisa ficar guardado (acompanhar exportação) usa o link de leitura, de `linkNovoDe`.
- **Ajuste que o motor não gravou** fica em `hsos-estudio-ajustes:<pessoa>:<vídeo>` neste navegador e volta quando a pessoa
  abre o vídeo de novo nele. Em outro computador, não.

## A marca no vídeo (entrega 4)
- Cor, letra e logo saem de `lib/video/marca-hs.ts`; fundos e agentes, de `identidade-hs.ts`. O vídeo é desenhado pelo motor,
  fora da página: variável CSS do design system não chega lá.
- **Folha para olhar** (o teste não vê letra fina nem texto cortado):
  `node estudio-video/scripts/folha-de-estilos.mjs <pasta> [identidade|estilos|efeitos|animacoes]`. Rode ao mexer em `lib/video/`.

## Presets, Motion e Animações (entrega 4)
- **Presets e modelos da equipe** moram na máquina de vídeo (`presets.json`, `modelos-motion.json`), não no banco: valem para
  todos os vídeos e a Cora aplica pelo id. Salvar e tirar pedem o link de edição.
- **Animações:** 192 oferecidas e 101 de fora, cada uma com o motivo em `estudio-video/cenas-fora.json` (logo de outra
  empresa, exemplo em inglês sem versão nossa, imagem que não vem). A cena só é oferecida com exemplo em
  `cenas-prontas/textos-das-cenas.json`; a que saiu ainda abre em projeto antigo.
- **Mexeu numa cena? Olhe a folha**, em dois momentos: `node estudio-video/scripts/folha-de-cenas.mjs <pasta> [chave ...]` e de
  novo com `MOMENTO=0.4`. Logo alheio desenhado em canvas, texto cortado e branco no branco não dão erro nenhum.
- **Vídeo sem gravação** (`so_motion`): a "Cena pronta" entra com `arranjo: "cheia"` sozinha, porque não há pessoa para a
  moldura. O trecho é reconhecido pelo nome da mídia, `fundo-do-motion.mp4`. As cenas são deitadas: em pé ficam no meio.
- Prova dos dois (só animação e produto): `node --test testes/sem-gravacao.test.mjs`; `SAIDA=<pasta>` guarda os vídeos. 1 min.
- **Ritmo (2.63.1):** entre cenas cheias, folga de até 0,5 s some (`linha-do-tempo.ts`); a última segura até o fim do vídeo e
  a cena cheia começa sem esperar os 0,45 s da moldura. Nasceu do primeiro vídeo da Cora: 1,5 s de tela vazia na troca.
- `operar` devolve `ritmo_das_animacoes` quando a duração corta a animação ou o texto passa muito do exemplo (`cabe.ts`). É
  aviso, não recusa. A régua é o tamanho do texto em `textos-das-cenas.json`: exemplo curto demais ali vira aviso à toa.
- Seis cenas apagam o próprio texto no fim e param antes disso (`PARA_EM`, em `cenas-prontas/index.ts`). Cena nova: olhe a
  folha com `MOMENTO=1`.
- Limite conhecido: em `feature-headline`, destaque de várias palavras no começo da linha faz a primeira sumir. Use uma só.
- `estudio-video/regras.md` é o manual da dn.ia e **a Cora não o recebe**: a ação `regras` fica fora de `ACOES_DA_CORA`; ela lê
  `backend/app/estudio/guias/`.

## Medidas da KVM 2 (23/12/2026)
Vídeo sintético 1080×1920 a 30 qps, legenda e nenhum efeito, teto de 75% da memória, um trabalho por vez.

| | `medium`, 1 min | `medium`, 12 min | `small`, 1 min | `small`, 12 min | Trocar para a KVM 4 se |
|---|---|---|---|---|---|
| Análise | 36 s | 3 min 52 s | 11 s | 1 min 54 s | 12 min passar de 20 min |
| Prévia | 18 s | 3 min 21 s | 18 s | 3 min 24 s | — |
| Final | 47 s | 9 min 12 s | 47 s | 9 min 17 s | 1 min passar de 5 min |
| Pico de memória | 3,4 GB | 2,6 GB | 1,1 GB | 1,4 GB | morrer mesmo com `small` |
| Swap | 0 | 0 | 0 | 0 | — |
| Disco durante o trabalho | 0,5 GB | 5,6 GB | 0,5 GB | 5,5 GB | envio recusado |

Fica no `medium`. **O que estas medidas não provam:** bruto de celular em 4K/HEVC, efeitos, cenas animadas, recorte
da pessoa e fila com várias pessoas pesam mais. Medir de novo na entrega 3, com vídeo real.

Medir (os vídeos de teste ficam em `/var/lib/hs-estudio/medir`):

```bash
ssh hs-video 'cd /opt/hs-estudio && systemd-run --pty -p MemoryMax=75% node/bin/node $PWD/medir.mjs --videos /var/lib/hs-estudio/medir/fala-1min.mp4 --python $PWD/venv/bin/python --trabalho /var/lib/hs-estudio/medir/obra'
```

## Quando falha
- **Falta de memória** mata só a análise ou o render; o serviço segue e o trabalho termina em erro com o motivo
  (provado com teto de 900 MB). Ver: `journalctl -k | grep -i "killed process"`.
- **Registro:** `journalctl -u hs-estudio -n 100`.
- **Reinício da VPS:** serviço, Caddy, firewall e swap voltam sozinhos (13 s). O download das músicas não:
  rodar o instalador de novo completa o que faltar.

## Armadilhas
- Sem voz no trecho, o Whisper **inventa** frase e ela vira legenda; os três programas de `analise/` conferem antes se há voz.
- O ffmpeg 7+ trocou `-filter_complex_script` por `-/filter_complex` (`ffmpeg-opcoes.mjs`). A VPS usa o 6.1.
- Tudo que se baixa tem soma travada (`baixados.txt`, `fontes.json`, `musicas-cc0.json`, `requisitos-python.txt`).
- Testes com ffmpeg, Chrome e Whisper (`estudio-video/testes/`) **não rodam no CI**: rode antes de instalar.
