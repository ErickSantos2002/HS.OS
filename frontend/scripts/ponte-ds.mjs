#!/usr/bin/env node
/**
 * Ponte do shadcn para os tokens do Design System da H&S.
 *
 * Lê `src/design-system/tokens/colors.css` (cópia fiel do oficial) e escreve
 * `src/styles/ponte-ds.css` com as variáveis do shadcn em TRIPLA HSL — o
 * formato que ~220 `hsl(var(--x) / alfa)` do código já esperam.
 *
 *   npm run ponte:ds
 *
 * Teste: src/test/ponte-ds.test.ts (a ponte commitada tem de bater com esta saída).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** variável do shadcn (sem `--`) → token do DS (sem `--`). Vale para os dois temas. */
export const MAPA = {
  background: "bg-base",
  foreground: "text-body",
  "card-foreground": "text-body",
  "popover-foreground": "text-body",
  "sidebar-foreground": "text-body",
  card: "surface",
  popover: "surface",
  "sidebar-background": "surface",
  secondary: "surface-elevated",
  muted: "surface-elevated",
  accent: "surface-elevated",
  "sidebar-accent": "surface-elevated",
  "agent-indicator-surface": "surface-elevated",
  "secondary-foreground": "text-heading",
  "accent-foreground": "text-heading",
  "sidebar-accent-foreground": "text-heading",
  "muted-foreground": "text-muted",
  primary: "action",
  ring: "action",
  "sidebar-primary": "action",
  "sidebar-ring": "action",
  "agent-indicator-base": "action",
  "primary-foreground": "color-white",
  "sidebar-primary-foreground": "color-white",
  "destructive-foreground": "color-white",
  "success-foreground": "color-white",
  "info-foreground": "color-white",
  "agent-indicator-light": "color-white",
  border: "border-color",
  input: "border-color",
  "sidebar-border": "border-color",
  "agent-indicator-border": "border-color",
  "agent-indicator-surface-border": "border-color",
  destructive: "color-danger-600",
  "chart-5": "color-danger-600",
  success: "color-success-600",
  warning: "color-warning-500",
  "chart-3": "color-warning-500",
  "warning-foreground": "color-slate-900",
  info: "color-info-600",
  "chart-4": "color-info-600",
  "brand-primary": "brand-surface",
  "brand-accent": "brand-surface",
  "chart-1": "brand-surface",
  "agent-accent": "color-success-500",
  "chart-2": "color-success-500",
  "agent-indicator-glow": "color-primary-300",
};

/**
 * Só no escuro: o --action escuro (#47A6E1) é azul claro, feito para texto
 * sobre navy. Branco por cima dava 2,69:1 no botão primário; slate-900, 6,6:1.
 */
export const MAPA_ESCURO = {
  "primary-foreground": "color-slate-900",
  "sidebar-primary-foreground": "color-slate-900",
};

function lerBloco(css, seletor) {
  const ini = css.indexOf(`${seletor} {`);
  if (ini < 0) return {};
  const fim = css.indexOf("\n}", ini);
  const corpo = css.slice(ini, fim).replace(/\/\*[\s\S]*?\*\//g, "");
  return Object.fromEntries(
    [...corpo.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
  );
}

function resolver(nome, vars, visto = new Set()) {
  if (visto.has(nome)) throw new Error(`token em ciclo: --${nome}`);
  const valor = vars[nome];
  if (valor === undefined) throw new Error(`token inexistente: --${nome}`);
  const ref = valor.match(/^var\(--([a-z0-9-]+)\)$/);
  if (ref) return resolver(ref[1], vars, new Set([...visto, nome]));
  return valor;
}

function hexParaHsl(valor, nome) {
  if (/rgb|hsl|\//.test(valor)) throw new Error(`--${nome} tem alfa ou não é hex (${valor}); a ponte só aceita cor opaca`);
  const m = valor.match(/^#([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) throw new Error(`--${nome} não é hex: ${valor}`);
  const h6 = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h6.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

/** @param {string} colorsCss conteúdo de tokens/colors.css @returns {string} o CSS da ponte */
export function gerarPonte(colorsCss) {
  const raiz = lerBloco(colorsCss, ":root");
  const escuro = { ...raiz, ...lerBloco(colorsCss, ".dark") };
  const emitir = (vars, extra = {}) =>
    Object.entries({ ...MAPA, ...extra })
      .map(([v, token]) => `  --${v}: ${hexParaHsl(resolver(token, vars), token)};`)
      .join("\n");
  return [
    "/* Gerado por scripts/ponte-ds.mjs a partir de src/design-system/tokens/colors.css.",
    " * NÃO EDITAR: rode `npm run ponte:ds`. Teste: src/test/ponte-ds.test.ts. */",
    ":root {",
    "  --radius: 0.5rem;",
    emitir(raiz),
    "}",
    ".dark {",
    emitir(escuro, MAPA_ESCURO),
    "}",
    "",
  ].join("\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const css = readFileSync(resolve(raiz, "src/design-system/tokens/colors.css"), "utf8");
  writeFileSync(resolve(raiz, "src/styles/ponte-ds.css"), gerarPonte(css));
  console.log("src/styles/ponte-ds.css atualizado");
}
