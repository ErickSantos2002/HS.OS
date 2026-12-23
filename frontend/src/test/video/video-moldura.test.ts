import { describe, expect, it } from "vitest";
import { aplicar } from "@/lib/video/operacoes";
import { expressaoDaJanela, janelaDoVideo, progressoDaJanela, videosDaOutraMetade } from "@/lib/video/efeitos";
import { AGORA, rockV2 } from "./fixtures/video-rock";

/** Avalia a expressão do ffmpeg no instante t (só o que ela usa: if, between, gte, lt, clip, pow, max). */
function avaliar(expr: string, t: number): number {
  const js = expr.replace(/\bt\b/g, String(t)).replace(/\bif\(/g, "se(").replace(/\bbetween\(/g, "entre(").replace(/\bclip\(/g, "corta(").replace(/\bpow\(/g, "Math.pow(").replace(/\bmax\(/g, "Math.max(");
  return new Function("se", "entre", "corta", "gte", "lt", `return ${js}`)((c: number, a: number, b: number) => (c ? a : b), (x: number, a: number, b: number) => (x >= a && x <= b ? 1 : 0),
    (x: number, a: number, b: number) => Math.max(a, Math.min(b, x)), (a: number, b: number) => (a >= b ? 1 : 0), (a: number, b: number) => (a < b ? 1 : 0));
}

describe("molduras e mídias dos efeitos (2ª leva)", () => {
  it("adicionar mídia entra no histórico, ganha id novo e pode ser desfeita", () => {
    const { p } = rockV2();
    const r = aplicar(p, { tipo: "adicionar_midia", midia: { arquivo: "print.png", tipo: "imagem", duracao: 0 } }, "rodrigo", AGORA);
    expect(r.criado).toMatch(/^m\d+$/);
    expect(r.projeto.midias.find((m) => m.id === r.criado)?.arquivo).toBe("print.png");
    expect(() => aplicar(r.projeto, { tipo: "adicionar_midia", midia: { arquivo: "print.png", tipo: "imagem", duracao: 0 } }, "rodrigo", AGORA)).toThrow(/já está/);
    const d = aplicar(r.projeto, { tipo: "desfazer", passo: r.passo.id }, "rodrigo", AGORA);
    expect(d.projeto.midias.some((m) => m.id === r.criado)).toBe(false);
  });

  it("a janela do vídeo é a mesma conta no editor e na expressão do motor", () => {
    const efeitos = [
      { id: "e1", receita: "moldura", inicio: 1, fim: 5.5, parametros: { x: 0.7, y: 0.68, foco: 0.4 } },
      { id: "e2", receita: "tela-dividida", inicio: 7, fim: 11, parametros: { lado: "cima" } },
    ];
    const ex = expressaoDaJanela(efeitos)!;
    for (const t of [0.5, 1.2, 2, 3.5, 5.3, 6, 7.3, 9, 10.8]) {
      const j = janelaDoVideo(efeitos, t) ?? { s: 1, x: 0, y: 0 };
      expect(avaliar(ex.s, t)).toBeCloseTo(j.s, 3);
      expect(avaliar(ex.x, t)).toBeCloseTo(j.x, 3);
      expect(avaliar(ex.y, t)).toBeCloseTo(j.y, 3);
    }
    // no meio da moldura: janela de metade do quadro, vídeo inteiro nela
    const meio = janelaDoVideo(efeitos, 3)!;
    expect(meio.s).toBeCloseTo(0.5, 6); expect(meio.x).toBeCloseTo(0.45, 6); expect(meio.y).toBeCloseTo(0.43, 6);
    expect(progressoDaJanela(0, 4)).toBe(0);
  });

  it("dois quadros emendados (estilo aula): a pessoa fica na moldura entre eles, no editor e no motor", () => {
    const efeitos = [
      { id: "a", receita: "moldura-cartoes", inicio: 1, fim: 5, parametros: { arranjo: "direita", _emenda_fim: true } },
      { id: "b", receita: "moldura-cartoes", inicio: 5, fim: 9, parametros: { arranjo: "direita", _emenda_inicio: true } },
    ];
    const ex = expressaoDaJanela(efeitos)!;
    for (const t of [0.5, 1.2, 4.7, 4.99, 5, 5.01, 5.3, 8.7, 9.2]) {
      const j = janelaDoVideo(efeitos, t) ?? { s: 1, x: 0, y: 0 };
      expect(avaliar(ex.s, t)).toBeCloseTo(j.s, 3);
      expect(avaliar(ex.x, t)).toBeCloseTo(j.x, 3);
      expect(avaliar(ex.y, t)).toBeCloseTo(j.y, 3);
    }
    // na emenda a janela não se mexe: mesmo tamanho antes, na troca e depois
    const s = [4.7, 5, 5.3].map((t) => janelaDoVideo(efeitos, t)!.s);
    expect(s[0]).toBeCloseTo(0.82, 6); expect(s[1]).toBeCloseTo(0.82, 6); expect(s[2]).toBeCloseTo(0.82, 6);
    expect(progressoDaJanela(0, 4, { inicio: true })).toBe(1);
  });

  it("tela dividida com vídeo na outra metade vira entrada extra; com imagem, não", () => {
    const midias = { m1: { tipo: "video" }, m2: { tipo: "imagem" } };
    const efeitos = [
      { id: "a", receita: "tela-dividida", inicio: 0, fim: 4, parametros: { midia: "m1", inicio_midia: 12 } },
      { id: "b", receita: "tela-dividida", inicio: 5, fim: 8, parametros: { midia: "m2" } },
    ];
    const v = videosDaOutraMetade(efeitos, midias);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ midia: "m1", inicio_midia: 12, janela: { x: 0, y: 0, w: 1, h: 0.5 } });
  });
});
