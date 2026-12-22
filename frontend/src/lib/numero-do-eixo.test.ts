import { describe, expect, it } from "vitest";
import { numeroDoEixo } from "./numero-do-eixo";

describe("numeroDoEixo (#2893)", () => {
  // O eixo tem 60 px. Em 09/12/2026 "2.000.000" aparecia como "000.000", ou
  // seja, a escala lida estava errada, e não só feia.
  it("cabe no eixo em qualquer ordem de grandeza", () => {
    const ditos = [0, 950, 250_000, 2_000_000, 134_500_000].map((n) => numeroDoEixo(n).replace(/\s/g, " "));
    expect(ditos).toEqual(["0", "950", "250 mil", "2 mi", "134,5 mi"]);
    expect(Math.max(...ditos.map((d) => d.length))).toBeLessThanOrEqual(8);
  });
});
