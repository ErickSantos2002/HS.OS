import { describe, expect, it } from "vitest";
import { novoProjeto } from "@/lib/video/projeto";
import { aplicar, aplicarVarias } from "@/lib/video/operacoes";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";

function base() {
  let p = novoProjeto({ id: "t1", nome: "Teste", midias: [{ id: "m1", arquivo: "a.mp4", tipo: "video", duracao: 10 }, { id: "m2", arquivo: "n.m4a", nome: "narração", tipo: "audio", duracao: 3 }] });
  p = aplicar(p, { tipo: "montar", cenas: [{ nome: "c", pedacos: [{ midia: "m1", de: 0, ate: 8 }] }] }, "eu").projeto;
  return p;
}

describe("narração, capa e formato (04/10)", () => {
  it("por_som entra na linha do tempo no ponto certo e desfaz", () => {
    const p0 = base();
    const ped = p0.conteudo.pedacos[0].id;
    const r = aplicar(p0, { tipo: "por_som", ancora: ped, deslocamento: 2, midia: "m2", de: 0.5, ate: 2.5, volume: 0.8 }, "eu");
    const l = linhaDoTempo(r.projeto);
    expect(l.sons).toHaveLength(1);
    expect(l.sons[0].inicio).toBe(2);
    expect(l.sons[0].fim).toBe(4);
    const desfeito = aplicar(r.projeto, { tipo: "desfazer", passo: r.passo.id }, "eu").projeto;
    expect(desfeito.conteudo.sons).toHaveLength(0);
  });
  it("som não aceita imagem nem duração vazia", () => {
    const p0 = base();
    const ped = p0.conteudo.pedacos[0].id;
    expect(() => aplicar(p0, { tipo: "por_som", ancora: ped, deslocamento: 0, midia: "m2", de: 2, ate: 2 }, "eu")).toThrow();
  });
  it("capa por quadro e formato 4:5 com desfazer", () => {
    const p0 = base();
    const [a, b] = aplicarVarias(p0, [{ tipo: "capa", capa: { tempo: 3.25, titulo: "Oi", no_inicio: true } }, { tipo: "formato", largura: 1080, altura: 1350 }], "eu");
    expect(b.projeto.conteudo.capa).toEqual({ tempo: 3.25, titulo: "Oi", no_inicio: true });
    expect(b.projeto.saida.altura).toBe(1350);
    const volta = aplicar(b.projeto, { tipo: "desfazer", passo: b.passo.id }, "eu").projeto;
    expect(volta.saida.altura).toBe(1920);
    expect(a.passo.resumo).toContain("capa");
  });
});

describe("duplicar e presets/transições novos (04/10)", () => {
  it("duplicar trecho insere a cópia logo depois e empurra o resto", () => {
    const p0 = base();
    const ped = p0.conteudo.pedacos[0].id;
    const r = aplicar(p0, { tipo: "duplicar", id: ped }, "eu");
    const l = linhaDoTempo(r.projeto);
    expect(l.pedacos).toHaveLength(2);
    expect(l.duracao).toBe(16);
    expect(r.criado).toBe(l.pedacos[1].id);
  });
  it("duplicar som põe a cópia logo depois do original", () => {
    const p0 = base();
    const ped = p0.conteudo.pedacos[0].id;
    const r1 = aplicar(p0, { tipo: "por_som", ancora: ped, deslocamento: 1, midia: "m2", de: 0, ate: 2 }, "eu");
    const r2 = aplicar(r1.projeto, { tipo: "duplicar", id: r1.criado! }, "eu");
    const sons = linhaDoTempo(r2.projeto).sons;
    expect(sons.map((x) => [x.inicio, x.fim])).toEqual([[1, 3], [3, 5]]);
  });
  it("todo preset novo usa cor e transição que existem", async () => {
    const { problemasDosEstilos, ORDEM_DOS_ESTILOS_DE_VIDEO } = await import("@/lib/video/estilos-de-video");
    const { ORDEM_DAS_TRANSICOES, TRANSICOES } = await import("@/lib/video/transicoes");
    expect(problemasDosEstilos()).toEqual([]);
    expect(ORDEM_DOS_ESTILOS_DE_VIDEO).toHaveLength(26);
    expect(ORDEM_DAS_TRANSICOES.every((t) => TRANSICOES[t])).toBe(true);
    expect(ORDEM_DAS_TRANSICOES).toHaveLength(25); // 15/10: + mergulho
    expect(ORDEM_DAS_TRANSICOES.filter((t) => TRANSICOES[t].deEfeito)).toHaveLength(9);
  });
});

describe("inserir_trecho (04/10)", () => {
  it("põe o vídeo como trecho depois de outro, na mesma cena", () => {
    const p0 = base();
    const ped = p0.conteudo.pedacos[0].id;
    const r = aplicar(p0, { tipo: "inserir_trecho", midia: "m1", de: 1, ate: 3, depois_de: ped }, "eu");
    const l = linhaDoTempo(r.projeto);
    expect(l.pedacos.map((x) => x.id)).toEqual([ped, r.criado]);
    expect(l.duracao).toBe(10);
    expect(r.projeto.conteudo.cenas).toHaveLength(1);
  });
  it("com nova_cena cria a cena logo depois e não aceita áudio", () => {
    const p0 = base();
    const r = aplicar(p0, { tipo: "inserir_trecho", midia: "m1", nova_cena: "Abertura gerada" }, "eu");
    expect(r.projeto.conteudo.cenas.map((c) => c.nome)).toEqual(["c", "Abertura gerada"]);
    expect(linhaDoTempo(r.projeto).duracao).toBe(18);
    expect(() => aplicar(p0, { tipo: "inserir_trecho", midia: "m2" }, "eu")).toThrow();
  });
});
