# Catálogo de animações (Remocn, MIT)

Código do [Remocn](https://github.com/Remocn/remocn) no commit `f6aee74` (licença MIT, em `LICENSE`), copiado por
`~/dev/remocn-amostras/vendorizar.mjs` com os imports reescritos para o motor do dn.estudio:

- `remotion` → `../remotion.ts` (o nosso motor-de-cena, escrito do zero);
- `@remotion/paths`, `@remotion/transitions`, `@remotion/captions` → `tracados.ts`, `transicoes.ts`, `legendas.ts`;
- `@remotion/google-fonts/<Família>` → `../fontes/<Família>.ts` (Inter, Space Mono ou DM Serif Display);
- `@/…` → o caminho relativo da cópia.

Não editar à mão: rode o script de novo. Só entram as 293 animações da fase 1 (cenas, interface e ícones) que o
Rodrigo escolheu em 28/11. Mudanças: textos fixos do agente em português (`agent-run`).

`../index.ts` usa direto daqui as três primeiras cenas prontas (`centered-word-build`, `animated-bar-chart`,
`agent-run`). Até 05/12 elas tinham uma segunda cópia em `../remocn/` (a 1ª leva, 26/11), com o mesmo código; a
cópia saiu e ficou só esta (conferido quadro a quadro: o desenho é idêntico, com "Pensando"/"Pensou por Ns").
