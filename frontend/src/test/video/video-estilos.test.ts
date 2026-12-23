import { describe, expect, it } from "vitest";
import { aplicar } from "@/lib/video/operacoes";
import { catalogoParaAgentes, ESTILOS_DE_VIDEO, problemasDosEstilos } from "@/lib/video/estilos-de-video";
import { estiloDoPedaco } from "@/lib/video/linha-do-tempo";
import { AGORA, rockV2 } from "./fixtures/video-rock";

describe("estilos de vídeo (M4)", () => {
  it("todo preset cita look, transição e efeitos que existem", () => {
    expect(problemasDosEstilos()).toEqual([]);
  });

  it("aplica o pacote num passo só e desfaz inteiro", () => {
    const { p } = rockV2();
    const r = aplicar(p, { tipo: "estilo_de_video", estilo: "anuncio" }, "cora", AGORA);
    const c = r.projeto.conteudo;
    expect(c.estilo.preset).toBe(p.conteudo.estilo.preset); // a legenda não muda com o preset
    expect(c.estilo.video).toBe("anuncio");
    expect(estiloDoPedaco(r.projeto, c.pedacos[0].id).propriedades.imagem?.look).toBe("teal-laranja");
    expect(c.efeitos.filter((e) => e.receita === "progresso")).toHaveLength(1);
    const viradas = c.cenas.slice(1).map((cena) => c.pedacos.find((x) => x.cena === cena.id)!);
    for (const x of viradas) expect(x.transicao?.tipo).toBe("chicote");
    // trocar para um sem barra tira a barra; corte tira as transições
    const r2 = aplicar(r.projeto, { tipo: "estilo_de_video", estilo: "preto-e-branco" }, "cora", AGORA);
    expect(r2.projeto.conteudo.efeitos.some((e) => e.receita === "progresso")).toBe(false);
    const r3 = aplicar(r2.projeto, { tipo: "estilo_de_video", estilo: "dnia-reels" }, "cora", AGORA);
    expect(r3.projeto.conteudo.pedacos.every((x) => !x.transicao)).toBe(true);
    const d = aplicar(r.projeto, { tipo: "desfazer", passo: r.passo.id }, "rodrigo", AGORA);
    expect(d.projeto.conteudo.estilo.video).toBeUndefined();
    expect(() => aplicar(p, { tipo: "estilo_de_video", estilo: "xyz" }, "cora", AGORA)).toThrow(/anuncio/);
  });

  it("catálogo dos agentes traz estilos, efeitos com campos e opções", () => {
    const cat = catalogoParaAgentes();
    expect(cat.estilos_de_video.map((e) => e.id)).toEqual(expect.arrayContaining(Object.keys(ESTILOS_DE_VIDEO).filter((id) => id !== "dnia-reels")));
    const tela = cat.efeitos.find((e) => e.id === "tela-dividida")!;
    expect(tela.parametros.find((x) => x.chave === "lado")?.opcoes).toContain("esquerda");
    expect(cat.legendas.length).toBeGreaterThanOrEqual(16);
  });

  it("preset dn.ia (pacote) aplica a cor exata salva, a transição e a barra", () => {
    const { p } = rockV2();
    const pacote = { id: "dn-teste", nome: "Lançamento", descricao: "", quando: "", look: "dnia", imagem: { look: "dnia", contraste: 1.2 }, transicao: "zoom", progresso: true, efeitos: [], daEquipe: true };
    const r = aplicar(p, { tipo: "estilo_de_video", estilo: "dn-teste", pacote }, "rodrigo", AGORA);
    const c = r.projeto.conteudo;
    expect(c.estilo.video).toBe("dn-teste");
    expect(estiloDoPedaco(r.projeto, c.pedacos[0].id).propriedades.imagem).toEqual({ look: "dnia", contraste: 1.2 });
    expect(c.efeitos.some((e) => e.receita === "progresso")).toBe(true);
    expect(() => aplicar(p, { tipo: "estilo_de_video", estilo: "dn-xxx" }, "cora", AGORA)).toThrow(/preset/);
  });
});
