/**
 * Cor oficial do agente (PK-45, item 4.4). O que custaria: foto cinza ganhar
 * uma cor qualquer (ruído vira identidade), ou um valor fora do formato
 * chegar ao `--agent-accent` e a bolha perder a borda.
 */
import { describe, expect, it } from "vitest";

import { acentoDaCor, corDominante } from "@/lib/cor-do-agente";

function foto(r: number, g: number, b: number, n = 64, a = 255): number[] {
  return Array.from({ length: n }, () => [r, g, b, a]).flat();
}

describe("corDominante", () => {
  it("foto azul dá matiz azul", () => {
    const cor = corDominante(foto(30, 90, 230))!;
    const h = Number(cor.match(/hsl\((\d+)/)![1]);
    expect(h).toBeGreaterThan(210);
    expect(h).toBeLessThan(235);
  });
  it("foto cinza, preta ou transparente não tem cor", () => {
    expect(corDominante(foto(128, 128, 128))).toBeNull();
    expect(corDominante(foto(5, 5, 10))).toBeNull();
    expect(corDominante(foto(255, 0, 0, 64, 0))).toBeNull();
  });
  it("a cor vencedora é a mais presente, e o fundo escuro não vota", () => {
    const cor = corDominante([...foto(220, 40, 40, 40), ...foto(40, 200, 60, 10), ...foto(10, 10, 10, 200)])!;
    expect(Number(cor.match(/hsl\((\d+)/)![1])).toBeLessThan(15);
  });
});

describe("acentoDaCor", () => {
  it("só aceita o formato gerado", () => {
    expect(acentoDaCor("hsl(200 80% 55%)")).toBe("200 80% 55%");
    expect(acentoDaCor("#ff0000")).toBeNull();
    expect(acentoDaCor(null)).toBeNull();
  });
});
