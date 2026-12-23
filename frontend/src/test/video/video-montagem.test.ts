import { describe, expect, it } from "vitest";
import { aplicarProposta, proporMontagem, type Analise, type EscolhaDeCena } from "@/lib/video/montagem";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { novoProjeto } from "@/lib/video/projeto";
import analiseJson from "./fixtures/video-rock-analise.json";

const analise = analiseJson as unknown as Analise;
const REGRAS = { agentes: ["Rock", "Kira", "Milo", "Lia", "Cora"], duracao_maxima: 45 };

// O que a Cora escolheria com o briefing do Rock (até 45 s, nome da vendedora sai):
// a mesma montagem que o Rodrigo aprovou em 02/10, dita em frases da análise.
const ESCOLHA: EscolhaDeCena[] = [
  { nome: "Gancho", itens: ["f2"] },
  { nome: "Apresenta o Rock", itens: ["f3", "f4"] },
  { nome: "A pergunta", itens: ["f6", "f7", "f8", "f9", "f10"] },
  { nome: "Vai até o CRM", itens: [{ frase: "f12", ate_palavra: "CRM" }] },
  { nome: "O que achou", itens: ["f16", "f19", "f20"] },
  { nome: "Gaps, roteiro e script", itens: ["f21", "f22"] },
  { nome: "Sênior 24 por 7", itens: ["f23", "f24", "f25"] },
  { nome: "Convite", itens: [{ frase: "f27", ate_palavra: "empresa" }, { frase: "f31", de_palavra: "clica", ate_palavra: "Rock" }] },
];

const projetoDoRock = () => novoProjeto({ id: "rock", nome: "Rock", midias: [{ id: "rock", arquivo: "rock-bruto.mov", tipo: "video",
  duracao: analise.duracao, transcricao: analise.palavras }] });

describe("montagem a partir da análise — o bruto do Rock", () => {
  const proposta = proporMontagem([analise], ESCOLHA, REGRAS);

  it("chega perto da montagem aprovada e cabe no briefing", () => {
    expect(proposta.duracao).toBeLessThanOrEqual(45);
    expect(proposta.duracao).toBeGreaterThan(38);
    expect(proposta.avisos).toEqual([]);
    expect(proposta.perguntas).toEqual([]);
    expect(proposta.montar.cenas.map((c) => c.nome)).toHaveLength(8);
  });

  it("tira as pausas de digitação da pergunta (na tela) e corta no limite da palavra", () => {
    const pergunta = proposta.montar.cenas[2].pedacos;
    expect(pergunta.length).toBeGreaterThanOrEqual(4);
    const dur = pergunta.reduce((s, p) => s + p.ate - p.de, 0);
    expect(dur).toBeLessThan(8);           // eram 11 s com as pausas
    expect(pergunta.every((p) => p.enquadramento?.zoom === 1.28)).toBe(true); // é tela: ganha zoom
  });

  it("o nome da vendedora não entra", () => {
    const p = aplicarProposta(projetoDoRock(), proposta, "cora");
    const fala = linhaDoTempo(p).legenda.map((w) => w.texto).join(" ");
    expect(fala).not.toMatch(/Fulana|vendedora/);
    expect(fala).toContain("leads evaporando");
    expect(proposta.fora.find((f) => f.frase === "f17")?.texto).toMatch(/Fulana/);
  });

  it("sugere tela de apoio onde a câmera gira — os mesmos dois lugares cobertos à mão na V2", () => {
    const p = aplicarProposta(projetoDoRock(), proposta, "cora");
    const t = linhaDoTempo(p);
    const naGancho = t.apoios.find((a) => a.inicio < 5);
    const noFimDosGaps = t.apoios.find((a) => a.inicio > 25 && a.inicio < 35);
    expect(naGancho?.inicio).toBeGreaterThan(1.5);
    expect(naGancho?.inicio).toBeLessThan(3.3);
    expect(noFimDosGaps).toBeTruthy();
    expect(naGancho?.motivo).toMatch(/sai do rosto/);
    // a tela de apoio vem de um trecho que não está no vídeo
    for (const a of t.apoios) expect(t.pedacos.some((x) => a.de < x.ate && a.ate > x.de)).toBe(false);
  });

  it("todo o caminho fica no histórico, pela Cora", () => {
    const p = aplicarProposta(projetoDoRock(), proposta, "cora");
    expect(p.historico[0].operacao).toBe("montar");
    expect(p.historico.slice(1).every((h) => h.operacao === "por_apoio" && h.autor === "cora")).toBe(true);
  });
});

describe("regras da montagem", () => {
  it("nunca corta pedido a agente sem perguntar", () => {
    const sem = ESCOLHA.filter((c) => c.nome !== "A pergunta");
    const r = proporMontagem([analise], sem, REGRAS);
    expect(r.perguntas.join(" ")).toMatch(/pedido ao Rock/);
  });

  it("avisa quando o briefing protege um trecho que ficou de fora", () => {
    const r = proporMontagem([analise], ESCOLHA, { ...REGRAS, nao_pode_sair: ["debater com ele"] });
    expect(r.avisos.join(" ")).toMatch(/debater com ele/);
  });

  it("avisa quando passa da duração do briefing", () => {
    const r = proporMontagem([analise], [...ESCOLHA, { nome: "Extra", itens: ["f26", "f29", "f30"] }], REGRAS);
    expect(r.avisos.join(" ")).toMatch(/até 45 s/);
  });

  it("recusa palavra que não está na frase", () => {
    expect(() => proporMontagem([analise], [{ nome: "X", itens: [{ frase: "f12", ate_palavra: "Kira" }] }], REGRAS)).toThrow(/Kira/);
  });
});

describe("palavra esticada pelo Whisper (05/10)", () => {
  // "alcança" marcada de 173,1 a 174,58: a fala acabou ~173,7 e depois veio a careta, sem pausa no meio
  const a: Analise = { versao: 1, midia: "m1", arquivo: "x.mov", duracao: 180, pausas: [], planos: [{ de: 0, ate: 180, tipo: "rosto", mexendo: false }],
    palavras: [{ de: 170.3, ate: 170.5, texto: "um" }, { de: 170.5, ate: 170.8, texto: "nível" }, { de: 172.64, ate: 173.1, texto: "nem" }, { de: 173.1, ate: 174.58, texto: "alcança." }],
    frases: [{ id: "f1", de: 170.3, ate: 174.58, texto: "um nível nem alcança.", palavras: [0, 3] }] };
  it("o corte para logo depois do tamanho da palavra, antes da reação", () => {
    const p = proporMontagem([a], [{ nome: "x", itens: ["f1"] }]);
    const fim = p.montar.cenas[0].pedacos.at(-1)!.ate;
    expect(fim).toBeLessThanOrEqual(173.85);
    expect(fim).toBeGreaterThan(173.6);
  });
});

describe("velocidade da fala (05/10)", () => {
  it("2× encurta o pedaço, a legenda e mantém o efeito no mesmo ponto da fala", async () => {
    const { aplicarVarias } = await import("@/lib/video/operacoes");
    const { linhaDoTempo, midiaEm, tempoEm } = await import("@/lib/video/linha-do-tempo");
    let p = novoProjeto({ id: "v", nome: "v", midias: [{ id: "m1", arquivo: "a.mp4", tipo: "video", duracao: 20,
      transcricao: [{ de: 2, ate: 2.4, texto: "um" }, { de: 6, ate: 6.4, texto: "dois" }] }] });
    p = aplicarVarias(p, [{ tipo: "montar", cenas: [{ nome: "a", pedacos: [{ midia: "m1", de: 2, ate: 8 }] }, { nome: "b", pedacos: [{ midia: "m1", de: 10, ate: 12 }] }] }], "t").at(-1)!.projeto;
    const p1 = p.conteudo.pedacos[0].id;
    p = aplicarVarias(p, [{ tipo: "efeito", receita: "flash", ancora: p1, deslocamento: 4, duracao: 1 } as never], "t").at(-1)!.projeto;
    p = aplicarVarias(p, [{ tipo: "velocidade", alvo: "voz", velocidade: 2 }], "t").at(-1)!.projeto;
    const l = linhaDoTempo(p);
    expect(l.duracao).toBe(4);
    expect(l.pedacos[1].inicio).toBe(3);
    expect(l.legenda.find((w) => w.texto === "dois")!.inicio).toBe(2);
    expect(l.efeitos[0].inicio).toBe(2); // estava em 4 s da fala (mídia 6 s) → agora em 2 s
    expect(midiaEm(l.pedacos[0], 1.5)).toBe(5);
    expect(tempoEm(l.pedacos[1], 11)).toBe(3.5);
    p = aplicarVarias(p, [{ tipo: "velocidade", alvo: "voz", velocidade: 1 }], "t").at(-1)!.projeto;
    expect(linhaDoTempo(p).duracao).toBe(8);
    expect(p.conteudo.pedacos[0].velocidade).toBeUndefined();
  });
});

describe("transcrever de novo um trecho (05/10)", () => {
  it("troca só as palavras de dentro do trecho e não invade a palavra de antes", async () => {
    const { aplicarVarias } = await import("@/lib/video/operacoes");
    const pal = [{ de: 510.08, ate: 511.08, texto: "A" }, { de: 511.08, ate: 511.78, texto: "produtividade" }, { de: 511.78, ate: 512.46, texto: "individual" },
      { de: 512.46, ate: 515.4, texto: "é" }, { de: 515.4, ate: 515.5, texto: "a" }, { de: 515.5, ate: 515.98, texto: "pessoa" }, { de: 520, ate: 520.4, texto: "fim" }];
    let p = novoProjeto({ id: "r", nome: "r", midias: [{ id: "m1", arquivo: "a.mov", tipo: "video", duracao: 600, transcricao: pal }] });
    const novas = [{ de: 510.3, ate: 511.74, texto: "produtividade" }, { de: 511.74, ate: 512.52, texto: "individual," }, { de: 513.92, ate: 514.62, texto: "produtividade" },
      { de: 514.62, ate: 515.18, texto: "individual" }, { de: 515.18, ate: 515.5, texto: "é" }, { de: 515.5, ate: 515.72, texto: "a" }, { de: 515.72, ate: 516, texto: "pessoa" },
      { de: 517.1, ate: 517.48, texto: "coisa" }];
    p = aplicarVarias(p, [{ tipo: "trocar_transcricao", midia: "m1", de: 510.3, ate: 517.5, palavras: novas }], "cora").at(-1)!.projeto;
    const t = p.midias[0].transcricao;
    expect(t.map((w) => w.texto)).toEqual(["A", "produtividade", "individual,", "produtividade", "individual", "é", "a", "pessoa", "fim"]);
    expect(t[1].de).toBeGreaterThanOrEqual(511.08); // não invade o "A" que ficou
    expect(t.find((w) => w.texto === "é")!.ate - t.find((w) => w.texto === "é")!.de).toBeLessThan(0.5);
  });
});

describe("começo da frase (16/10, teste com IMG_3077)", () => {
  const base = (palavras: { de: number; ate: number; texto: string }[], pausas: { de: number; ate: number }[] = []): Analise => ({
    versao: 1, midia: "m1", arquivo: "x.mov", duracao: 60, pausas, planos: [{ de: 0, ate: 60, tipo: "rosto", mexendo: false }],
    palavras, frases: [{ id: "f1", de: palavras[0].de, ate: palavras.at(-1)!.ate, texto: palavras.map((w) => w.texto).join(" "), palavras: [0, palavras.length - 1] }] });
  it("palavra curta esticada pelo Whisper não perde o começo da fala (\"Mas isso\")", () => {
    const a = base([{ de: 53.86, ate: 54.6, texto: "Mas" }, { de: 54.6, ate: 54.9, texto: "isso" }]);
    const de = proporMontagem([a], [{ nome: "x", itens: ["f1"] }]).montar.cenas[0].pedacos[0].de;
    expect(de).toBeLessThanOrEqual(53.86);
  });
  it("com silêncio dentro do começo da palavra, a fala começa no fim do silêncio", () => {
    const a = base([{ de: 10, ate: 11.4, texto: "Olha" }, { de: 11.4, ate: 11.8, texto: "aqui" }], [{ de: 9.5, ate: 10.9 }]);
    const de = proporMontagem([a], [{ nome: "x", itens: ["f1"] }]).montar.cenas[0].pedacos[0].de;
    expect(de).toBeGreaterThan(10.7);
    expect(de).toBeLessThan(10.9);
  });
});
