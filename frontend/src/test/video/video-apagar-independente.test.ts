import { describe, expect, it } from "vitest";
import { aplicar } from "@/lib/video/operacoes";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { montarBlocos } from "@/lib/video/legenda";
import { AGORA, rockV2 } from "./fixtures/video-rock";

describe("apagar na linha do tempo: cada faixa por si (08/10)", () => {
  it("apagar um bloco da legenda tira só o texto: vídeo, som e as outras legendas ficam no mesmo tempo", () => {
    const { p } = rockV2();
    const antes = linhaDoTempo(p);
    const bloco = montarBlocos(antes.legenda, 3)[2];
    const r = aplicar(p, { tipo: "texto_do_bloco", palavras: bloco.palavras.map((w) => ({ midia: w.midia, de: w.de_midia, texto: "" })) }, "rodrigo", AGORA);
    const depois = linhaDoTempo(r.projeto);
    expect(depois.duracao).toBe(antes.duracao);
    expect(depois.pedacos).toEqual(antes.pedacos);
    expect(depois.legenda).toHaveLength(antes.legenda.length - bloco.palavras.length);
    const resto = antes.legenda.filter((w) => !bloco.palavras.some((b) => b.midia === w.midia && b.de_midia === w.de_midia));
    expect(depois.legenda.map((w) => [w.texto, w.inicio])).toEqual(resto.map((w) => [w.texto, w.inicio]));
    expect(r.passo.resumo).toMatch(/apagou a legenda/);
  });

  it("apagar um trecho do vídeo pela tela leva o que está nele; o resto anda junto", () => {
    const { p } = rockV2();
    const [p1, p2, p3] = p.conteudo.pedacos;
    let x = aplicar(p, { tipo: "efeito", ancora: p2.id, deslocamento: 0.5, duracao: 1, receita: "flash" }, "rodrigo", AGORA).projeto;
    x = aplicar(x, { tipo: "efeito", ancora: p3.id, deslocamento: 0.5, duracao: 1, receita: "flash" }, "rodrigo", AGORA).projeto;
    const antes = linhaDoTempo(x);
    const dur2 = antes.pedacos[1].fim - antes.pedacos[1].inicio;
    const efeitoDepois = antes.efeitos.find((e) => e.ancora === p3.id)!;
    const r = aplicar(x, { tipo: "remover", id: p2.id, levar: true }, "rodrigo", AGORA);
    const depois = linhaDoTempo(r.projeto);
    expect(r.projeto.conteudo.efeitos.some((e) => e.ancora === p2.id)).toBe(false);
    expect(r.projeto.conteudo.efeitos).toHaveLength(x.conteudo.efeitos.length - 1);
    expect(depois.efeitos.find((e) => e.id === efeitoDepois.id)!.inicio).toBeCloseTo(efeitoDepois.inicio - dur2, 2);
    expect(depois.legenda.some((w) => w.pedaco === p2.id)).toBe(false);
    expect(depois.pedacos[0].id).toBe(p1.id);
    // sem levar (agentes), o que estava preso vai para o vizinho, como antes
    const semLevar = aplicar(x, { tipo: "remover", id: p2.id }, "cora", AGORA).projeto;
    expect(semLevar.conteudo.efeitos).toHaveLength(x.conteudo.efeitos.length);
  });
});
