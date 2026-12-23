import { describe, expect, it } from "vitest";
import { alinharNasGuias } from "@/lib/video/guias";

describe("guias de alinhamento", () => {
  it("gruda o centro do elemento no centro da tela", () => {
    // caixa de 0.2 de largura em x 0.3 (centro 0.4); arrastando +0.095 o centro fica em 0.495 → gruda em 0.5
    const g = alinharNasGuias({ x: 0.3, y: 0.1, w: 0.2, h: 0.1 }, 0.095, 0, []);
    expect(g.dx).toBeCloseTo(0.1, 5);
    expect(g.v).toEqual([0.5]);
  });
  it("gruda a borda na borda de outro elemento (e mostra a linha horizontal)", () => {
    const g = alinharNasGuias({ x: 0.1, y: 0.2, w: 0.2, h: 0.1 }, 0, 0.395, [{ x: 0.6, y: 0.7, w: 0.2, h: 0.1 }]);
    // topo 0.2+0.395 = 0.595 → base do outro em 0.8? não; topo do outro em 0.7: base do arrastado 0.695 → 0.7
    expect(g.dy).toBeCloseTo(0.4, 5);
    expect(g.h).toEqual([0.7]);
  });
  it("longe de tudo, não mexe e não mostra guia", () => {
    const g = alinharNasGuias({ x: 0.1, y: 0.1, w: 0.1, h: 0.1 }, 0.05, 0.05, [{ x: 0.7, y: 0.7, w: 0.1, h: 0.1 }]);
    expect(g).toEqual({ dx: 0.05, dy: 0.05, v: [], h: [] });
  });
});
