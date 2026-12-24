import { describe, expect, it } from "vitest";
import { fontesDaLegenda, primeiraFrase, type BlocoDeLegenda } from "@/lib/video/legenda";
import { ORDEM_DOS_PRESETS, PRESETS, presetEfetivo } from "@/lib/video/presets";

// passo 3 (16/10): legendas novas da linha Pro
const bloco = (txt: string): BlocoDeLegenda => ({ inicio: 0, fim: 1, palavras: txt.split(" ").map((texto, i) => ({ midia: "m", de_midia: i, ate_midia: i + 0.3, inicio: i, fim: i + 0.3, texto, pedaco: "p", corrigida: false, destaque: false })) });

describe("legendas Pro", () => {
  it("as novas estão no catálogo, no começo, com o selo", () => {
    const novas = ["marcador", "titulo-fixo", "blocos-de-cor", "acima-da-cabeca", "grossa-e-italico", "videogame", "palavra-estaciona", "minusculas-fortes"];
    // no original, as da identidade da dn.ia vêm antes de todas; aqui existem no motor e não são oferecidas (#2801)
    const daIdentidade = ["dnia-b", "dnia-d", "dnia-b-light", "dnia-d-light"];
    for (const id of daIdentidade) expect(ORDEM_DOS_PRESETS).not.toContain(id);
    for (const id of daIdentidade) expect(PRESETS[id].legenda.fonte.familia).toBe("Sora");
    expect(ORDEM_DOS_PRESETS.slice(0, novas.length)).toEqual(novas);
    for (const id of [...novas, "uma-palavra", "documentario"]) expect(PRESETS[id].proDesde).toBe("2026-10-16");
    expect(PRESETS.moderno.proDesde).toBeUndefined();
  });
  it("título fixo sem texto usa a primeira frase falada (até o ponto, no máximo 8 palavras)", () => {
    expect(primeiraFrase([bloco("os 3 erros"), bloco("que travam sua venda. depois")])).toBe("os 3 erros que travam sua venda");
    expect(primeiraFrase([bloco("um dois três quatro cinco seis sete oito nove dez")])).toBe("um dois três quatro cinco seis sete oito");
    expect(primeiraFrase([bloco("os três erros que travam sua venda no Instagram")])).toBe("os três erros que travam sua venda");
  });
  it("o motor carrega a fonte do título e a do itálico", () => {
    expect(fontesDaLegenda(PRESETS["grossa-e-italico"].legenda).map((f) => f.arquivo)).toContain("InstrumentSerif-Italic.ttf");
    expect(fontesDaLegenda(PRESETS.videogame.legenda).map((f) => f.arquivo)).toEqual(["PressStart2P-Regular.ttf"]);
  });
  it("mudar só o texto do título mantém o fundo, a cor e o tamanho do estilo", () => {
    const t = presetEfetivo("titulo-fixo", { legenda: { titulo_fixo: { texto: "3 erros" } } }).legenda.titulo_fixo!;
    expect(t).toMatchObject({ texto: "3 erros", fundo: "#FFFFFF", cor: "#0A0A0A", tamanho: 74 });
  });
});
