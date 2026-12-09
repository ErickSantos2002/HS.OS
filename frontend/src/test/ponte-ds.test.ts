/**
 * A ponte do shadcn para os tokens da H&S (Fase 0 do novo visual, 09/12/2026).
 *
 * As variáveis do shadcn ficaram em TRIPLA HSL (`203 73% 38%`) de propósito:
 * ~220 lugares escrevem `hsl(var(--primary) / 0.2)` à mão. Trocar para hex
 * quebraria todos de uma vez, e em silêncio — o navegador só ignora a regra.
 * O gerador lê o colors.css oficial; ninguém digita cor aqui.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { gerarPonte, MAPA } from "../../scripts/ponte-ds.mjs";

const RAIZ = resolve(__dirname, "../..");
const colors = readFileSync(resolve(RAIZ, "src/design-system/tokens/colors.css"), "utf8");
const gerado: string = gerarPonte(colors);

function bloco(css: string, seletor: ":root" | ".dark"): Record<string, string> {
  const ini = css.indexOf(`${seletor} {`);
  const corpo = css.slice(ini, css.indexOf("}", ini));
  return Object.fromEntries([...corpo.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function luminancia(tripla: string): number {
  const [h, s, l] = tripla.replace(/%/g, "").split(/\s+/).map(Number);
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(f(0)) + 0.7152 * lin(f(8)) + 0.0722 * lin(f(4));
}
const contraste = (a: string, b: string) => {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("ponte shadcn → tokens", () => {
  it("a ponte gerada está em dia", () => {
    expect(readFileSync(resolve(RAIZ, "src/styles/ponte-ds.css"), "utf8")).toBe(gerado);
  });

  it("primary no claro é o azul de ação #1A71A8", () => {
    expect(bloco(gerado, ":root").primary).toBe("203 73% 38%");
  });

  it("primary no escuro é o azul claro #47A6E1", () => {
    expect(bloco(gerado, ".dark").primary).toBe("203 72% 58%");
  });

  it("nunca emite hex nem rgb", () => {
    const valores = Object.values({ ...bloco(gerado, ":root"), ...bloco(gerado, ".dark") });
    for (const v of valores) expect(v).not.toMatch(/#|rgb\(/);
  });

  it("token com alfa lança, em vez de virar tripla errada", () => {
    const comAlfa = colors.replace("--action: var(--color-primary-600);", "--action: rgb(1 2 3 / 0.5);");
    expect(comAlfa).not.toBe(colors);
    expect(() => gerarPonte(comAlfa)).toThrow(/alfa/);
  });

  it("toda variável do MAPA aparece nos dois temas", () => {
    for (const tema of [":root", ".dark"] as const) {
      const b = bloco(gerado, tema);
      for (const v of Object.keys(MAPA)) expect(b[v], `${tema} --${v}`).toBeTruthy();
    }
  });

  it("texto apagado sobre o fundo da página passa 4,5:1 no claro", () => {
    const b = bloco(gerado, ":root");
    expect(contraste(b["muted-foreground"], b.card)).toBeGreaterThanOrEqual(4.5);
  });

  // Texto apagado sobre fundo apagado (--text-muted sobre --surface-elevated)
  // dá 4,30:1 no claro: defeito do DS OFICIAL, que não se corrige na cópia.
  for (const tema of [":root", ".dark"] as const) {
    it(`${tema}: apagado sobre apagado passa 4,5:1, ou o defeito está no ORIGEM.md`, () => {
      const b = bloco(gerado, tema);
      if (contraste(b["muted-foreground"], b.muted) >= 4.5) return;
      const origem = readFileSync(resolve(RAIZ, "src/design-system/ORIGEM.md"), "utf8");
      expect(origem).toMatch(/--text-muted.*--surface-elevated/);
    });
  }

  // Revisão final de 09/12: no escuro o --action é azul claro (#47A6E1), feito
  // para texto sobre navy. Branco por cima dava 2,69:1 no botão primário e na
  // bolha da própria mensagem.
  for (const tema of [":root", ".dark"] as const) {
    it(`${tema}: texto sobre o botão primário passa 4,5:1`, () => {
      const b = bloco(gerado, tema);
      expect(contraste(b["primary-foreground"], b.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(b["sidebar-primary-foreground"], b["sidebar-primary"])).toBeGreaterThanOrEqual(4.5);
    });
  }
});
