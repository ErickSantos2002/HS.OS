import { describe, expect, it } from "vitest";
import { aplicar } from "@/lib/video/operacoes";
import { AGORA, rockV2 } from "./fixtures/video-rock";

describe("enquadramento alternado", () => {
  it("trecho sim, trecho não mais fechado; desligar volta só o que ele pôs", () => {
    const { p } = rockV2();
    // trechos no padrão, menos o último, que fica com um zoom feito à mão (1,12)
    p.conteudo.pedacos.forEach((x, i, l) => { if (i < l.length - 1) x.enquadramento = { zoom: 1, foco_x: 0.5, foco_y: 0.5 }; });
    const manual = p.conteudo.pedacos[p.conteudo.pedacos.length - 1];
    const a = aplicar(p, { tipo: "alternar_enquadramento", forca: 0.2 }, "rodrigo", AGORA).projeto;
    const zs = a.conteudo.pedacos.map((x) => x.enquadramento.zoom);
    expect(zs.filter((z) => z === 1.2).length).toBeGreaterThan(3);
    a.conteudo.pedacos.forEach((x, i) => { if (x.enquadramento.alternado) expect(i % 2).toBe(1); });
    if (manual) expect(a.conteudo.pedacos.find((x) => x.id === manual.id)!.enquadramento.zoom).toBe(manual.enquadramento.zoom);
    const d = aplicar(a, { tipo: "alternar_enquadramento", forca: 0 }, "rodrigo", AGORA).projeto;
    expect(d.conteudo.pedacos.some((x) => x.enquadramento.alternado)).toBe(false);
    expect(d.conteudo.pedacos.map((x) => x.enquadramento.zoom)).toEqual(p.conteudo.pedacos.map((x) => x.enquadramento.zoom));
  });

  it("o estilo que pede liga, e trocar de estilo tira", () => {
    const { p } = rockV2();
    // um estilo com enquadramento alternado (o Agressivo novo vai usar); simulado pela operação direta + troca de estilo
    const a = aplicar(p, { tipo: "alternar_enquadramento", forca: 0.25 }, "cora", AGORA).projeto;
    const b = aplicar(a, { tipo: "estilo_de_edicao", estilo: "documentario" }, "cora", AGORA).projeto;
    expect(b.conteudo.pedacos.some((x) => x.enquadramento.alternado)).toBe(false);
  });
});
