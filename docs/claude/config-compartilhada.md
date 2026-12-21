# Config compartilhada entre dois sistemas: quem lê define o significado

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

⚠️ **`MESES_ANALISE` em `tiny.configuracoes` valia `6,7,8` e significava coisas
diferentes nos dois lados.** O painel do DataCoreHS jogava o valor direto no
`new Date(ano, mes, 1)` do JavaScript, que conta mês **a partir de zero**, e
apurava jul/ago/set. A skill `faturamento` usava `extract(month)` do Postgres, que
é **1-based**, e apurava jun/jul/ago. Mesma chave, mesmo valor, **um mês de
diferença** — e ninguém percebeu porque cada lado, sozinho, parecia coerente.

O custo: o briefing da manhã saiu dois dias seguidos com **R$ 787 mil a mais** no
realizado do trimestre e dizendo que faltava **metade** do que faltava de verdade,
na véspera do fechamento. Corrigido em 21/08/2026 — o valor virou `7,8,9` e o
`DashboardContext.tsx` passou a fazer `mes - 1`, com filtro `1..12` para
`10,11,12` não virar janeiro de 2027 em silêncio.

✅ **Em 01/10/2026 a chave foi aposentada.** No lugar dela entrou
`TRIMESTRE_APURACAO`: `auto` (o trimestre do calendário em que hoje está) ou
`AAAA-TN` (fixado, e pode ser de outro ano). Com ano e número de trimestre no
valor não sobra mês para uma ponta contar a partir de zero e a outra de um — o
defeito some por construção, não por disciplina. A skill `faturamento` lê a
chave nova e trata a ausência como `auto`, igual ao painel. Spec do lado de lá:
`~/github/DataCore/docs/superpowers/specs/2026-10-01-configuracoes-design.md`.

**A lição de método, que é maior que o bug:** a skill mandava conferir a régua
contra janeiro de 2026, e a conferência **passava** — porque valida a soma de
vendas e serviços num mês fechado, e passa igual com o trimestre recortado errado.
Um número errado sobreviveu a **três** conferências com ✅ por isso. Âncora de
verificação só serve se exercitar exatamente o que pode estar errado; conferir
outra coisa e dar certo é pior que não conferir, porque dá confiança.

⚠️ **Régua de negócio da HS mora em `~/projetos`, e o sistema de origem é a
autoridade.** Ao divergir, o número do painel manda — foi ele que apontou o erro
aqui. Não invente régua: `~/projetos/relatorios-hsgrowth/`,
`~/projetos/extracao-consultoria/DESIGN.md` e o repo do sistema em questão.
