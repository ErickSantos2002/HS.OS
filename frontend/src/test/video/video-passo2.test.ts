import { describe, expect, it } from "vitest";
import { centroDoZoom, expressaoDeZoom, expressaoDoCentroDoZoom, zoomDosEfeitos, type EfeitoParaDesenhar } from "@/lib/video/efeitos";
import { sonsAutomaticos } from "@/lib/video/sons";

// passo 2 (16/10): zoom em volta do rosto, aproximação lenta e som em cada cartão/plaquinha
const rosto = { x: 0.6, y: 0.2, w: 0.2, h: 0.2 };
const ef = (receita: string, inicio: number, fim: number, parametros: Record<string, unknown> = {}): EfeitoParaDesenhar => ({ id: `${receita}-${inicio}`, receita, inicio, fim, parametros });
/** Avalia a expressão do ffmpeg em t (só as funções que usamos). */
function avaliar(expr: string, t: number): number {
  const js = expr.replace(/\bPI\b/g, "Math.PI").replace(/\bsin\(/g, "Math.sin(").replace(/\bpow\(/g, "Math.pow(").replace(/\bmax\(/g, "Math.max(")
    .replace(/\bif\(/g, "_if(").replace(/\bbetween\(/g, "_bt(").replace(/\bgte\(/g, "_gte(").replace(/\blt\(/g, "_lt(").replace(/\bclip\(/g, "_clip(");
  return new Function("t", "_if", "_bt", "_gte", "_lt", "_clip", `return ${js};`)(t, (c: number, a: number, b: number) => (c ? a : b),
    (x: number, a: number, b: number) => +(x >= a && x <= b), (a: number, b: number) => +(a >= b), (a: number, b: number) => +(a < b),
    (x: number, a: number, b: number) => Math.max(a, Math.min(b, x)));
}

describe("zoom no rosto", () => {
  it("o zoom cresce em volta do rosto (entre os olhos), e do meio quando pedido ou sem rosto", () => {
    const c = centroDoZoom([ef("zoom-seco", 1, 3, { rosto })], 2);
    expect(c.x).toBeCloseTo(0.7, 6); expect(c.y).toBeCloseTo(0.29, 6);
    expect(centroDoZoom([ef("zoom-seco", 1, 3, { rosto, centro: "meio" })], 2)).toEqual({ x: 0.5, y: 0.5 });
    expect(centroDoZoom([ef("zoom-seco", 1, 3)], 2)).toEqual({ x: 0.5, y: 0.5 });
    expect(centroDoZoom([ef("zoom-seco", 1, 3, { rosto })], 4)).toEqual({ x: 0.5, y: 0.5 });
  });
  it("o motor corta no mesmo ponto que a prévia", () => {
    const efs = [ef("zoom-impacto", 1, 2, { rosto }), ef("aproximacao", 3, 7, { rosto: { x: 0.1, y: 0.3, w: 0.2, h: 0.2 } })];
    const c = expressaoDoCentroDoZoom(efs);
    for (const t of [0.5, 1.5, 3.2, 6.9, 8]) {
      expect(avaliar(c.x, t)).toBeCloseTo(centroDoZoom(efs, t).x, 4);
      expect(avaliar(c.y, t)).toBeCloseTo(centroDoZoom(efs, t).y, 4);
    }
  });
  it("aproximação lenta vai chegando até a força no fim, igual na prévia e no motor", () => {
    const efs = [ef("aproximacao", 2, 6, { forca: 0.2 })];
    const z = expressaoDeZoom(efs)!;
    for (const t of [1, 2, 3, 4, 5.9, 6.5]) expect(avaliar(z, t)).toBeCloseTo(zoomDosEfeitos(efs, t), 3);
    expect(zoomDosEfeitos(efs, 4)).toBeCloseTo(1.1, 3);
    expect(zoomDosEfeitos(efs, 5.99)).toBeGreaterThan(1.199);
  });
});

describe("som por item", () => {
  it("cada cartão da pilha e cada plaquinha ganham o som quando são ditos", () => {
    const linha = { efeitos: [ef("pilha-cartoes", 1, 5, { cartoes: "a | b | c", tempos: [0.5, 1.5, 2.5] }), ef("plaquinhas", 6, 9, { rotulos: "x | y", tempos: [0.4, 1.4] })], pedacos: [] };
    const sons = sonsAutomaticos(linha as never).map((s) => [s.som, s.t]);
    expect(sons).toEqual([["madeira", 1.5], ["madeira", 2.5], ["madeira", 3.5], ["pop", 6.3], ["pop", 7.3]]);
  });
});
