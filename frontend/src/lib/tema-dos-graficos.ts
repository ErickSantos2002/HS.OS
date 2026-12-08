/*
 * Cores dos gráficos a partir dos tokens do design system (`--chart-1..5`,
 * `--primary`, `--foreground`…), resolvidas para rgb — o ECharts em SVG não
 * entende `var(--x)`. Quem quer outra paleta muda os tokens em `index.css` e
 * todo gráfico, no chat e no artefato, acompanha.
 *
 * Dois modos: "atual" segue o tema do app (chat); "escuro"/"claro" são fixos,
 * porque o artefato tem o fundo dele, não o do app — um painel escuro aberto
 * com o app no claro continua escuro. Para o modo fixo, os valores vêm da
 * folha de estilo (`:root` = claro, `.dark` = escuro), não do elemento.
 */
import { corResolvida } from "@/lib/svg-para-png";
import type { TemaDosGraficos } from "@/lib/graficos";

export type ModoDoTema = "atual" | "escuro" | "claro";

const TOKENS = {
  texto: "--foreground",
  textoSuave: "--muted-foreground",
  borda: "--border",
  fundo: "--card",
  primaria: "--primary",
  agente: "--chart-2",
  positivo: "--chart-positivo",
  atencao: "--chart-atencao",
  critico: "--chart-critico",
  neutro: "--chart-neutro",
} as const;

// Paleta do manual "Luxury Intelligence" (07/09/2026): série = azul, violeta,
// ciano, magenta, gold, cinza; estado = ciano positivo, gold atenção, vermelho
// crítico, cinza neutro. Vermelho nunca entra como série.
const CORES = ["#3D61FF", "#8A5CFF", "#22D9D9", "#FF4FA0", "#D7A74A", "#A6B0C9"];
const SEMANTICAS = { positivo: "#22D9D9", atencao: "#D7A74A", critico: "#E41A11", neutro: "#A6B0C9" };

/*
 * "Luxury Intelligence — Data Visualization Recipe" (v1.0, set/2026): a
 * materialidade do modo escuro é fixada pelo recipe, não pelos tokens do app —
 * página #050A12→#07111F, card #0B1526 a 88–94%, superfície alternativa
 * #101B2F, borda primária #3D61FF a 35–55%, borda neutra #8FA3C7 a 10–18%,
 * texto #F5F7FF / #A8B4CC, glow azul e violeta localizados, Sora. No claro não
 * há recipe: fica o tema do app, sem glow nem gradiente.
 */
export const RECIPE = {
  fundoPagina: "#050A12",
  fundoPaginaFim: "#07111F",
  superficie: "#0B1526",
  superficieAlt: "#101B2F",
  texto: "#F5F7FF",
  textoSuave: "#A8B4CC",
  bordaPrimaria: "rgba(61, 97, 255, 0.45)",
  bordaNeutra: "rgba(143, 163, 199, 0.14)",
  brilhoPrimario: "rgba(61, 97, 255, 0.18)",
  brilhoIA: "rgba(138, 92, 255, 0.16)",
  fonte: "Sora, Inter, system-ui, sans-serif",
} as const;

const LUXO_ESCURO = {
  luxo: true, fundoPagina: RECIPE.fundoPagina, superficie: RECIPE.superficie, superficieAlt: RECIPE.superficieAlt,
  bordaPrimaria: RECIPE.bordaPrimaria, bordaNeutra: RECIPE.bordaNeutra, brilhoPrimario: RECIPE.brilhoPrimario, brilhoIA: RECIPE.brilhoIA,
};
const PADRAO: Record<"escuro" | "claro", TemaDosGraficos> = {
  escuro: { texto: RECIPE.texto, textoSuave: RECIPE.textoSuave, borda: RECIPE.bordaNeutra, fundo: RECIPE.superficie, primaria: "#3D61FF", agente: "#8A5CFF", cores: CORES, ...SEMANTICAS, fonte: RECIPE.fonte, ...LUXO_ESCURO },
  claro: { texto: "#111827", textoSuave: "#5b6270", borda: "#d5d9e2", fundo: "#ffffff", primaria: "#3D61FF", agente: "#8A5CFF", cores: CORES, ...SEMANTICAS, fonte: "Sora, Inter, system-ui, sans-serif",
    luxo: false, fundoPagina: "#ffffff", superficie: "#ffffff", superficieAlt: "rgba(17, 24, 39, 0.04)", bordaPrimaria: "rgba(61, 97, 255, 0.45)", bordaNeutra: "#d5d9e2", brilhoPrimario: "rgba(0,0,0,0)", brilhoIA: "rgba(0,0,0,0)" },
};

const FONTE = "Sora, Inter, system-ui, -apple-system, sans-serif";

/** Lê `--token` das regras `:root` (claro) ou `.dark` (escuro) da folha de estilo. */
function tokensDaFolha(modo: "escuro" | "claro"): Record<string, string> {
  const alvo = modo === "escuro" ? ".dark" : ":root";
  const achados: Record<string, string> = {};
  if (typeof document === "undefined") return achados;
  for (const folha of Array.from(document.styleSheets)) {
    let regras: CSSRuleList;
    try { regras = folha.cssRules; } catch { continue; } // folha de outra origem
    for (const regra of Array.from(regras)) {
      if (!(regra instanceof CSSStyleRule)) continue;
      const seletores = regra.selectorText.split(",").map((s) => s.trim());
      if (!seletores.includes(alvo)) continue;
      for (let i = 0; i < regra.style.length; i++) {
        const nome = regra.style[i];
        if (nome.startsWith("--")) achados[nome] = regra.style.getPropertyValue(nome).trim();
      }
    }
  }
  return achados;
}

function hsl(valor: string | undefined): string | null {
  return valor ? `hsl(${valor})` : null;
}

export function temaDosGraficos(modo: ModoDoTema = "atual"): TemaDosGraficos {
  if (typeof document === "undefined") return PADRAO[modo === "claro" ? "claro" : "escuro"];
  const fonte = getComputedStyle(document.body).fontFamily || FONTE;

  if (modo === "atual") {
    const cor = (token: string, padrao: string) => corResolvida(`hsl(var(${token}))`, padrao);
    const escuro = document.documentElement.classList.contains("dark");
    // Tema escuro do app = modo Luxury Intelligence: superfícies e texto vêm do recipe.
    const luxo = escuro ? LUXO_ESCURO : PADRAO.claro;
    // Tokens primeiro (Brand OS: "reutilize tokens; nada fixo se há token"); o recipe é reserva.
    const bruto = (token: string, padrao: string) => corResolvida(`var(${token})`, padrao);
    const superficie = escuro ? cor(TOKENS.fundo, RECIPE.superficie) : cor(TOKENS.fundo, PADRAO.claro.fundo);
    return {
      texto: cor(TOKENS.texto, escuro ? RECIPE.texto : PADRAO.claro.texto),
      textoSuave: cor(TOKENS.textoSuave, escuro ? RECIPE.textoSuave : PADRAO.claro.textoSuave),
      borda: escuro ? bruto("--lux-border-neutral", RECIPE.bordaNeutra) : cor(TOKENS.borda, PADRAO.claro.borda),
      fundo: superficie,
      luxo: escuro,
      fundoPagina: escuro ? cor("--background", RECIPE.fundoPagina) : luxo.fundoPagina,
      superficie,
      superficieAlt: escuro ? cor("--lux-surface-2", RECIPE.superficieAlt) : luxo.superficieAlt,
      bordaPrimaria: escuro ? bruto("--lux-border-primary", RECIPE.bordaPrimaria) : luxo.bordaPrimaria,
      bordaNeutra: escuro ? bruto("--lux-border-neutral", RECIPE.bordaNeutra) : luxo.bordaNeutra,
      brilhoPrimario: escuro ? bruto("--lux-glow", RECIPE.brilhoPrimario) : luxo.brilhoPrimario,
      brilhoIA: escuro ? bruto("--lux-glow-ia", RECIPE.brilhoIA) : luxo.brilhoIA,
      // HS.OS: a marca manda nos dois temas. O DN.OS fixava o azul dn.ia no
      // escuro; aqui --primary e --chart-N (use-branding) valem sempre, e as
      // constantes do recipe ficam só de reserva.
      primaria: cor(TOKENS.primaria, escuro ? PADRAO.escuro.primaria : PADRAO.claro.primaria),
      agente: cor(TOKENS.agente, escuro ? PADRAO.escuro.agente : PADRAO.claro.agente),
      positivo: cor(TOKENS.positivo, SEMANTICAS.positivo),
      atencao: cor(TOKENS.atencao, SEMANTICAS.atencao),
      critico: cor(TOKENS.critico, SEMANTICAS.critico),
      neutro: cor(TOKENS.neutro, SEMANTICAS.neutro),
      cores: [1, 2, 3, 4, 5, 6].map((i) => cor(`--chart-${i}`, CORES[i - 1])),
      fonte,
    };
  }

  const padrao = PADRAO[modo];
  const tokens = tokensDaFolha(modo);
  if (!Object.keys(tokens).length) return { ...padrao, fonte: modo === "escuro" ? RECIPE.fonte : fonte };
  const cor = (token: string, fallback: string) => { const h = hsl(tokens[token]); return h ? corResolvida(h, fallback) : fallback; };
  // Escuro fixo (artefatos): os MESMOS tokens do chat, lidos da regra `.dark` da
  // folha — senão o artefato sai com as constantes do recipe e diverge do chat.
  const bruto = (token: string, fallback: string) => tokens[token] || fallback;
  const materialidade = modo === "escuro"
    ? { texto: cor(TOKENS.texto, RECIPE.texto), textoSuave: cor(TOKENS.textoSuave, RECIPE.textoSuave), borda: bruto("--lux-border-neutral", RECIPE.bordaNeutra),
        fundo: cor(TOKENS.fundo, RECIPE.superficie), fonte: RECIPE.fonte, luxo: true,
        fundoPagina: cor("--background", RECIPE.fundoPagina), superficie: cor(TOKENS.fundo, RECIPE.superficie), superficieAlt: cor("--lux-surface-2", RECIPE.superficieAlt),
        bordaPrimaria: bruto("--lux-border-primary", RECIPE.bordaPrimaria), bordaNeutra: bruto("--lux-border-neutral", RECIPE.bordaNeutra),
        brilhoPrimario: bruto("--lux-glow", RECIPE.brilhoPrimario), brilhoIA: bruto("--lux-glow-ia", RECIPE.brilhoIA) }
    : { texto: cor(TOKENS.texto, padrao.texto), textoSuave: cor(TOKENS.textoSuave, padrao.textoSuave), borda: cor(TOKENS.borda, padrao.borda), fundo: cor(TOKENS.fundo, padrao.fundo), fonte,
        luxo: false, fundoPagina: padrao.fundoPagina, superficie: padrao.superficie, superficieAlt: padrao.superficieAlt, bordaPrimaria: padrao.bordaPrimaria, bordaNeutra: padrao.bordaNeutra, brilhoPrimario: padrao.brilhoPrimario, brilhoIA: padrao.brilhoIA };
  return {
    ...materialidade,
    primaria: modo === "escuro" ? padrao.primaria : cor(TOKENS.primaria, padrao.primaria),
    agente: modo === "escuro" ? padrao.agente : cor(TOKENS.agente, padrao.agente),
    positivo: cor(TOKENS.positivo, padrao.positivo),
    atencao: cor(TOKENS.atencao, padrao.atencao),
    critico: cor(TOKENS.critico, padrao.critico),
    neutro: cor(TOKENS.neutro, padrao.neutro),
    cores: modo === "escuro" ? [...CORES] : [1, 2, 3, 4, 5, 6].map((i) => cor(`--chart-${i}`, padrao.cores[i - 1])),
  };
}
