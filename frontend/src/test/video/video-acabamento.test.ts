// Acabamento conferido por máquina (14/11): legenda em no máximo duas linhas, texto medido no render e ritmo do estilo.
import { describe, expect, it } from "vitest";
import { linhaDoTempo, type LinhaDoTempo, type PalavraNoTempo } from "@/lib/video/linha-do-tempo";
import { legendaContaLinhas, linhasEstimadas, montarBlocos } from "@/lib/video/legenda";
import { PRESETS } from "@/lib/video/presets";
import { RECEITAS, escondeLegenda } from "@/lib/video/efeitos";
import { cobreALegenda, familiaPrincipal, resumirTexto, tomDaCor, type AmostraDeTexto, type LegendaNaTela, type TextoDoEfeito } from "@/lib/video/texto-na-tela";
import { conferenciaAutomatica, maiorTrechoParado, mudancasDeImagem } from "@/lib/video/roteiro-visual";
import { ritmoDoEstilo } from "@/lib/video/estilos-de-edicao";
import { aplicar } from "@/lib/video/operacoes";
import { AGORA, rockV2 } from "./fixtures/video-rock";

const fala = (texto: string): PalavraNoTempo[] => texto.split(" ").map((t, i) => ({ midia: "m", de_midia: i * 0.4, ate_midia: i * 0.4 + 0.35, inicio: i * 0.4, fim: i * 0.4 + 0.35, texto: t, pedaco: "p", corrigida: false, destaque: false }));

describe("legenda em no máximo duas linhas", () => {
  const frase = fala("iria demorar provavelmente algumas semanas para desenvolver internamente responsabilidades compartilhadas");
  it("com o preset, o bloco fecha antes da palavra que abriria a 3ª linha", () => {
    const leg = PRESETS.moderno.legenda;
    const antes = montarBlocos(frase, leg.palavras_por_bloco), agora = montarBlocos(frase, leg);
    expect(antes.some((b) => linhasEstimadas(b.palavras, leg) > 2)).toBe(true);
    expect(agora.every((b) => linhasEstimadas(b.palavras, leg) <= 2)).toBe(true);
    expect(agora.flatMap((b) => b.palavras.map((w) => w.texto))).toEqual(frase.map((w) => w.texto)); // nenhuma palavra se perde
    expect(agora.every((b) => b.palavras.length <= leg.palavras_por_bloco)).toBe(true);
  });
  it("frase de palavras curtas continua com os blocos de sempre", () => {
    const curta = fala("e o que a gente faz com isso é bem simples de ver");
    const leg = PRESETS.moderno.legenda;
    expect(montarBlocos(curta, leg).map((b) => b.palavras.length)).toEqual(montarBlocos(curta, leg.palavras_por_bloco).map((b) => b.palavras.length));
  });
  it("legenda que monta as linhas à mão ou em caixa por bloco fica de fora", () => {
    expect(legendaContaLinhas(PRESETS.moderno.legenda)).toBe(true);
    expect(legendaContaLinhas(PRESETS.documentario.legenda)).toBe(false); // em camadas
    expect(legendaContaLinhas(PRESETS.digitacao.legenda)).toBe(false); // caixa por bloco
    expect(legendaContaLinhas(PRESETS["uma-palavra"].legenda)).toBe(false);
    const leg = PRESETS.digitacao.legenda;
    expect(montarBlocos(frase, leg).map((b) => b.palavras.length)).toEqual(montarBlocos(frase, leg.palavras_por_bloco).map((b) => b.palavras.length));
  });
});

const leg = (extra: Partial<LegendaNaTela> = {}): LegendaNaTela => ({ caixa: { x: 0.2, y: 0.66, w: 0.6, h: 0.06 }, linhas: 1, palavras: 3, palavras_na_ultima: 3, ultima_linha: 1, texto: "a gente consegue", familias: ["Sora"], cores: ["rgb(255, 255, 255)"], ...extra });
const efeito = (id: string, y: number, extra: Partial<TextoDoEfeito> = {}): TextoDoEfeito => ({ id, receita: "motion", atras: false, caixas: [{ x: 0.3, y: 0.2, w: 0.4, h: 0.03 }, { x: 0.25, y, w: 0.5, h: 0.05 }], textos: ["A DASH PRONTA", "2 minutos"], familias: ["Rajdhani"], cores: ["rgb(255, 212, 59)"], texto: "A DASH PRONTA 2 minutos", ...extra });
const amostra = (t: number, legenda: LegendaNaTela | null, efeitos: TextoDoEfeito[] = []): AmostraDeTexto => ({ t, legenda, efeitos });

describe("raio-x do texto: a conta", () => {
  it("texto do efeito cobre a legenda quando cruza 20% da menor caixa", () => {
    expect(cobreALegenda({ x: 0.2, y: 0.66, w: 0.6, h: 0.06 }, [{ x: 0.25, y: 0.67, w: 0.5, h: 0.05 }])).toBe(true);
    expect(cobreALegenda({ x: 0.2, y: 0.66, w: 0.6, h: 0.06 }, [{ x: 0.25, y: 0.3, w: 0.5, h: 0.05 }])).toBe(false);
    expect(cobreALegenda({ x: 0.2, y: 0.66, w: 0.6, h: 0.06 }, [{ x: 0.25, y: 0.715, w: 0.5, h: 0.05 }])).toBe(false); // só encosta
  });
  it("colisão só conta com duas medições seguidas, diz o pedaço que cobre e ignora o que está atrás da pessoa", () => {
    const r = resumirTexto([
      amostra(0, leg()), amostra(0.5, leg(), [efeito("fx1", 0.67)]), amostra(1, leg(), [efeito("fx1", 0.67)]), amostra(1.5, leg(), [efeito("fx1", 0.3)]),
      amostra(2, leg(), [efeito("fx2", 0.67)]), amostra(2.5, leg()), // uma medição só: é a animação passando
      amostra(3, leg(), [efeito("fx3", 0.67, { atras: true })]), amostra(3.5, leg(), [efeito("fx3", 0.67, { atras: true })]),
      amostra(4, null, [efeito("fx4", 0.67)]), amostra(4.5, null, [efeito("fx4", 0.67)]), // legenda escondida: não há briga
    ], 0.5);
    expect(r.colisoes).toEqual([{ efeito: "fx1", receita: "motion", de: 0.5, ate: 1.5, texto: "2 minutos" }]);
  });
  it("legenda em 3 linhas e palavra sozinha embaixo, uma vez por frase; fora quando as linhas são feitas à mão", () => {
    const amostras = [
      amostra(0, leg({ linhas: 3, texto: "iria demorar provavelmente algumas" })), amostra(0.5, leg({ linhas: 3, texto: "iria demorar provavelmente algumas" })),
      amostra(1, leg({ linhas: 2, palavras: 4, palavras_na_ultima: 1, ultima_linha: 0.2, texto: "um super agente de" })),
      amostra(1.5, leg({ linhas: 2, palavras: 3, palavras_na_ultima: 1, ultima_linha: 0.8, texto: "em dois minutos mostrando" })), // palavra comprida sozinha: quebra boa
    ];
    const r = resumirTexto(amostras, 0.5);
    expect(r.legenda.tres_linhas).toEqual([{ t: 0, texto: "iria demorar provavelmente algumas" }]);
    expect(r.legenda.orfas).toEqual([{ t: 1, texto: "um super agente de" }]);
    expect(resumirTexto(amostras, 0.5, { linhasDaLegenda: false }).legenda).toEqual({ tres_linhas: [], orfas: [] });
  });
  it("letras e cores: quanto tempo e onde; branco, preto e cinza não são cor de destaque", () => {
    const r = resumirTexto([amostra(0, leg(), [efeito("fx1", 0.3)]), amostra(0.5, leg(), [efeito("fx1", 0.3)]), amostra(1, leg({ cores: ["rgb(255, 255, 255)", "rgb(255, 138, 61)"] }))], 0.5);
    expect(r.familias).toEqual([{ familia: "Sora", segundos: 1.5, onde: ["legenda"] }, { familia: "Rajdhani", segundos: 1, onde: ["fx1"] }]);
    expect(r.cores).toEqual([{ cor: "#FFD43B", segundos: 1, onde: ["fx1"] }, { cor: "#FF8A3D", segundos: 0.5, onde: ["legenda"] }]);
    expect([tomDaCor("rgb(255, 255, 255)"), tomDaCor("rgb(10, 10, 10)"), tomDaCor("rgb(120, 120, 124)"), tomDaCor("rgba(61, 97, 255, 0.2)")]).toEqual([null, null, null, null]);
    expect(tomDaCor("rgb(61, 97, 255)")).not.toBe(tomDaCor("rgb(255, 212, 59)"));
    expect(tomDaCor("rgb(61, 97, 255)")).toBe(tomDaCor("rgb(40, 80, 230)")); // dois azuis: o mesmo tom
    expect(familiaPrincipal('"Plus Jakarta Sans", system-ui, sans-serif')).toBe("Plus Jakarta Sans");
  });
});

describe("conferência: avisos do acabamento", () => {
  const comEfeito = () => {
    const { p } = rockV2();
    const q = aplicar(p, { tipo: "efeito", ancora: p.conteudo.pedacos[0].id, deslocamento: 1, duracao: 3, receita: "palavra-gigante", parametros: { titulo: "PROCESSO", destaque: "-" } }, "cora", AGORA).projeto;
    return { p: q, id: q.conteudo.efeitos[0].id };
  };
  it("texto em cima da legenda, legenda em 3 linhas, letras e cores demais viram aviso com o nome do efeito e o tempo", () => {
    const { p, id } = comEfeito();
    const { avisos } = conferenciaAutomatica(linhaDoTempo(p), null, null, { texto: {
      colisoes: [{ efeito: id, receita: "palavra-gigante", de: 1.5, ate: 4, texto: "PROCESSO" }],
      legenda: { tres_linhas: [{ t: 12, texto: "iria demorar provavelmente algumas" }], orfas: [] },
      familias: [{ familia: "Sora", segundos: 40, onde: ["legenda"] }, { familia: "Anton", segundos: 3, onde: [id] }, { familia: "Space Mono", segundos: 2, onde: [id] }, { familia: "Poppins", segundos: 0.5, onde: [id] }],
      cores: [{ cor: "#3D61FF", segundos: 30, onde: ["legenda"] }, { cor: "#FFD43B", segundos: 3, onde: [id] }],
    } });
    expect(avisos).toContain('texto em cima da legenda: Palavra gigante em 0:01 ("PROCESSO") — esconda a legenda nesse efeito (esconde_legenda: "sim") ou mude o efeito de lugar');
    expect(avisos.find((a) => a.startsWith("legenda em 3 linhas"))).toContain('"iria demorar provavelmente algumas" em 0:12');
    expect(avisos.find((a) => a.includes("letras diferentes"))).toMatch(/^3 letras diferentes no vídeo: Sora \(legenda\); Anton \(Palavra gigante\); Space Mono \(Palavra gigante\)/); // Poppins ficou menos de 1,5 s
    expect(avisos.some((a) => a.includes("cores de destaque"))).toBe(false); // duas cores cabem
  });
  it("na amostra, o tempo do aviso soma o começo da janela", () => {
    const { p, id } = comEfeito();
    const { avisos } = conferenciaAutomatica(linhaDoTempo(p), { de: 10, ate: 20 }, null, { texto: { colisoes: [{ efeito: id, receita: "palavra-gigante", de: 2, ate: 4, texto: "" }], legenda: { tres_linhas: [], orfas: [] }, familias: [], cores: [] } });
    expect(avisos.find((a) => a.startsWith("texto em cima"))).toContain("em 0:12");
  });
});

describe("ritmo da imagem", () => {
  it("pedaços que continuam a mesma tomada no mesmo enquadramento não contam como mudança", () => {
    const base = linhaDoTempo(rockV2().p);
    const p0 = base.pedacos[0];
    const linha: LinhaDoTempo = { ...base, duracao: 30, apoios: [], efeitos: [], pedacos: [
      { ...p0, id: "a", de: 0, ate: 10, inicio: 0, fim: 10, transicao: undefined },
      { ...p0, id: "b", de: 10, ate: 20, inicio: 10, fim: 20, transicao: undefined }, // continua
      { ...p0, id: "c", de: 25, ate: 35, inicio: 20, fim: 30, transicao: undefined }, // pulo na mídia: corte visível
    ] };
    expect(mudancasDeImagem(linha)).toEqual([20]);
    expect(maiorTrechoParado(linha)).toEqual({ de: 0, ate: 20, segundos: 20 });
    const { avisos } = conferenciaAutomatica(linha, null, null, { ritmo: { nome: "Viral", parado_max: 12 } });
    expect(avisos).toContain("20 s na mesma imagem (0:00–0:20): o estilo Viral pede uma mudança a cada 12 s no máximo (corte, enquadramento, zoom ou efeito)");
    expect(conferenciaAutomatica(linha, null, null, {}).avisos.some((a) => a.includes("na mesma imagem"))).toBe(false); // sem estilo, não se confere
  });
  it("o ritmo sai do que o estilo já define; estilo parado de propósito não tem ritmo", () => {
    expect(ritmoDoEstilo("aula")).toEqual({ nome: "Aula", parado_max: 20 });
    expect(ritmoDoEstilo("agressivo")?.parado_max).toBe(6);
    expect(ritmoDoEstilo("viral")?.parado_max).toBe(12);
    expect(ritmoDoEstilo("documentario")).toBeNull();
    expect(ritmoDoEstilo(undefined)).toBeNull();
  });
});

describe("cena de tela cheia e a legenda", () => {
  const cena = (parametros: Record<string, unknown>) => [{ receita: "motion", parametros, inicio: 10, fim: 14 }];
  it("cena animada de tela cheia esconde a legenda enquanto está na tela; por cima do vídeo, não", () => {
    expect(escondeLegenda(cena({ codigo: "<div>2 minutos</div>" }), 12)).toBe(true); // código próprio, sem por_cima: tela cheia
    expect(escondeLegenda(cena({ codigo: "<div>2 minutos</div>" }), 9)).toBe(false); // fora do tempo dela
    expect(escondeLegenda(cena({ modelo: "numero" }), 12)).toBe(true); // modelo de tela cheia
    expect(escondeLegenda(cena({ codigo: "<div>x</div>", por_cima: "sim" }), 12)).toBe(false);
    expect(escondeLegenda(cena({ modelo: "frase" }), 12)).toBe(false); // modelo que nasce por cima do vídeo
    expect(escondeLegenda(cena({ modelo: "colagem" }), 12)).toBe(true); // como sempre
  });
  it('esconde_legenda: "nao" mantém a legenda mesmo em tela cheia', () => {
    expect(escondeLegenda(cena({ codigo: "<div>x</div>", esconde_legenda: "nao" }), 12)).toBe(false);
    expect(escondeLegenda(cena({ modelo: "colagem", esconde_legenda: false }), 12)).toBe(false);
  });
});

describe("nome e cargo fora da faixa da legenda", () => {
  const onde = (p: Record<string, unknown>) => {
    const raiz = document.createElement("div");
    RECEITAS["nome-cargo"].montar!(raiz, { titulo: "Rock", subtitulo: "vendas", ...p } as never, 1, { duracaoVideo: 10, inicioJanela: 0, midias: {}, proporcao: 1920 / 1080 } as never);
    return (raiz.firstElementChild as HTMLElement).style.bottom;
  };
  it("nasce logo acima da legenda; o que a pessoa já moveu continua contando do lugar antigo", () => {
    expect(onde({})).toBe("44%"); // de 46% a 56% da altura: a legenda fica de 57% a 77%
    expect(onde({ desloc_y: -0.1 })).toBe("22%");
  });
});
