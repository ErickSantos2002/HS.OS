import { describe, expect, it } from "vitest";
import { paradasDoOdometro, type EfeitoParaDesenhar } from "@/lib/video/efeitos";
import { sonsAutomaticos, volumeNaVoz, type Ouvido } from "@/lib/video/sons";

// passo 4 (16/10): som dentro de cada efeito, volume na medida da voz, nada de impacto em cima da batida da música
const ef = (receita: string, inicio: number, fim: number, parametros: Record<string, unknown> = {}): EfeitoParaDesenhar => ({ id: `${receita}-${inicio}`, receita, inicio, fim, parametros });
const sons = (efeitos: EfeitoParaDesenhar[], ouvido?: Ouvido) => sonsAutomaticos({ efeitos, pedacos: [] } as never, ouvido);

describe("som dentro do efeito", () => {
  it("números rolando: um tique por dígito que para e uma batida grave no último", () => {
    const s = sons([ef("odometro", 2, 5, { valor: 4872 })]);
    expect(s.map((x) => x.som)).toEqual(["tique", "tique", "tique", "batida-abafada"]);
    expect(s.map((x) => x.t)).toEqual(paradasDoOdometro({ valor: 4872 }).map((t) => Math.round((2 + t) * 1000) / 1000));
  });
  it("gráfico: uma nota por barra e a última bate quando chega", () => {
    const s = sons([ef("grafico", 1, 4.5, { barras: "Jan 1 | Fev 2 | Mar 3" })]);
    expect(s.map((x) => x.som)).toEqual(["pluck", "pluck", "batida-leve"]);
  });
  it("comentário: digitação, coração e a resposta chegando", () => {
    expect(sons([ef("comentario-resposta", 1, 4.5, { comentario: "ROCK" })]).map((x) => x.som)).toEqual(["digitacao", "pop", "notificacao"]);
  });
  it("efeito com os campos vazios usa o padrão da receita (o que aparece na tela)", () => {
    expect(sons([ef("odometro", 2, 5)]).length).toBe(5); // 48.720
    expect(sons([ef("pilha-cartoes", 1, 5)]).map((x) => x.som)).toEqual(["madeira", "madeira", "madeira"]);
  });
  it("efeitos diferentes ainda respeitam 0,3 s entre um som e outro", () => {
    const s = sons([ef("titulo-abertura", 1, 3), ef("nome-cargo", 1.1, 3)]);
    expect(s).toHaveLength(1);
  });
});

describe("volume na medida da voz", () => {
  const ouvido = (voz: number | null, batida = false): Ouvido => ({ voz: () => voz, vozTipica: -20, batida: () => batida });
  it("fala mais baixa abaixa o som junto, até -6 dB; mais forte sobe até +2 dB; na pausa, -3 dB", () => {
    expect(volumeNaVoz(0.5, 1, ouvido(-23))).toBeCloseTo(0.5 * 10 ** (-3 / 20), 3);
    expect(volumeNaVoz(0.5, 1, ouvido(-30))).toBeCloseTo(0.5 * 10 ** (-6 / 20), 3);
    expect(volumeNaVoz(0.5, 1, ouvido(-10))).toBeCloseTo(0.5 * 10 ** (2 / 20), 3);
    expect(volumeNaVoz(0.5, 1, ouvido(-50))).toBeCloseTo(0.5 * 10 ** (-3 / 20), 3);
    expect(volumeNaVoz(0.5, 1, ouvido(null))).toBe(0.5);
    expect(volumeNaVoz(0.5, 1)).toBe(0.5);
  });
  it("impacto em cima de uma batida da música sai; clique fica", () => {
    expect(sons([ef("zoom-seco", 2, 3)], ouvido(-20, true))).toHaveLength(0);
    expect(sons([ef("checklist", 2, 5, { itens: ["a"] })], ouvido(-20, true))).toHaveLength(1);
  });
});
