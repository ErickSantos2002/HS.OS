import { describe, expect, it } from "vitest";
import { ajustarArea, bordasComTexto, conteudoUtil, type ImagemCinza } from "@/lib/video/ajuste-de-area";

/** Tela clara 400×200 com "linhas de texto" (traços pretos alternados, como letras) nos retângulos dados (px). */
function tela(textos: [number, number, number, number][], preto: { esquerda?: number; direita?: number } = {}): ImagemCinza {
  const w = 400, h = 200, px = new Uint8Array(w * h).fill(240);
  for (const [x0, y0, x1, y1] of textos) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if ((x + y) % 3 === 0) px[y * w + x] = 30;
  for (let x = 0; x < (preto.esquerda ?? 0); x++) for (let y = 0; y < h; y++) px[y * w + x] = 4;
  for (let x = w - (preto.direita ?? 0); x < w; x++) for (let y = 0; y < h; y++) px[y * w + x] = 4;
  return { w, h, px };
}

describe("ajuste automático da área (tela de produto, 29/11)", () => {
  it("borda em cima de uma linha de texto anda para fora até a margem vazia", () => {
    // texto de x 100 a 300; a área corta em 250 (no meio da linha)
    const img = tela([[100, 50, 300, 60]]);
    const r = ajustarArea(img, { x0: 0.2, y0: 0.1, x1: 0.625, y1: 0.5 });
    expect(r.mudou).toBe(true);
    expect(r.area.x1).toBeGreaterThanOrEqual(300 / 400);
    expect(r.area.x0).toBeLessThanOrEqual(0.2); // não encolheu
    expect(r.avisos).toEqual([]);
  });

  it("borda que já cai em margem vazia fica onde está", () => {
    const img = tela([[100, 50, 200, 60]]);
    const r = ajustarArea(img, { x0: 0.2, y0: 0.1, x1: 0.6, y1: 0.5 });
    expect(r.mudou).toBe(false);
  });

  it("tira a faixa preta de fora da gravação e não mexe na tela inteira além disso", () => {
    const img = tela([[150, 50, 250, 60]], { esquerda: 60, direita: 60 });
    const u = conteudoUtil(img);
    expect(u.x0).toBeCloseTo(60 / 400, 2); expect(u.x1).toBeCloseTo(340 / 400, 2);
    const r = ajustarArea(img, { x0: 0, y0: 0, x1: 1, y1: 1 });
    expect(r.area.x0).toBeCloseTo(0.15, 2); expect(r.area.x1).toBeCloseTo(0.85, 2);
    expect(r.avisos[0]).toMatch(/faixa preta/);
  });

  it("sem margem a até 25%: avisa e não sai andando", () => {
    const img = tela([[0, 50, 400, 60]]); // a linha atravessa a tela inteira
    const r = ajustarArea(img, { x0: 0.4, y0: 0.1, x1: 0.6, y1: 0.5 });
    expect(r.avisos.some((a) => /esquerda/.test(a))).toBe(true);
    expect(r.area.x0).toBeCloseTo(0.4, 1);
  });

  it("no vídeo gerado, acha o texto encostando na borda do cartão", () => {
    const img = tela([[260, 80, 302, 100]]);
    expect(bordasComTexto(img, { x0: 100, y0: 40, x1: 300, y1: 160 })).toEqual(["direita"]);
    expect(bordasComTexto(img, { x0: 100, y0: 40, x1: 320, y1: 160 })).toEqual([]);
  });
});
