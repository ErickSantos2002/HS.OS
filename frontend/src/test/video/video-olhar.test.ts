// Olhar a edição (18/11): fotos do vídeo editado nos segundos escolhidos, sem gerar vídeo. Aqui, a parte que não
// precisa de máquina: que segundos fotografar, o que está na tela em cada um e o pedido que chega ao serviço.
import { describe, expect, it } from "vitest";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { montarBlocos } from "@/lib/video/legenda";
import { PRESETS } from "@/lib/video/presets";
import { aplicar } from "@/lib/video/operacoes";
import { conferenciaAutomatica } from "@/lib/video/roteiro-visual";
import { MAX_DE_FOTOS, larguraDaFoto, momentosParaOlhar, naTelaEm } from "@/lib/video/olhar";
import { montarPedido, parametros } from "../../../../estudio-video/ferramenta.mjs";
import { AGORA, rockV2 } from "./fixtures/video-rock";

const comEfeitos = () => {
  const { p } = rockV2();
  const ped = p.conteudo.pedacos[0].id;
  const a = aplicar(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 3, receita: "palavra-gigante", parametros: { titulo: "PROCESSO", destaque: "-" } }, "cora", AGORA);
  const b = aplicar(a.projeto, { tipo: "efeito", ancora: ped, deslocamento: 5, duracao: 2.5, receita: "nome-cargo", parametros: { titulo: "Rock", subtitulo: "mind de vendas" } }, "cora", AGORA);
  return { p: b.projeto, linha: linhaDoTempo(b.projeto) };
};

describe("que segundos fotografar", () => {
  it("segundos pedidos: em ordem, sem repetir e dentro do vídeo", () => {
    const { linha } = comEfeitos();
    const m = momentosParaOlhar(linha, { tempos: [5, 1.004, 1, 9999] });
    expect(m.map((x) => x.t)).toEqual([1, 5, +(linha.duracao - 0.1).toFixed(2)]);
    expect(m[0].rotulo).toBe("1.0s");
    expect(() => momentosParaOlhar(linha, { tempos: Array.from({ length: MAX_DE_FOTOS + 1 }, (_, i) => i) })).toThrow(/no máximo 12/);
  });
  it("efeito: fotos da entrada à saída, todas dentro dele", () => {
    const { linha } = comEfeitos();
    const e = linha.efeitos.find((x) => x.receita === "palavra-gigante")!;
    const m = momentosParaOlhar(linha, { efeito: e.id });
    expect(m).toHaveLength(4); // 3 s de efeito = 4 fotos
    expect(m.every((x) => x.t > e.inicio && x.t < e.fim)).toBe(true);
    expect(m[0].t - e.inicio).toBeLessThan(0.2);
    expect(e.fim - m[3].t).toBeLessThan(0.2);
    expect(momentosParaOlhar(linha, { efeito: e.id, quadros: 1 })).toHaveLength(1);
    expect(() => momentosParaOlhar(linha, { efeito: "e999" })).toThrow(/não existe/);
  });
  it("trecho: fotos espalhadas por igual", () => {
    const { linha } = comEfeitos();
    expect(momentosParaOlhar(linha, { de: 0, ate: 12, quadros: 6 }).map((x) => x.t)).toEqual([1, 3, 5, 7, 9, 11]);
  });
  it("sem pedir nada: o começo do vídeo e uma foto por efeito, depois da entrada", () => {
    const { linha } = comEfeitos();
    const m = momentosParaOlhar(linha);
    const [gigante, nome] = ["palavra-gigante", "nome-cargo"].map((r) => linha.efeitos.find((x) => x.receita === r)!);
    expect(m.map((x) => x.t)).toEqual([0.5, +(gigante.inicio + 1.2).toFixed(2), +(nome.inicio + 1.2).toFixed(2)]);
    // vídeo sem efeito nenhum: seis fotos espalhadas
    expect(momentosParaOlhar(linhaDoTempo(rockV2().p))).toHaveLength(6);
  });
  it("o esquema estrito manda tudo zerado: vale como não pedir nada", () => {
    const { linha } = comEfeitos();
    expect(momentosParaOlhar(linha, { tempos: [], efeito: "", de: 0, ate: 0, quadros: 0 })).toEqual(momentosParaOlhar(linha));
  });
});

describe("o que está na tela em cada foto", () => {
  it("diz o efeito (com o id para ajustar), a legenda e o trecho", () => {
    const { p, linha } = comEfeitos();
    const cena = new Map(p.conteudo.pedacos.map((x) => [x.id, x.cena]));
    const blocos = montarBlocos(linha.legenda, PRESETS.moderno.legenda, (id) => cena.get(id) ?? id);
    const gigante = linha.efeitos.find((x) => x.receita === "palavra-gigante")!;
    const t = gigante.inicio + 1;
    const r = naTelaEm(linha, blocos, t);
    expect(r.efeitos).toEqual([{ id: gigante.id, nome: "Palavra gigante" }]);
    expect(r.pedaco).toBe(linha.pedacos.find((x) => t >= x.inicio && t < x.fim)!.id);
    const bloco = blocos.find((b) => t >= b.inicio && t < b.fim);
    expect(r.legenda).toBe(bloco ? bloco.palavras.map((w) => w.texto).join(" ") : null);
    // fora de qualquer efeito
    expect(naTelaEm(linha, blocos, linha.duracao - 0.2).efeitos).toEqual([]);
  });
});

describe("tamanho das fotos", () => {
  it("uma foto sai grande; muitas saem pequenas para não pesar na conversa", () => {
    expect(larguraDaFoto(1)).toBe(540);
    expect(larguraDaFoto(3)).toBe(360);
    expect(larguraDaFoto(6)).toBe(270);
    expect(larguraDaFoto(12)).toBe(230);
    expect(larguraDaFoto(12, true)).toBeGreaterThan(larguraDaFoto(12)); // vídeo deitado
  });
});

describe("pedido que chega ao serviço", () => {
  it("a ferramenta declara a ação e os segundos", () => {
    expect(parametros.properties.acao.enum).toContain("olhar");
    expect(parametros.properties.tempos.items.type).toBe("number");
  });
  it("lista de segundos vazia sai do pedido; a preenchida fica", () => {
    expect(montarPedido({ acao: "olhar", projeto: "x", tempos: [] }).tempos).toBeUndefined();
    expect(montarPedido({ acao: "olhar", projeto: "x", tempos: [0, 3.5, "7"] }).tempos).toEqual([0, 3.5, 7]);
  });
});

describe("aviso de dois recursos iguais seguidos", () => {
  const cena = (codigo: string) => ({ codigo, por_cima: true });
  it("cenas escritas à mão não contam como iguais (cada uma é um desenho)", () => {
    const { p } = rockV2();
    const ped = p.conteudo.pedacos[0].id;
    let x = aplicar(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 2, receita: "motion", parametros: cena("<div>um</div><script>function montar(c){} function desenhar(t,d){}</script>") }, "cora", AGORA).projeto;
    x = aplicar(x, { tipo: "efeito", ancora: ped, deslocamento: 4, duracao: 2, receita: "motion", parametros: cena("<div>dois</div><script>function montar(c){} function desenhar(t,d){}</script>") }, "cora", AGORA).projeto;
    expect(conferenciaAutomatica(linhaDoTempo(x), null, null).avisos.join(" | ")).not.toMatch(/dois iguais seguidos/);
  });
  it("o mesmo modelo de cena duas vezes seguidas continua avisando", () => {
    const { p } = rockV2();
    const ped = p.conteudo.pedacos[0].id;
    let x = aplicar(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 2, receita: "motion", parametros: { modelo: "numero" } }, "cora", AGORA).projeto;
    x = aplicar(x, { tipo: "efeito", ancora: ped, deslocamento: 4, duracao: 2, receita: "motion", parametros: { modelo: "numero" } }, "cora", AGORA).projeto;
    expect(conferenciaAutomatica(linhaDoTempo(x), null, null).avisos.join(" | ")).toMatch(/dois iguais seguidos/);
  });
});

describe("cena de blocos (o modelo que substitui a cena escrita à mão)", () => {
  it("está no catálogo, com o campo dos blocos e código que roda", async () => {
    const { MODELOS_DE_MOTION, catalogoDeMotion } = await import("@/lib/video/motion");
    const m = MODELOS_DE_MOTION.blocos;
    expect(m.campos.map((c) => c.chave)).toEqual(["blocos", "alinhamento", "posicao", "imagem", "logo", "cor", "fundo"]);
    // campo de opção nasce vazio: com texto de fábrica, a conferência acusaria "texto de exemplo" em toda cena
    expect(m.campos.filter((c) => c.tipo === "texto" && c.valor).map((c) => c.chave)).toEqual(["blocos"]);
    // uma letra (a do kit) mais a serifada do destaque: mais que isso vira aviso de "letras demais" em todo vídeo
    expect(m.codigo).not.toContain("JetBrains Mono");
    expect(catalogoDeMotion(false).modelos.some((x) => x.id === "blocos")).toBe(true);
    const js = /<script>([\s\S]*)<\/script>/.exec(m.codigo)![1];
    expect(() => new Function(js)).not.toThrow();
    expect(js).toContain("function montar(c)");
    expect(js).toContain("function desenhar(t, dur)");
    // sem animação por relógio: tudo sai do tempo t (senão o final difere da prévia)
    expect(m.codigo).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|@keyframes/);
  });
  it("duas cenas de blocos seguidas não viram aviso de recurso repetido", () => {
    const { p } = rockV2();
    const ped = p.conteudo.pedacos[0].id;
    const cena = (blocos: string) => ({ modelo: "blocos", campos_motion: [{ chave: "blocos", valor: blocos }] });
    let x = aplicar(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 2, receita: "motion", parametros: cena("titulo: um") }, "cora", AGORA).projeto;
    x = aplicar(x, { tipo: "efeito", ancora: ped, deslocamento: 4, duracao: 2, receita: "motion", parametros: cena("numero: 52%") }, "cora", AGORA).projeto;
    const avisos = conferenciaAutomatica(linhaDoTempo(x), null, null).avisos.join(" | ");
    expect(avisos).not.toMatch(/dois iguais seguidos/);
    expect(avisos).not.toMatch(/texto de exemplo do modelo/); // os blocos foram trocados; alinhamento e posição não contam
  });
});
