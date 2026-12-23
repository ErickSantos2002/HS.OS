import { describe, expect, it } from "vitest";
import { aplicar } from "@/lib/video/operacoes";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { RECEITAS, escondeLegenda, itemDoQuadro, marcasDoQuadro, parametrosEfetivos } from "@/lib/video/efeitos";
import { ICONES_VIVOS, iconeVivo } from "@/lib/video/icones-vivos";
import { pecasDaMetafora } from "@/lib/video/metaforas-3d";
import { AGORA, ids, rockV2 } from "./fixtures/video-rock";

/** Moldura + quadro, estilo aula (21/11): itens no tempo da fala, ícone no item e emenda entre quadros. */
describe("moldura + quadro de explicação (estilo aula)", () => {
  it("o ícone sai do texto do item; palavra comum antes dos dois pontos não vira ícone", () => {
    expect(itemDoQuadro("lampada: Ideia")).toEqual({ icone: "lampada", texto: "Ideia" });
    expect(itemDoQuadro("Lâmpada: Ideia")).toEqual({ icone: "lampada", texto: "Ideia" });
    expect(itemDoQuadro("Passo: Ideia")).toEqual({ texto: "Passo: Ideia" });
    expect(itemDoQuadro("Medir o resultado")).toEqual({ texto: "Medir o resultado" });
  });

  it("cada item entra quando a fala diz (com ícone, procura o texto) e dois quadros seguidos ficam emendados", () => {
    let { p } = rockV2();
    const gaps = ids(p, "Gaps, roteiro e script")[0];
    const quadro = (deslocamento: number, duracao: number, itens: string[]) => {
      p = aplicar(p, { tipo: "efeito", ancora: gaps, deslocamento, duracao, receita: "moldura-cartoes", parametros: { arranjo: "direita", itens } }, "cora", AGORA).projeto;
    };
    quadro(0, 6, ["alvo: Gaps", "Roteiro", "check: Script"]);
    quadro(6, 3, ["Sênior", "Diretor"]);
    const linha = linhaDoTempo(p);
    const [a, b] = linha.efeitos.filter((e) => e.receita === "moldura-cartoes");
    const pa = a.parametros as Record<string, unknown>, pb = b.parametros as Record<string, unknown>;
    // "gaps" em 48,36, "roteiro" em 50,36 e "script" em 51,2 do bruto; o pedaço começa em 45,8 do bruto
    const inicioNoBruto = 45.8;
    expect(pa.tempos).toEqual([48.36 - inicioNoBruto, 50.36 - inicioNoBruto, 51.2 - inicioNoBruto].map((x) => expect.closeTo(x, 2)));
    expect(pa._emenda_fim).toBe(true);
    expect(pa._emenda_inicio).toBeUndefined();
    expect(pb._emenda_inicio).toBe(true);
    // o desenho e o som usam as mesmas marcas
    expect(marcasDoQuadro(pa, 3, 6)[0]).toBeCloseTo(48.36 - inicioNoBruto, 2);
  });

  it("quase encostados (±0,03 s) emendam sem buraco nem sobra; tela dividida não emenda", () => {
    for (const folga of [-0.03, 0.03]) {
      let { p } = rockV2();
      const gaps = ids(p, "Gaps, roteiro e script")[0];
      p = aplicar(p, { tipo: "efeito", ancora: gaps, deslocamento: 0, duracao: 3, receita: "moldura-cartoes", parametros: { arranjo: "direita" } }, "cora", AGORA).projeto;
      p = aplicar(p, { tipo: "efeito", ancora: gaps, deslocamento: 3 + folga, duracao: 3, receita: "moldura-cartoes", parametros: { arranjo: "direita" } }, "cora", AGORA).projeto;
      const [a, b] = linhaDoTempo(p).efeitos.filter((e) => e.receita === "moldura-cartoes");
      expect(a.fim).toBe(b.inicio);
      expect((b.parametros as Record<string, unknown>)._emenda_inicio).toBe(true);
    }
    let { p } = rockV2();
    const gaps = ids(p, "Gaps, roteiro e script")[0];
    p = aplicar(p, { tipo: "efeito", ancora: gaps, deslocamento: 0, duracao: 3, receita: "tela-dividida", parametros: { lado: "cima" } }, "cora", AGORA).projeto;
    p = aplicar(p, { tipo: "efeito", ancora: gaps, deslocamento: 3, duracao: 3, receita: "tela-dividida", parametros: { lado: "cima" } }, "cora", AGORA).projeto;
    const [a] = linhaDoTempo(p).efeitos.filter((e) => e.receita === "tela-dividida");
    expect((a.parametros as Record<string, unknown>)._emenda_fim).toBeUndefined();
  });

  it("janelas diferentes não emendam: a pessoa volta à tela cheia entre os quadros", () => {
    let { p } = rockV2();
    const gaps = ids(p, "Gaps, roteiro e script")[0];
    p = aplicar(p, { tipo: "efeito", ancora: gaps, deslocamento: 0, duracao: 3, receita: "moldura-cartoes", parametros: { arranjo: "direita" } }, "cora", AGORA).projeto;
    p = aplicar(p, { tipo: "efeito", ancora: gaps, deslocamento: 3, duracao: 3, receita: "moldura-cartoes", parametros: { arranjo: "esquerda" } }, "cora", AGORA).projeto;
    const [a, b] = linhaDoTempo(p).efeitos.filter((e) => e.receita === "moldura-cartoes");
    expect((a.parametros as Record<string, unknown>)._emenda_fim).toBeUndefined();
    expect((b.parametros as Record<string, unknown>)._emenda_inicio).toBeUndefined();
  });

  it("item dito tarde demais (ou não dito) ainda entra antes do fim do quadro", () => {
    const m = marcasDoQuadro({ tempos: [5.6, null, null] } as never, 3, 6.5);
    expect(m[2]).toBeCloseTo(5.6, 3);
    expect(m[1]).toBeCloseTo(5.35, 3);
    expect(m[0]).toBeCloseTo(5.1, 3);
    expect(marcasDoQuadro({ tempos: [1, 2, 3] } as never, 3, 6.5)).toEqual([1, 2, 3]);
  });

  it("ícones vivos: nome, sinônimo e descrição do item; palavra comum não vira ícone", () => {
    expect(iconeVivo("dinheiro")).toBe("moedas");
    expect(iconeVivo("Calendário")).toBe("calendario");
    expect(iconeVivo("abacaxi")).toBeNull();
    expect(itemDoQuadro("prato: Escolhas possíveis — Respeitar suas preferências")).toEqual({ icone: "prato", texto: "Escolhas possíveis", descricao: "Respeitar suas preferências" });
    expect(itemDoQuadro("ideia: Novo plano")).toEqual({ icone: "lampada", texto: "Novo plano" });
    // todo ícone tem o que desenhar
    for (const [id, ic] of Object.entries(ICONES_VIVOS)) expect(ic.base.length + ic.passos.length + (ic.gira ? 1 : 0), id).toBeGreaterThan(0);
  });

  it("convite com play: capa do próprio vídeo, tira a legenda e não tem lugar fixo (escolhe pelo formato)", () => {
    expect(RECEITAS["convite-aula"].quadroParado).toBe("editado");
    expect(parametrosEfetivos("convite-aula", {}).y).toBeUndefined();
    expect(escondeLegenda([{ receita: "convite-aula", parametros: {}, inicio: 1, fim: 5 }], 2)).toBe(true);
  });

  it("metáfora em 3D: peças na ordem escrita, por id ou nome, sem repetir; peça sem significado usa a sugestão", () => {
    expect(pecasDaMetafora("carro", "Combustível: os tokens | motor: a LLM | motor: de novo | asa: nada | freio")).toEqual([
      { id: "combustivel", nome: "Combustível", valor: "os tokens" }, { id: "motor", nome: "Motor", valor: "a LLM" }, { id: "freio", nome: "Freio", valor: "as regras" }]);
    expect(escondeLegenda([{ receita: "metafora-3d", parametros: {}, inicio: 1, fim: 5 }], 2)).toBe(true);
    expect(RECEITAS["metafora-3d"].janela).toBeTruthy();
  });

  it("sem fala, os itens se espalham pelo tempo do quadro, depois do título", () => {
    const m = marcasDoQuadro({}, 3, 6);
    expect(m[0]).toBeCloseTo(0.9, 3);
    expect(m[2]).toBeGreaterThan(m[1]);
    expect(m[2]).toBeLessThan(6 - 0.3);
  });
});
