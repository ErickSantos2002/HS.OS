// Antes do final (19/11): o que dá para pegar por foto e pelo roteiro, sem gastar um render.
import { describe, expect, it } from "vitest";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { aplicar } from "@/lib/video/operacoes";
import { conferenciaAutomatica, textoForaDoRoteiro } from "@/lib/video/roteiro-visual";
import { resumirTexto, type AmostraDeTexto } from "@/lib/video/texto-na-tela";
import { AGORA, rockV2 } from "./fixtures/video-rock";

const comNumero = (campos: { chave: string; valor: string }[]) => {
  const { p } = rockV2();
  const ped = p.conteudo.pedacos[0].id;
  const x = aplicar(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 4, receita: "motion", parametros: { modelo: "numero", campos_motion: campos } }, "cora", AGORA).projeto;
  const l = linhaDoTempo(x);
  return { l, e: l.efeitos.find((y) => y.receita === "motion")! };
};

describe("texto que não estava no roteiro aprovado", () => {
  const aprovado = (de: number) => [{ recurso: "motion", modelo: "numero", visual: "8 h por dia · só emitindo nota", de }];
  it("campo com texto que a pessoa não aprovou nem disse é acusado, com o texto", () => {
    const { l, e } = comNumero([{ chave: "valor", valor: "8" }, { chave: "sufixo", valor: "h" }, { chave: "rotulo", valor: "por dia · só emitindo nota" }, { chave: "frase", valor: "de trabalho braçal jogado fora" }, { chave: "antes", valor: "planilha" }]);
    const r = textoForaDoRoteiro(l, aprovado(e.inicio));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatch(/Número com barras/);
    expect(r[0]).toContain('"de trabalho braçal jogado fora"');
    expect(r[0]).toContain('"planilha"');
    expect(r[0]).not.toContain("emitindo");
    // e vira aviso da conferência
    expect(conferenciaAutomatica(l, null, { itens: aprovado(e.inicio), autor: "cora" }).avisos.join(" | ")).toMatch(/texto que não estava no roteiro aprovado nem foi dito/);
  });
  it("só o que foi aprovado: nenhum aviso; sufixo e campos curtos não contam", () => {
    const { l, e } = comNumero([{ chave: "valor", valor: "8" }, { chave: "sufixo", valor: "h" }, { chave: "rotulo", valor: "por dia · só emitindo nota" }]);
    expect(textoForaDoRoteiro(l, aprovado(e.inicio))).toEqual([]);
  });
  it("palavra dita pela pessoa naquele trecho vale como sabida", () => {
    const { l, e } = comNumero([{ chave: "valor", valor: "8" }, { chave: "rotulo", valor: "por dia · só emitindo nota" }]);
    const dita = l.legenda.find((w) => w.inicio >= e.inicio && w.texto.replace(/[^\p{L}]/gu, "").length >= 5)!;
    const comFala = { ...l, efeitos: l.efeitos.map((x) => (x.id === e.id ? { ...x, parametros: { ...x.parametros, campos_motion: [{ chave: "valor", valor: "8" }, { chave: "frase", valor: dita.texto }] } } : x)) };
    expect(textoForaDoRoteiro(comFala, aprovado(e.inicio))).toEqual([]);
  });
  it("sem momento do roteiro para aquele efeito (modo direto ou outro recurso), não compara", () => {
    const { l } = comNumero([{ chave: "frase", valor: "qualquer coisa inventada" }]);
    expect(textoForaDoRoteiro(l, [])).toEqual([]);
    expect(textoForaDoRoteiro(l, [{ recurso: "palavra-gigante", visual: "PROCESSO", de: 1 }])).toEqual([]);
  });
  it("cena de blocos: cada bloco é um texto e o nome do tipo não conta", () => {
    const { p } = rockV2();
    const ped = p.conteudo.pedacos[0].id;
    const x = aplicar(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 4, receita: "motion", parametros: { modelo: "blocos", campos_motion: [{ chave: "blocos", valor: "rotulo: resultado do mês | numero: 87% | texto: garantia vitalícia grátis" }] } }, "cora", AGORA).projeto;
    const l = linhaDoTempo(x), e = l.efeitos.find((y) => y.receita === "motion")!;
    const r = textoForaDoRoteiro(l, [{ recurso: "motion", modelo: "blocos", visual: "87% · resultado do mês", de: e.inicio }]);
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('"garantia vitalícia grátis"');
    expect(r[0]).not.toContain("resultado");
  });
});

describe("medida do texto por fotos soltas", () => {
  const leg = { caixa: { x: 0.2, y: 0.66, w: 0.6, h: 0.06 }, linhas: 1, palavras: 3, palavras_na_ultima: 3, ultima_linha: 1, texto: "a gente consegue", familias: ["Sora"], cores: ["rgb(255,255,255)"] };
  const emCima = { id: "e1", receita: "cta", atras: false, caixas: [{ x: 0.25, y: 0.65, w: 0.5, h: 0.07 }], textos: ["Bate-papo"], familias: ["Sora"], cores: ["rgb(255,255,255)"], texto: "Bate-papo" };
  const foto = (t: number, familias: string[]): AmostraDeTexto => ({ t, legenda: leg, efeitos: [{ id: `e${t}`, receita: "motion", atras: false, caixas: [{ x: 0.1, y: 0.1, w: 0.5, h: 0.1 }], familias, cores: ["rgb(255,255,255)"], texto: "x" }] });
  it("numa foto só, texto em cima da legenda já conta (no render pede duas medições seguidas)", () => {
    const a: AmostraDeTexto[] = [{ t: 38, legenda: leg, efeitos: [emCima] }];
    expect(resumirTexto(a, 0.5).colisoes).toHaveLength(0);
    const r = resumirTexto(a, 2, { fotos: true });
    expect(r.colisoes).toHaveLength(1);
    expect(r.colisoes[0]).toMatchObject({ efeito: "e1", de: 38 });
  });
  it("as letras de fotos diferentes somam: quatro famílias no vídeo viram aviso antes de gerar", () => {
    const r = resumirTexto([foto(2, ["Rajdhani"]), foto(8, ["Playfair Display"]), foto(15, ["JetBrains Mono"])], 2, { fotos: true });
    expect(r.familias.map((f) => f.familia).sort()).toEqual(["JetBrains Mono", "Playfair Display", "Rajdhani", "Sora"]);
    expect(r.familias.every((f) => f.segundos >= 1.5)).toBe(true);
    const { p } = rockV2();
    expect(conferenciaAutomatica(linhaDoTempo(p), null, null, { texto: r }).avisos.join(" | ")).toMatch(/4 letras diferentes no vídeo/);
  });
});
