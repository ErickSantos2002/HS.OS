import { describe, expect, it } from "vitest";
import { planoDeRender } from "@/lib/video/plano-de-render";
import { montarBlocos } from "@/lib/video/legenda";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { rockV2, rockV2ComDestaques } from "./fixtures/video-rock";

const soma = (xs: { duracao: number }[]) => Math.round(xs.reduce((s, x) => s + x.duracao, 0) * 100) / 100;

describe("plano de render — o Rock", () => {
  it("imagem e som cobrem o vídeo inteiro, sem buraco nem sobreposição", () => {
    const plano = planoDeRender(rockV2().p, "final");
    expect(plano.duracao).toBeCloseTo(42.58, 2);
    expect(soma(plano.imagem)).toBeCloseTo(42.58, 1);
    expect(soma(plano.som)).toBeCloseTo(42.58, 1);
    plano.imagem.forEach((x, i) => { if (i) expect(x.inicio).toBeCloseTo(plano.imagem[i - 1].inicio + plano.imagem[i - 1].duracao, 2); });
    expect([plano.largura, plano.altura]).toEqual([1080, 1920]);
  });

  it("onde há cena de apoio, a imagem vem dela e o som continua o da fala", () => {
    const plano = planoDeRender(rockV2().p, "final");
    const apoios = plano.imagem.filter((x) => x.origem.tipo === "apoio");
    expect(apoios.map((x) => [x.inicio, x.de])).toEqual([[2.6, 33.5], [29.81, 36.4]]);
    expect(plano.som[0]).toMatchObject({ de: 0, duracao: 5.02 }); // o gancho fala por baixo do apoio
  });

  it("zoom lento continua de um trecho para o outro quando o apoio corta o pedaço", () => {
    const plano = planoDeRender(rockV2().p, "final");
    const gaps = plano.imagem.filter((x) => x.origem.tipo === "pedaco" && x.de >= 45.8 && x.de < 53);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].zoom_inicio).toBe(1.28);
    expect(gaps[0].zoom_fim).toBeGreaterThan(1.28);
    expect(gaps[0].zoom_fim).toBeLessThan(1.5);
  });

  it("a amostra gera só a janela pedida, já no tempo dela", () => {
    const plano = planoDeRender(rockV2().p, "amostra", { de: 0, ate: 8.8 });
    expect(plano.duracao).toBe(8.8);
    expect(soma(plano.imagem)).toBeCloseTo(8.8, 2);
    expect(plano.imagem[0].inicio).toBe(0);
    expect(plano.som.at(-1)!.inicio + plano.som.at(-1)!.duracao).toBeCloseTo(8.8, 2);
  });

  it("prévia sai na metade do tamanho", () => {
    const plano = planoDeRender(rockV2().p, "previa");
    expect([plano.largura, plano.altura]).toEqual([540, 960]);
  });
});

describe("blocos da legenda", () => {
  it("no máximo 5 palavras, quebra na pontuação e respeita a troca de cena", () => {
    const p = rockV2ComDestaques();
    const linha = linhaDoTempo(p);
    const cena = new Map(p.conteudo.pedacos.map((x) => [x.id, x.cena]));
    const blocos = montarBlocos(linha.legenda, 5, (id) => cena.get(id)!);
    expect(blocos.every((b) => b.palavras.length <= 5)).toBe(true);
    expect(blocos.every((b) => new Set(b.palavras.map((w) => cena.get(w.pedaco))).size === 1)).toBe(true);
    blocos.forEach((b, i) => { if (i) expect(b.inicio).toBeGreaterThanOrEqual(blocos[i - 1].fim - 0.001); });
    expect(linha.legenda.filter((w) => w.destaque).map((w) => w.texto)).toContain("Rock,");
  });
});

describe("tempo da legenda escolhido à mão (05/10)", () => {
  it("bloco arrastado entra antes, fica mais tempo e volta ao tempo da fala", async () => {
    const { aplicar } = await import("@/lib/video/operacoes");
    const { linhaDoTempo } = await import("@/lib/video/linha-do-tempo");
    const { montarBlocos } = await import("@/lib/video/legenda");
    const { novoProjeto } = await import("@/lib/video/projeto");
    const pal = ["um", "dois.", "tres", "quatro."].map((texto, i) => ({ de: 1 + i * 0.5, ate: 1.4 + i * 0.5, texto }));
    let p = novoProjeto({ id: "l", nome: "l", midias: [{ id: "m1", arquivo: "a.mp4", tipo: "video", duracao: 10, transcricao: pal }] });
    p = aplicar(p, { tipo: "montar", cenas: [{ nome: "a", pedacos: [{ midia: "m1", de: 0, ate: 5 }] }] }, "t").projeto;
    const antes = montarBlocos(linhaDoTempo(p).legenda, 4);
    expect(antes.map((b) => b.palavras[0].texto)).toEqual(["um", "tres"]);
    p = aplicar(p, { tipo: "tempo_da_legenda", midia: "m1", de: 2, desloc: -0.3, estica: 1 }, "t").projeto;
    const [b1, b2] = montarBlocos(linhaDoTempo(p).legenda, 4);
    expect(b2.inicio).toBeCloseTo(antes[1].inicio - 0.3, 3);
    expect(b2.fim).toBeCloseTo(antes[1].fim - 0.3 + 1, 3);
    expect(b2.palavras[0].inicio).toBeCloseTo(1.7, 3); // as palavras andam junto
    expect(b1.fim).toBeLessThanOrEqual(b2.inicio + 1e-9); // o de antes cede o lugar
    p = aplicar(p, { tipo: "tempo_da_legenda", midia: "m1", de: 2, desloc: 0, estica: 0 }, "t").projeto;
    expect(p.conteudo.correcoes).toHaveLength(0);
    expect(montarBlocos(linhaDoTempo(p).legenda, 4)[1].inicio).toBeCloseTo(antes[1].inicio, 3);
  });
});
