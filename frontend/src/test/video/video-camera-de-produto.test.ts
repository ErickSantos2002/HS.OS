import { describe, expect, it } from "vitest";
import { aspectoDoCartao, aspectoDoCartaoDaTela, cameraEm, cartaoNoQuadro, enquadroDaArea, expressoesDaCamera, lerAreas, lerTrechos, PASSAGEM } from "@/lib/video/camera-de-produto";
import { videosPorCima } from "@/lib/video/efeitos";

/** Avalia as expressões do ffmpeg em JS (clip, aritmética) para comparar com a conta do editor. */
const avaliar = (ex: string, t: number) => Function("clip", "t", `return ${ex};`)((x: number, a: number, b: number) => Math.max(a, Math.min(b, x)), t) as number;

describe("câmera por área (tela de produto, 28/11)", () => {
  it("lê áreas em texto ou JSON, ordena e cai na tela inteira sem nenhuma", () => {
    expect(lerAreas("2,5: 0.1 0.2 0.6 0.5 | 0: 0 0 1 1").map((a) => a.em)).toEqual([0, 2.5]);
    expect(lerAreas('[{"em":1,"x0":0.6,"y0":0.4,"x1":0.2,"y1":0.1}]')[0]).toMatchObject({ x0: 0.2, y0: 0.1, x1: 0.6, y1: 0.4 });
    expect(lerAreas("")).toEqual([{ em: 0, x0: 0, y0: 0, x1: 1, y1: 1 }]);
  });

  it("a área inteira cabe no formato do cartão, sem sair da gravação e sem passar de 5×", () => {
    // área alta e estreita num cartão 16:9: cresce na largura, mantém a altura
    const e = enquadroDaArea({ em: 0, x0: 0.4, y0: 0.2, x1: 0.5, y1: 0.6 }, 16 / 9, 16 / 9);
    expect(e.h).toBeCloseTo(0.4, 4);
    // perto da borda: o centro é empurrado para dentro
    const borda = enquadroDaArea({ em: 0, x0: 0.9, y0: 0, x1: 1, y1: 0.3 }, 16 / 9, 16 / 9);
    expect(borda.cx + (borda.h * 16 / 9) / (16 / 9) / 2).toBeLessThanOrEqual(1.0001);
    // área minúscula: no máximo 5×
    expect(enquadroDaArea({ em: 0, x0: 0.5, y0: 0.5, x1: 0.52, y1: 0.52 }, 16 / 9, 16 / 9).h).toBeCloseTo(0.2, 4);
  });

  it("passa rápido e para: antes da passagem na área de antes, depois dela na nova", () => {
    const areas = lerAreas("0: 0 0 1 1 | 3: 0.5 0.5 1 1");
    expect(cameraEm(areas, 2.9, 16 / 9, 16 / 9).h).toBeCloseTo(1, 4);
    expect(cameraEm(areas, 3 + PASSAGEM, 16 / 9, 16 / 9).h).toBeCloseTo(0.5, 4);
    const meio = cameraEm(areas, 3 + PASSAGEM / 2, 16 / 9, 16 / 9).h;
    expect(meio).toBeGreaterThan(0.5); expect(meio).toBeLessThan(1);
  });

  it("a fórmula do motor dá o mesmo que a conta do editor, quadro a quadro", () => {
    const areas = lerAreas("0: 0 0 1 1 | 1.2: 0.55 0.1 0.95 0.45 | 4: 0.05 0.6 0.4 0.95");
    const ex = expressoesDaCamera(areas, 4 / 3, 16 / 9, "t");
    for (let t = 0; t < 6; t += 1 / 30) {
      const c = cameraEm(areas, t, 4 / 3, 16 / 9);
      expect(avaliar(ex.h, t)).toBeCloseTo(c.h, 3);
      expect(avaliar(ex.cx, t)).toBeCloseTo(c.cx, 3);
      expect(avaliar(ex.cy, t)).toBeCloseTo(c.cy, 3);
    }
  });

  it("cartão: formato pedido ou o da gravação, o maior que cabe abaixo do título", () => {
    expect(aspectoDoCartao("4:3", 16 / 9)).toBeCloseTo(4 / 3, 6);
    expect(aspectoDoCartao("", 1)).toBe(1);
    const c = cartaoNoQuadro(16 / 9, 9 / 16);
    expect(c.w * 1920 / (c.h * 1080)).toBeCloseTo(16 / 9, 3);
    expect(c.cy - c.h / 2).toBeGreaterThanOrEqual(0.17 - 1e-6);
    const quadrado = cartaoNoQuadro(1, 9 / 16);
    expect(quadrado.h).toBeCloseTo(1 - 0.17 - 0.07, 4);
  });

  it("trechos: lê \"de dur vel\", ignora lixo e limita a velocidade", () => {
    expect(lerTrechos("28 3 2.6 | 50 3,5 2x")).toEqual([{ de: 28, dur: 3, vel: 2.6 }, { de: 50, dur: 3.5, vel: 2 }]);
    expect(lerTrechos("10 2 9 | abc | 5 0 1")).toEqual([{ de: 10, dur: 2, vel: 1 }]);
    expect(lerTrechos("")).toEqual([]);
  });

  it("trechos viram caixas em sequência na mesma tela; a câmera segue o tempo da tela inteira", () => {
    const midias = { m2: { tipo: "video", url: "", aspecto: 16 / 9 } };
    const caixas = videosPorCima([{ id: "e1", receita: "tela-de-produto", inicio: 10, fim: 18, parametros: { midia: "m2", trechos: "28 3 2.6 | 50 3 2", areas: "0: 0 0 1 1" } }], midias, 9 / 16);
    expect(caixas.map((c) => [c.id, c.inicio, c.fim, c.inicio_midia, c.velocidade, c.camera?.desde])).toEqual([
      ["e1", 10, 13, 28, 2.6, 0], ["e1~1", 13, 18, 50, 2, 3]]); // o último trecho vai até o fim da tela
    // sem trechos: uma caixa só, com inicio_midia e velocidade
    const uma = videosPorCima([{ id: "e2", receita: "tela-de-produto", inicio: 0, fim: 5, parametros: { midia: "m2", inicio_midia: 4, velocidade: "1.5" } }], midias, 9 / 16);
    expect(uma).toHaveLength(1);
    expect([uma[0].inicio_midia, uma[0].velocidade, uma[0].camera?.desde]).toEqual([4, 1.5, undefined]);
  });

  it("formato auto: o cartão toma o formato da área principal (pula a tela inteira de contexto) e fica entre 0,5 e 2,4", () => {
    // gravação 16:9; área de 0.5 de largura por 0.5 de altura = 0.5*16/9 / 0.5 = 1.778
    expect(aspectoDoCartaoDaTela("auto", "0: 0 0 1 1 | 1: 0.2 0.2 0.7 0.7", 16 / 9)).toBeCloseTo(16 / 9, 2);
    // a 1ª já é a área (sem contexto): coluna estreita do chat numa gravação quadrada
    expect(aspectoDoCartaoDaTela("auto", "0: 0.24 0 0.76 0.39", 1)).toBeCloseTo(1.333, 2);
    expect(aspectoDoCartaoDaTela("auto", "0: 0.45 0 0.55 1", 16 / 9)).toBe(0.5);
    expect(aspectoDoCartaoDaTela("4:3", "0: 0.45 0 0.55 1", 16 / 9)).toBeCloseTo(4 / 3, 6);
    // com o cartão no formato da área, a câmera mostra a área exata (sem abrir para os lados)
    const k = aspectoDoCartaoDaTela("auto", "0: 0.16 0.1 0.8 0.6", 16 / 9);
    const e = enquadroDaArea(lerAreas("0: 0.16 0.1 0.8 0.6")[0], k, 16 / 9);
    expect(e.h).toBeCloseTo(0.5, 2); expect(e.cx).toBeCloseTo(0.48, 2); expect(e.cy).toBeCloseTo(0.35, 2);
  });
});
