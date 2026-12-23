#!/usr/bin/env node
/**
 * Guarda visual: conta cor escrita fora de token em src/, por pasta.
 * Só mede (não reprova o build) — cada área migrada para o Design System da
 * H&S tem de baixar o número. Ponto de partida registrado no CLAUDE.md.
 *
 *   npm run guarda:visual
 *
 * Teste: src/test/guarda-visual.test.ts.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Caminhos relativos a src/ onde cor literal é permitida (Decisão 6 da spec). */
export const EXCECOES = [
  "design-system/",
  "styles/ponte-ds.css",
  "components/LiveArtifactViewer.tsx",
  "pages/PublicArtifactPage.tsx",
  "pages/PublicLiveArtifactPage.tsx",
  "pages/WikiHtmlPreviewPage.tsx",
  "lib/live-artifacts-context.ts",
  "lib/tema-dos-graficos.ts",
  "lib/cor-do-agente.ts",
  // Cor que é DADO ou peça que sai do sistema, não aparência de tela (Fase 2):
  "lib/capacidade.ts", // uma cor por assunto
  "lib/estudio-projetos.ts", // cor que a pessoa escolhe para a pasta
  "celular/formato.ts", // cor do avatar por pessoa
  "celular/Bolha.tsx", // cor por tipo de arquivo
  "celular/Folhas.tsx", // cor por ação do menu de anexo
  "components/wiki/CreateSpaceDialog.tsx", // cor que a pessoa escolhe
  "components/wiki/mediaActions.ts", // janela avulsa, fora do app
  "hooks/use-wiki-spaces.ts",
  "hooks/use-branding.ts",
  "pages/TeamsPage.tsx", // cor do time
  "components/organograma/Organograma.tsx", // folha clara que se baixa em imagem
  "pages/DocumentationPage.tsx", // PDF
  "lib/artifact-export.ts", // PDF
  "lib/artifact-extractor.ts", // página gerada por agente
  "lib/design-system-yaml.ts", // texto, não estilo
  "lib/dnos-documentation-yaml.ts",
  "lib/chat-sender.ts",
  "test/",
];

const PALETAS =
  "red|green|blue|amber|yellow|emerald|violet|purple|orange|sky|rose|zinc|slate|gray|indigo|teal|cyan|pink|lime|fuchsia|neutral|stone";
const PREFIXOS = "bg|text|border|from|to|via|ring|fill|stroke|outline|decoration|divide|shadow";
const HEX = /(?<=^|[\s"'`(:,])#(?!\d{4}(?!\w))(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])/g;
const TAILWIND = new RegExp(`(?<![\\w-])(?:${PREFIXOS})-(?:${PALETAS})-\\d{2,3}(?![\\w-])`, "g");

/** @param {string} texto @returns {number} quantas cores fora de token */
export function contarCores(texto) {
  return (texto.match(HEX)?.length ?? 0) + (texto.match(TAILWIND)?.length ?? 0);
}

function* arquivos(dir) {
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) yield* arquivos(p);
    else if (/\.(tsx?|css)$/.test(nome)) yield p;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const src = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
  const porPasta = new Map();
  for (const p of arquivos(src)) {
    const rel = relative(src, p).replaceAll("\\", "/"); // no Windows vem com barra invertida
    if (EXCECOES.some((e) => rel === e || rel.startsWith(e))) continue;
    const n = contarCores(readFileSync(p, "utf8"));
    if (!n) continue;
    const pasta = rel.includes("/") ? rel.split("/").slice(0, rel.startsWith("components/") ? 2 : 1).join("/") : ".";
    porPasta.set(pasta, (porPasta.get(pasta) ?? 0) + n);
  }
  const linhas = [...porPasta].sort((a, b) => b[1] - a[1]);
  for (const [pasta, n] of linhas) console.log(`${String(n).padStart(5)}  ${pasta}`);
  console.log(`${String(linhas.reduce((t, [, n]) => t + n, 0)).padStart(5)}  TOTAL`);
}
