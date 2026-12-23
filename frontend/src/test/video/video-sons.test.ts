import { describe, expect, it } from "vitest";
import { SONS_DE_EFEITO, argumentosDoSom, sonsAutomaticos } from "@/lib/video/sons";
import type { LinhaDoTempo } from "@/lib/video/linha-do-tempo";

const linha = (efeitos: { receita: string; inicio: number }[], transicoes: { inicio: number; tipo: string }[] = []) => ({
  duracao: 30, cenas: [], apoios: [], notas: [], sons: [], legenda: [],
  efeitos: efeitos.map((e, i) => ({ id: `e${i}`, ancora: "p1", deslocamento: 0, duracao: 2, parametros: {}, criado_por: "x", fim: e.inicio + 2, ...e })),
  pedacos: [{ id: "p1", inicio: 0, fim: 10 }, ...transicoes.map((t, i) => ({ id: `p${i + 2}`, inicio: t.inicio, fim: t.inicio + 5, transicao: { tipo: t.tipo, duracao: 0.4 } }))],
}) as unknown as LinhaDoTempo;

describe("efeitos sonoros", () => {
  it("som na entrada dos efeitos e nas viradas com transição; corte seco fica calado", () => {
    const l = sonsAutomaticos(linha([{ receita: "zoom-impacto", inicio: 4 }, { receita: "cta", inicio: 20 }, { receita: "progresso", inicio: 0 }], [{ inicio: 10, tipo: "esmaecer" }, { inicio: 15, tipo: "corte" }]));
    expect(l.map((x) => `${x.som}@${x.t}`)).toEqual(["impacto@4", "woosh@9.7", "notificacao@20"]);
  });
  it("nada a menos de 0,3 s do anterior", () => {
    const l = sonsAutomaticos(linha([{ receita: "titulo-abertura", inicio: 2 }, { receita: "numero", inicio: 2.1 }]));
    expect(l).toHaveLength(1);
  });
  it("cada som gera um comando de ffmpeg com a duração dele", () => {
    for (const s of Object.values(SONS_DE_EFEITO).filter((x) => x.expressao)) expect(argumentosDoSom(s, "x.m4a").join(" ")).toContain(`d=${s.duracao}`);
  });
  it("biblioteca gravada: cada som tem arquivo que existe, categoria e duração", async () => {
    const fs = await import("node:fs");
    const gravados = Object.values(SONS_DE_EFEITO).filter((x) => x.arquivo);
    expect(gravados.length).toBeGreaterThanOrEqual(40);
    for (const x of gravados) {
      expect(fs.existsSync(`../estudio-video/sons/${x.arquivo}`)).toBe(true);
      expect(x.duracao).toBeGreaterThan(0);
      expect(x.categoria).toBeTruthy();
    }
  });
});
