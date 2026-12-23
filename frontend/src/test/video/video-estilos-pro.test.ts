import { describe, expect, it } from "vitest";
import { escondeLegenda } from "@/lib/video/efeitos";
import { efeitosDoEstilo, estilosDeEdicaoParaAgentes, ESTILOS_DE_EDICAO, ORDEM_DOS_ESTILOS_DE_EDICAO } from "@/lib/video/estilos-de-edicao";

// passo 5 (16/10): 8 estilos de edição da linha Pro, cada um com a receita para o mind adaptar
const linha = (pedacos: [number, number][]) => ({ duracao: pedacos[pedacos.length - 1][1], cenas: [], legenda: [], efeitos: [], notas: [], sons: [], apoios: [],
  pedacos: pedacos.map(([inicio, fim], i) => ({ id: `p${i}`, cena: "c", midia: "m", de: inicio, ate: fim, inicio, fim, enquadramento: { zoom: 1, foco_x: 0.5, foco_y: 0.5 } })) });

describe("estilos de edição Pro", () => {
  it("os 8 novos vêm primeiro, com selo e receita", () => {
    const novos = ORDEM_DOS_ESTILOS_DE_EDICAO.slice(0, 8);
    expect(novos).toEqual(["abajur", "plano-parado", "filme-antigo", "zoom-a-cada-ideia", "lista-na-fala", "marcador", "blocos-de-cor", "voce-embaixo"]);
    for (const id of novos) { expect(ESTILOS_DE_EDICAO[id].proDesde).toBe("2026-10-16"); expect(ESTILOS_DE_EDICAO[id].receita.momentos.length).toBeGreaterThan(1); }
  });
  it("a receita vai para os minds como ponto de partida", () => {
    const a = estilosDeEdicaoParaAgentes().find((x) => x.id === "abajur")!;
    expect(a.receita.adapte).toMatch(/ponto de partida/);
    expect(a.pro).toBe(true);
  });
  it("aproximação lenta: um trecho longo sim, outro não, terminando no corte e calada", () => {
    const fx = efeitosDoEstilo(ESTILOS_DE_EDICAO.abajur, linha([[0, 5], [5, 12], [12, 13], [13, 20]]) as never, "");
    const ap = fx.filter((x) => x.receita === "aproximacao");
    expect(ap.map((x) => [x.t, Math.round((x.t + x.duracao) * 100) / 100])).toEqual([[0.2, 4.98], [14, 19.98]]);
    expect(ap.every((x) => x.parametros.som === "nenhum")).toBe(true);
  });
  it("filme antigo põe as tarjas o vídeo inteiro", () => {
    const fx = efeitosDoEstilo(ESTILOS_DE_EDICAO["filme-antigo"], linha([[0, 3], [3, 9]]) as never, "");
    expect(fx.find((x) => x.receita === "tarjas-de-cinema")).toMatchObject({ t: 0, duracao: 9 });
  });
  it("lista, pilha, gráfico e número tiram a legenda enquanto estão na tela (dá para manter)", () => {
    expect(escondeLegenda([{ receita: "checklist", parametros: {}, inicio: 1, fim: 4 }], 2)).toBe(true);
    expect(escondeLegenda([{ receita: "checklist", parametros: { esconde_legenda: "nao" }, inicio: 1, fim: 4 }], 2)).toBe(false);
    expect(escondeLegenda([{ receita: "plaquinhas", parametros: {}, inicio: 1, fim: 4 }], 2)).toBe(false);
  });
});
