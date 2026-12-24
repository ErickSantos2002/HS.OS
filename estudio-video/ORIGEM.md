# De onde veio este código

Estúdio de vídeo do DN.OS (dn.estudio), pacote **1.1.1**, versão `2026.12.11-6ac9adb`, trazido para o
HS.OS em 23/12/2026 (TaskHS #2801). Desenho: `docs/superpowers/specs/2026-12-23-hs-estudio-design.md`.

## De → para
| No DN.OS | Aqui |
|---|---|
| `vps/estudio-video/` | `estudio-video/` |
| `src/lib/video/` | `frontend/src/lib/video/` |
| `src/lib/estudio-cartao.ts` | `frontend/src/lib/estudio-cartao.ts` |
| `src/test/video-*.test.ts` e afins | `frontend/src/test/video/` |
| `scripts/build-video-lib.mjs` (não veio no pacote) | `estudio-video/scripts/empacotar-motor.mjs`, escrito por nós |

Ficam para a entrega que os usa, porque falam com o Supabase deles: `envio-para-estudio.ts`,
`estudio-renovar.ts`, `estudio-resumo.ts`, a tela e a função `estudio-projetos`.

## Diferenças em relação ao original
Toda mudança entra aqui; é o que permite comparar com um pacote futuro.

| Arquivo | O quê | Por quê |
|---|---|---|
| `instalar.sh` | Não trazido | Nunca roda nas VPS da HS; o nosso é `instalar-hs.sh` |
| `frontend/src/lib/video/efeitos.ts` | `let fx` virou `const` | Regra do nosso lint; mesmo comportamento |
| `motor.mjs` | `file://` montado com `pathToFileURL` | No Windows as fontes não abriam, e os testes rodam aqui |
| `motor.mjs`, `ffmpeg-opcoes.mjs` | A opção do grafo de filtros segue a versão do ffmpeg | A que eles usam saiu do ffmpeg novo |
| `analise/{analisar,examinar,retranscrever}.py` | Não transcreve onde não há voz; o `analisar` aceita vídeo sem trilha de som | Sem voz, inventava legenda ("dn .ia") |
| `servico.mjs`, `analise/*.py` | Termos padrão da transcrição: "Health & Safety" no lugar da marca deles | Orienta como o nome é escrito |
| `servico.mjs` | Ouve só em `127.0.0.1` (era `0.0.0.0`) | Quem atende de fora é o Caddy, com HTTPS |
| `servico.mjs` | Ação `rascunho`: a API abre o projeto com o endereço que ela escolheu. O link `novo` segue no motor, mas não chega à tela | Pelo original o projeto nascia sem dono |
| `estudio-projetos` (função deles) | Virou `backend/app/routers/estudio.py` e `app/estudio/pastas.py`. A linha do projeto fica no banco enquanto ele está na lixeira | Vídeo sem pasta é só do dono, também na lixeira |
| `copia-de-seguranca.mjs`, `restaurar.mjs` | Novos. O `servico.mjs` manda o final assim que ele fica pronto, a limpeza de 14 dias só apaga final que já está na cópia, e a ação `final` diz de onde baixar | No original nada saía da máquina |
| `instalar-musicas-cc0.mjs`, `musicas-cc0.json` | Soma SHA-256 de cada faixa, conferida | Nenhum download sem conferir |
| `baixar-fontes.mjs`, `fontes.json` | Novos, no lugar do `baixar` do instalador deles | Commit travado e soma conferida |
| `lib/video.mjs`, `lib/camadas.js` | Gerados por nós | O `video.mjs` sai igual ao original. O `camadas.js` traz `adiantar` (monta o próximo efeito na folga), que já estava no fonte deles mas não no arquivo que empacotaram |
| `frontend/src/test/video/` | Caminhos, e o nome de uma pessoa da transcrição virou "Fulana" | Repositório público |
| `EstudioVideoPage.tsx` (deles) | Virou `components/estudio/editor/EditorDeVideo.tsx`, `pages/EditorDeVideoPage.tsx` e o hook `use-projeto-no-motor.ts` | Gravar e receber mudança de outra pessoa precisa de teste próprio |
| `PlayerDoProjeto.tsx`, `cor.ts`, `presets.ts` | A prévia usa a cor de cada trecho, a vinheta com a conta do ffmpeg e todos os pesos das fontes variáveis; parada, mostra o quadro que começa no ponto | A comparação com o vídeo final (`e2e/estudio-fidelidade.spec.ts`) mostrou as quatro diferenças |
| `PlayerDoProjeto.tsx` | Tempo nunca anda para trás no primeiro quadro; `AbortError` do `play()` não para a prévia | Espaço com o vídeo ainda carregando era ignorado |
| `EditorDeVideo.tsx` | As setas andam por número de quadro, não por milésimos | Perdia um quadro a cada poucos segundos |
| `LinhaDoTempoDoProjeto.tsx` | O cursor de arrastar a agulha vem de uma capa transparente | A regra em `body *` engasgava o clique em vídeo longo (122 → 45 ms) |
| `EditorDeVideo.tsx` | Narração que não subiu fica na tela para tentar de novo ou baixar; sair solta o microfone; dois cliques abrem uma gravação só | A gravação se perdia se a máquina de vídeo não respondesse |
| `reaplicar.ts`, `use-projeto-de-video.ts` | O marcado troca de id junto com o item; o passo é reconhecido também pelo resumo | Depois de juntar versões, Delete apagava o item de outra pessoa; dois ajustes no mesmo milésimo viravam um |
| `estudio-ajustes-guardados.ts` (novo) | Ajuste que não gravou fica no navegador, por pessoa e vídeo, e volta na próxima abertura | Sair com a máquina de vídeo fora perdia o trabalho |
| `vigia-de-exportacoes.ts` | Guarda só o link de leitura e é apagado ao sair da conta | Guardava no navegador a chave que escreve no vídeo sem login |
| `servico.mjs` (`ler`, `operar`) | O `ler` traz aproximação, velocidade e transição do trecho; o `operar` devolve o antes e o depois do trecho (`voce_mudou_agora`); passo feito e desfeito não conta como "mexeram depois de você" | No primeiro uso, a Cora disse que não havia zoom e pediu confirmação por um corte já desfeito |
| `servico.mjs` (`operar`, cartão da montagem) | O `operar` devolve a fala que saiu (`fala_que_saiu`) e o cartão avisa a frase do meio que ficou de fora; cena vazia não aparece | A Cora tirou um trecho para pôr a foto no lugar e a frase foi junto, sem ninguém ser avisado |
| `servico.mjs` (cartões) | Não levam o link do editor | Era chave de escrita por 7 dias guardada no histórico do chat; a tela pede a dela à API |
| `servico.mjs` (arquivo com defeito, nome com acento) | Motivo em português no lugar da saída do ffprobe; "vídeo" vira "video", não "v-deo" | A pessoa não reconhecia o arquivo nem o problema |
| `efeitos.ts` (título, gráfico, convite) | O tamanho respeita também a altura do quadro (`testes/quadro.test.mjs`) | O original só olha a largura: em 16:9 a última linha do título saía cortada |
| `servico.mjs` (`abrir_edicao`) | Não entrega a chave enquanto o vídeo está sendo enviado | A mesma chave envia arquivo e começa a análise, e isso é de quem criou |
| Editor: abrir | Endereço `/estudio/editar/<projeto>`; o link do motor é pedido à API a cada abertura e de novo no 403. No original o link ia na barra de endereço | O link escreve no vídeo sem login por 7 dias |
| Editor: looks da equipe | Pela API (`/estudio/looks`) no lugar do Supabase | Login e banco são os do HS.OS |
| Editor: conversa | A do nosso chat (`ConversaAoLado.tsx`), só com a Cora e sem voz. Botão de cartão vai sem a linha de contexto | A linha diz à Cora para não mandar cartão, e a aprovação precisa do próximo |
| Editor: mensagem sem gravar | Se o vídeo não gravou, a mensagem não sai e fica no campo | Ela editaria a versão velha |
| Marca (entrega 4) | Cor, letra e logo da H&S saem de `marca-hs.ts`; `identidade-dnia` → `identidade-hs`, com 6 fundos nossos; ids `dnia-*` → `hs-*` (o antigo abre projeto salvo e não aparece em lista). Look do estilo "Você embaixo" `dnia` → `natural` | Marca de outra empresa |
| Agentes (entrega 4) | Os da H&S, pela inicial na cor de cada um (`AGENTES`); saíram os 9 retratos embutidos e o endereço `/minds/` | Eram personagens deles, e o endereço não existe aqui (imagem quebrada) |
| Exemplos (entrega 4) | De segurança do trabalho, sem cliente real | Os deles vendiam agente de IA |
| `motion.ts` (letra) | Cena sem kit usa a letra da H&S; no lugar da Archivo Black, peso 800; o texto é medido de novo depois da troca | A Archivo Black só existe com peso 400: trocada, o título ficava fino |
| Cenas prontas: catálogo | 192 de 293 oferecidas, com exemplos em português (`textos-das-cenas.json`); as 101 de fora estão em `cenas-fora.json`, com o motivo | Logo de outra empresa, texto em inglês ou cena que sai vazia |
| Cenas prontas: código da Remocn | Número no padrão brasileiro (`en-US` → `pt-BR`, milhar com ponto), sem `$` na `waterfall-chart`; o resto é igual | O número saía no formato americano |
| Cenas prontas: falha | Cena com erro some e avisa no console (`CenaSegura`) | Derrubava o vídeo inteiro |
| Cena pronta: `arranjo: "cheia"` (novo) | A animação sozinha no quadro; é o padrão em vídeo sem gravação | No original sobra uma moldura vazia, sem pessoa |
| Cena cheia: ritmo (2.63.1) | Sem a espera de 0,45 s, emenda com folga de até 0,5 s e segura até o fim; seis cenas param antes de apagar o texto (`PARA_EM`); aviso de tempo e texto em `operar` (`cabe.ts`) | Sobrava tela vazia entre as cenas e no fim |
| Presets da equipe | Pelo hook do editor (`pedir`/`acionar`), sem a casa "dn.ia" | O link do motor aqui vence e é renovado pelo hook |
| Editor: fora | B-roll, Biblioteca da marca e enviar música (6), abas de vários vídeos, tema claro, baixar o `.json`, "Salvar como" do aplicativo deles, gravação de diagnóstico | Combinado no desenho, ou só existe no produto deles |

## Como comparar com um pacote novo
```bash
python scripts/extrair-estudio-dnos.py --pacote <pacote-dnos> --destino <pasta vazia> src/lib/video/ vps/estudio-video/
diff -r <pasta>/src/lib/video frontend/src/lib/video
```
O extrator só lê. Nunca rode script do pacote.

## Empacotar o motor
Mexeu em `frontend/src/lib/video`: `npm run motor:empacotar` (em `frontend/`) e commitar `lib/`. O teste
`estudio-motor-empacotado.test.ts` reprova quem esquecer. `opentype.js` fica travado em 2.0.0, a versão do
original: ela desenha letra dentro do vídeo.

## Licenças
- **Código do dn.estudio: o pacote não traz licença.** Usar e deixar público foi decisão do Erick
  (23/12/2026), avisado disso.
- Cenas prontas: Remocn, MIT (`frontend/src/lib/video/cenas-prontas/catalogo/LICENSE`). O Remotion verdadeiro
  **não** entra: a licença dele é paga para empresa. Quem roda as cenas é `motor-de-cena.ts`.
- Sons: Kenney, CC0 (`sons/LICENCA-KENNEY.txt`). Músicas: CC0, baixadas na instalação (`musicas-cc0.json`).
- Fontes: Google Fonts, OFL, baixadas na instalação.
