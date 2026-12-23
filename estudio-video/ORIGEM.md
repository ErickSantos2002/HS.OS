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
