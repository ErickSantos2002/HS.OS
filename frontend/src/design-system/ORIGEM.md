# Origem destes arquivos

Cópia fiel do **Health & Safety Design System**, artefato
`0c47de76-844c-4884-a7e3-8763b77e3ead` (https://claude.ai/artifact/2WxS3H5oKV4sbh266TXrMJ),
versão `1796832503-9346`, copiada em 09/12/2026. Os outros seis arquivos são
idênticos, por SHA-256, às cópias do MarketingHS (22/09/2026) e do DataCoreHS
(25/08/2026); o `colors.css` é mais novo que o deles (ver abaixo).

## Regras

Estes arquivos **não se editam aqui**. Mudança de token acontece no design
system oficial e desce por nova cópia — editar localmente foi como a casa
chegou a quatro azuis diferentes. O teste `src/test/design-system-origem.test.ts`
reprova qualquer byte mudado.

As variáveis do shadcn **não** moram aqui: são geradas a partir de
`tokens/colors.css` por `npm run ponte:ds` em `src/styles/ponte-ds.css`.

## Arquivos

| arquivo | sha256 |
|---|---|
| `styles.css` | `1ef6324844aa066488f0d8a015b39e3ca0756c629512fce4e1bd95ca8b93b9b2` |
| `tokens/colors.css` | `94493308fe6fc2008d6da65bafa3699c78d6e68022a82710b09004b2ce0219fb` |
| `tokens/typography.css` | `99d1a02b92b120c78000c0bc016c616680effb3e13b512e914f3f4f578ca916a` |
| `tokens/spacing.css` | `c093b261c6893a893a418cdf64798555326d4586a8adb37cc7eca457fabae420` |
| `tokens/shape.css` | `7bcfbbc585d3ea8c7f689a27eeb3ae13de0c2a9dcc3c6cc0c8f41d440d193f7d` |
| `tokens/motion.css` | `c70d51a982ae0b91bd53ece150d8d16e0e70bef9ca59586541a9a7177228478e` |
| `tokens/base.css` | `bdd047ce432e74b33fa7f752da08cf025419e83ea18485bd947c889c0ac1c221` |

## Histórico

- **09/12/2026 — `--text-muted` do claro: slate-500 → slate-600, no oficial.**
  Sobre `--surface-elevated` dava 4,30:1, abaixo dos 4,5:1 do próprio
  checklist (chips, abas, cabeçalho de tabela). Achado pelo
  `src/test/ponte-ds.test.ts` ao adotar o DS aqui; corrigido no oficial a
  pedido do Erick. MarketingHS e DataCoreHS ainda têm o slate-500 até
  recopiarem.

## Defeitos conhecidos do oficial

Achados no caminho viram pergunta ao Erick e ficam listados aqui — não se
corrige nesta cópia. Nenhum aberto.
