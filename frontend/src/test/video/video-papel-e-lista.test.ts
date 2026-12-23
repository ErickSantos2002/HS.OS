import { describe, expect, it } from "vitest";
import { aplicar } from "@/lib/video/operacoes";
import { linhaDoTempo, temposDosItens } from "@/lib/video/linha-do-tempo";
import { palavrasChave } from "@/lib/video/estilos-de-edicao";
import { sonsAutomaticos } from "@/lib/video/sons";
import { AREA_SEGURA } from "@/lib/video/legenda";
import { PRESETS } from "@/lib/video/presets";
import type { LinhaDoTempo } from "@/lib/video/linha-do-tempo";
import { AGORA, rockV2 } from "./fixtures/video-rock";

// 15/10: o que veio da comparação com o Creator Studio — palavras com papel, lista que marca na fala,
// som que cai em cada item e área segura do Reels
const falas = (texto: string) => texto.split(" ").map((t, i) => ({ midia: "m1", de_midia: i * 0.5, ate_midia: i * 0.5 + 0.4, inicio: i * 0.5, fim: i * 0.5 + 0.4,
  texto: t, pedaco: "p1", corrigida: false, destaque: false }));
const linhaCom = (texto: string) => ({ duracao: 30, cenas: [], pedacos: [], apoios: [], efeitos: [], notas: [], sons: [], legenda: falas(texto) }) as unknown as LinhaDoTempo;

describe("palavras com papel", () => {
  it("marca o comente, o número e o nome antes da palavra mais longa", () => {
    const l = linhaCom("eu cometi 3 erros quando falei com a Kira sobre automatizar o atendimento então comente ROCK aqui embaixo");
    const marcadas = palavrasChave(l, 4).map((m) => `${l.legenda.find((w) => w.de_midia === m.de)?.texto}:${m.papel}`);
    expect(marcadas).toContain("3:numero");
    expect(marcadas).toContain("Kira:nome");
    expect(marcadas).toContain("ROCK:cta");
  });

  it("dar papel marca como destaque e aparece na linha do tempo; nenhum tira o papel", () => {
    const { p } = rockV2();
    const w = linhaDoTempo(p).legenda[3];
    const r1 = aplicar(p, { tipo: "corrigir_legenda", midia: w.midia, de: w.de_midia, papel: "numero" }, "cora", AGORA);
    const w1 = linhaDoTempo(r1.projeto).legenda[3];
    expect(w1).toMatchObject({ destaque: true, papel: "numero" });
    expect(r1.passo.resumo).toContain("número");
    const r2 = aplicar(r1.projeto, { tipo: "corrigir_legenda", midia: w.midia, de: w.de_midia, papel: "nenhum" }, "cora", AGORA);
    expect(linhaDoTempo(r2.projeto).legenda[3].papel).toBeUndefined();
    expect(linhaDoTempo(r2.projeto).legenda[3].destaque).toBe(true);
    const r3 = aplicar(r1.projeto, { tipo: "corrigir_legenda", midia: w.midia, de: w.de_midia, destaque: false }, "cora", AGORA);
    expect(linhaDoTempo(r3.projeto).legenda[3]).toMatchObject({ destaque: false });
    expect(linhaDoTempo(r3.projeto).legenda[3].papel).toBeUndefined();
  });
});

describe("lista que marca na fala", () => {
  it("cada item marca quando a fala diz a palavra dele, na ordem", () => {
    const fala = [{ texto: "primeiro", inicio: 10 }, { texto: "os", inicio: 10.4 }, { texto: "gaps", inicio: 10.6 }, { texto: "depois", inicio: 11.5 },
      { texto: "o", inicio: 11.9 }, { texto: "roteiro", inicio: 12.1 }];
    expect(temposDosItens(["Gaps do funil", "Novo roteiro", "Script pronto"], fala, 10)).toEqual([0.6, 2.1, null]);
  });

  it("o clique cai em cada item marcado", () => {
    const l = { duracao: 30, cenas: [], apoios: [], notas: [], sons: [], legenda: [], pedacos: [{ id: "p1", inicio: 0, fim: 30 }],
      efeitos: [{ id: "e1", receita: "checklist", ancora: "p1", deslocamento: 5, duracao: 4, inicio: 5, fim: 9, criado_por: "x",
        parametros: { itens: ["a", "b", "c"], tempos: [0.6, 2.1, null] } }] } as unknown as LinhaDoTempo;
    expect(sonsAutomaticos(l).map((x) => x.t)).toEqual([5.6, 7.1, 7.6]);
  });
});

describe("área segura do Reels", () => {
  it("nenhum estilo de legenda nasce embaixo da interface do Instagram", () => {
    for (const p of Object.values(PRESETS)) expect(p.legenda.posicao_y, p.id).toBeLessThanOrEqual(AREA_SEGURA.baixo);
  });
});
