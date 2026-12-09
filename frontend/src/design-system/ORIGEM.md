# Origem destes arquivos

Cópia fiel do **Health & Safety Design System**, artefato
`0c47de76-844c-4884-a7e3-8763b77e3ead` (https://claude.ai/artifact/2WxS3H5oKV4sbh266TXrMJ),
versão `1796299437-945b`, copiada em 09/12/2026. Idênticos, por SHA-256, às
cópias do MarketingHS (22/09/2026) e do DataCoreHS (25/08/2026).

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
| `tokens/colors.css` | `63d960841590a2cb4df3819e2cb4a55439c893578abfe68c00927a7aba0f307d` |
| `tokens/typography.css` | `99d1a02b92b120c78000c0bc016c616680effb3e13b512e914f3f4f578ca916a` |
| `tokens/spacing.css` | `c093b261c6893a893a418cdf64798555326d4586a8adb37cc7eca457fabae420` |
| `tokens/shape.css` | `7bcfbbc585d3ea8c7f689a27eeb3ae13de0c2a9dcc3c6cc0c8f41d440d193f7d` |
| `tokens/motion.css` | `c70d51a982ae0b91bd53ece150d8d16e0e70bef9ca59586541a9a7177228478e` |
| `tokens/base.css` | `bdd047ce432e74b33fa7f752da08cf025419e83ea18485bd947c889c0ac1c221` |

## Defeitos conhecidos do oficial

Achados no caminho viram pergunta ao Erick e ficam listados aqui — não se
corrige nesta cópia.

- **Contraste de `--text-muted` sobre `--surface-elevated` no claro: 4,30:1**
  (`#64748b` sobre `#f1f5f9`), abaixo dos 4,5:1 do próprio checklist. Sobre
  `--surface` (branco) passa (4,76:1). No HS.OS isso aparece onde o shadcn usa
  `text-muted-foreground` sobre `bg-muted` (chips, abas, células de cabeçalho).
  Achado em 09/12/2026 pelo `src/test/ponte-ds.test.ts`; o MarketingHS já
  registrava o mesmo defeito. **Pergunta ao Erick:** subir a correção para o
  oficial (escurecer `--text-muted` para `slate-600`)?
