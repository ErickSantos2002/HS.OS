/**
 * Guarda visual (Fase 0, 09/12/2026): conta cor escrita fora de token. Só
 * mede — o número de partida vai no CLAUDE.md e cada área migrada o baixa.
 */
import { describe, expect, it } from "vitest";
import { contarCores, EXCECOES } from "../../scripts/guarda-visual.mjs";

describe("guarda visual", () => {
  it("conta hexadecimal", () => expect(contarCores('a = "#1a71a8"; b: #fff;')).toBe(2));
  it("conta paleta crua do Tailwind", () => expect(contarCores('className="bg-red-500 text-slate-400"')).toBe(2));
  it("conta com variante e alfa", () => expect(contarCores('"hover:bg-emerald-500/10 dark:text-sky-300"')).toBe(2));
  it("não conta token", () => expect(contarCores('className="bg-primary text-muted-foreground"')).toBe(0));
  it("não conta variável", () => expect(contarCores("color: hsl(var(--primary));")).toBe(0));
  it("não conta âncora nem id", () => expect(contarCores('href="#secao-123" id=#abc1')).toBe(0));
  it("não conta número de cartão do TaskHS", () => expect(contarCores("// lote (PK-51, #2832) e (#2997)")).toBe(0));
  it("isenta conteúdo de agente e gráficos", () => {
    expect(EXCECOES).toContain("components/LiveArtifactViewer.tsx");
    expect(EXCECOES).toContain("design-system/");
  });
});
