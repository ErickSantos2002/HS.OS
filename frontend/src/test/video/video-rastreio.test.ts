import { describe, expect, it } from "vitest";
import { pontoDoCorpo, rostoDaTrilha } from "@/lib/video/efeitos";
import { rostoInterpolado } from "@/lib/video/rosto";

// passo 6 (16/10): rastreio — o efeito anda junto com a pessoa
describe("rastreio", () => {
  it("o rosto entre duas amostras é a mistura delas (sem pular)", () => {
    const m = { rostos: [[1, 0.2, 0.2, 0.4, 0.2], [1.2, 0.4, 0.2, 0.4, 0.2]] };
    expect(rostoInterpolado(m, 1.1)!.x).toBeCloseTo(0.3, 6);
    // amostras longe (mais de 1 s) não se misturam: vale a mais perto
    expect(rostoInterpolado({ rostos: [[1, 0.2, 0.2, 0.4, 0.2], [5, 0.6, 0.2, 0.4, 0.2]] }, 1.3)!.x).toBe(0.2);
  });
  it("a trilha do efeito é lida no instante dele", () => {
    const trilha = [[0, 0.2, 0.3, 0.4, 0.2], [0.1, 0.3, 0.3, 0.4, 0.2]];
    expect(rostoDaTrilha(trilha, 0.05)!.x).toBeCloseTo(0.25, 6);
    expect(rostoDaTrilha(trilha, 9)!.x).toBe(0.3);
    expect(rostoDaTrilha(undefined, 0)).toBeNull();
  });
  it("os pontos do corpo saem da caixa do rosto e ficam dentro do quadro (plano fechado)", () => {
    const r = { x: 0.3, y: 0.2, w: 0.4, h: 0.25 };
    expect(pontoDoCorpo(r, "cabeca").y).toBeLessThan(r.y);
    expect(pontoDoCorpo(r, "peito").x).toBeCloseTo(0.5, 6);
    expect(pontoDoCorpo({ x: 0.1, y: 0.2, w: 0.8, h: 0.4 }, "ombro-direito").x).toBe(0.92);
  });
  it("os três efeitos que seguem têm a opção de não seguir (ligada por padrão)", async () => {
    const { RECEITAS } = await import("@/lib/video/efeitos");
    for (const id of ["plaquinhas", "etiqueta-corpo", "cartoes-ligados"]) {
      expect(RECEITAS[id].padrao.segue).toBe("sim");
      expect(RECEITAS[id].campos.some((c) => c.chave === "segue" && c.tipo === "sim_nao")).toBe(true);
    }
  });
});
