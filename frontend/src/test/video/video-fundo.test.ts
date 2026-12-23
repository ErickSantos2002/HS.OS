import { describe, expect, it } from "vitest";
import { podeIrAtras, vaiAtras, videosPorCima } from "@/lib/video/efeitos";

describe("tirar o fundo", () => {
  it("só efeitos que mexem podem ir atrás da pessoa", () => {
    expect(podeIrAtras("titulo-abertura")).toBe(true);
    expect(podeIrAtras("moldura")).toBe(false); // fixo
    expect(podeIrAtras("progresso")).toBe(false); // inteira
    expect(podeIrAtras("video")).toBe(false);
  });
  it("atras_da_pessoa liga com true ou 'sim'", () => {
    expect(vaiAtras({ receita: "titulo-abertura", parametros: { atras_da_pessoa: true } })).toBe(true);
    expect(vaiAtras({ receita: "titulo-abertura", parametros: { atras_da_pessoa: "sim" } })).toBe(true);
    expect(vaiAtras({ receita: "titulo-abertura", parametros: {} })).toBe(false);
  });
  it("vídeo por cima: caixa com a proporção do vídeo e a posição/escala livres", () => {
    const [v] = videosPorCima([{ id: "e1", receita: "video", inicio: 1, fim: 4, parametros: { midia: "m2", largura: 0.5, x: 0.6, y: 0.4, desloc_x: 0.1, escala_x: 2, sem_fundo: true } }],
      { m2: { tipo: "video", aspecto: 9 / 16 } }, 9 / 16);
    expect(v.semFundo).toBe(true);
    expect(v.cx).toBeCloseTo(0.7);
    expect(v.cy).toBeCloseTo(0.4);
    expect(v.w).toBeCloseTo(1); // 0.5 × 2
    expect(v.h).toBeCloseTo(0.5); // mesma proporção do quadro: altura = largura
  });
  it("vídeo por cima ignora mídia que não é vídeo", () => {
    expect(videosPorCima([{ id: "e1", receita: "video", inicio: 0, fim: 2, parametros: { midia: "m3" } }], { m3: { tipo: "imagem" } }, 1)).toEqual([]);
  });
});
