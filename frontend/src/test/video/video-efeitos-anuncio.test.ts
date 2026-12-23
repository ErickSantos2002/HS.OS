import { describe, expect, it } from "vitest";
import { novoProjeto } from "@/lib/video/projeto";
import { aplicar } from "@/lib/video/operacoes";
import { ORDEM_DAS_RECEITAS, RECEITAS, janelaDoVideo, podeIrAtras, videosDaOutraMetade } from "@/lib/video/efeitos";

describe("efeitos do formato de anúncio (04/10)", () => {
  it("as três receitas existem e estão no catálogo", () => {
    for (const id of ["palavra-gigante", "telas-flutuantes", "demo-e-pessoa"]) {
      expect(RECEITAS[id]).toBeTruthy();
      expect(ORDEM_DAS_RECEITAS).toContain(id);
    }
    expect(podeIrAtras("palavra-gigante")).toBe(true);
    expect(podeIrAtras("demo-e-pessoa")).toBe(false); // ocupa a tela inteira
  });

  it("demo-e-pessoa leva você para baixo e o vídeo da demonstração para o cartão de cima", () => {
    const ef = [{ id: "e1", receita: "demo-e-pessoa", inicio: 0, fim: 6, parametros: { midia: "m2" } }];
    const j = janelaDoVideo(ef, 3)!;
    expect(j.y).toBeGreaterThan(0.3); // assentado embaixo
    const [o] = videosDaOutraMetade(ef, { m2: { tipo: "video" } });
    expect(o.janela.y + o.janela.h).toBeLessThanOrEqual(0.44);
    expect(videosDaOutraMetade(ef, { m2: { tipo: "imagem" } })).toHaveLength(0); // imagem é desenhada na camada
  });

  it("demo-e-pessoa: cartão embaixo leva você para cima", () => {
    const ef = [{ id: "e1", receita: "demo-e-pessoa", inicio: 0, fim: 6, parametros: { midia: "m2", y: 0.8 } }];
    const [o] = videosDaOutraMetade(ef, { m2: { tipo: "video" } });
    expect(o.janela.y).toBeGreaterThan(0.5);
    expect(o.vem[1]).toBeGreaterThan(0); // entra por baixo
    const voce = RECEITAS["demo-e-pessoa"].janela!({ y: 0.8 });
    expect(voce.y).toBe(0);
    expect(voce.h).toBeLessThan(o.janela.y);
    expect(voce.h).toBeGreaterThanOrEqual(0.3);
  });

  it("mídia usada como tela 2 das telas flutuantes não pode ser removida", () => {
    let p = novoProjeto({ id: "t1", nome: "T", midias: [{ id: "m1", arquivo: "a.mp4", tipo: "video", duracao: 10 }, { id: "m2", arquivo: "b.png", tipo: "imagem", duracao: 0 }] });
    p = aplicar(p, { tipo: "montar", cenas: [{ nome: "c", pedacos: [{ midia: "m1", de: 0, ate: 8 }] }] }, "eu").projeto;
    p = aplicar(p, { tipo: "efeito", ancora: p.conteudo.pedacos[0].id, deslocamento: 0, duracao: 4, receita: "telas-flutuantes", parametros: { midia2: "m2" } }, "eu").projeto;
    expect(() => aplicar(p, { tipo: "remover_midia", midia: "m2" }, "eu")).toThrow();
  });
});
