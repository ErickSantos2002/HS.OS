import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { Easing, PalcoDaCena, Sequence, interpolate, interpolateColors, measureSpring, random, spring, useCurrentFrame } from "@/lib/video/cenas-prontas/motor-de-cena";
import { ANIMACOES_INFO, barrasDaCena, montagemDaCena, passosDoAgente, respostaDoAgente, tamanhoDaFrase } from "@/lib/video/cenas-prontas";
import { aplicar, type Operacao } from "@/lib/video/operacoes";
import { novoProjeto } from "@/lib/video/projeto";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { avisosDaCena } from "@/lib/video/cenas-prontas/cabe";
import { EMENDA_A_MOLDURA, ORDEM_DAS_RECEITAS, RECEITAS, escondeLegenda, FONTES_DOS_EFEITOS } from "@/lib/video/efeitos";

/** Cena pronta (26/11): animações do Remocn no nosso motor, com a peça de compatibilidade escrita do zero. */
describe("peça de compatibilidade (motor-de-cena)", () => {
  it("a mola bate com a medida na prévia do Remocn (Remotion de verdade), quadro a quadro", () => {
    // gráfico de barras do Remocn: damping 12, stiffness 100, mass 0.8, 30 fps; valores lidos da página em 26/11
    const medidos: [number, number][] = [[1, 0.0585], [3, 0.3659], [5, 0.6917], [7, 0.915], [9, 1.0256], [11, 1.0578], [13, 1.0502],
      [15, 1.0306], [17, 1.0131], [19, 1.0023], [21, 0.9975], [22.5, 0.9966], [25, 0.9974], [27, 0.9986], [29, 0.9995], [34, 1.0002], [38, 1.0001]];
    for (const [quadro, valor] of medidos) {
      expect(spring({ frame: quadro, fps: 30, config: { damping: 12, stiffness: 100, mass: 0.8 } })).toBeCloseTo(valor, 3);
    }
  });

  it("mola: antes do atraso fica no começo, durationInFrames estica o tempo, sem passar do fim com overshootClamping", () => {
    expect(spring({ frame: 5, fps: 30, delay: 10 })).toBe(0);
    const natural = measureSpring({ fps: 30 });
    expect(spring({ frame: 60, fps: 30, durationInFrames: 60 })).toBeCloseTo(spring({ frame: natural, fps: 30 }), 6);
    for (let f = 0; f < 60; f++) expect(spring({ frame: f, fps: 30, config: { overshootClamping: true } })).toBeLessThanOrEqual(1);
    expect(spring({ frame: 200, fps: 30, from: 10, to: 20 })).toBeCloseTo(20, 2);
  });

  it("interpolate: segmentos, pontas presas ou soltas, suavização", () => {
    expect(interpolate(5, [0, 10], [0, 100])).toBe(50);
    expect(interpolate(15, [0, 10], [0, 100])).toBe(150);
    expect(interpolate(15, [0, 10], [0, 100], { extrapolateRight: "clamp" })).toBe(100);
    expect(interpolate(-5, [0, 10], [0, 100], { extrapolateLeft: "clamp" })).toBe(0);
    expect(interpolate(15, [0, 10, 20], [0, 100, 0])).toBe(50);
    expect(interpolate(5, [0, 10], [0, 1], { easing: Easing.out(Easing.cubic) })).toBeCloseTo(0.875, 6);
    expect(Easing.bezier(0.25, 0.1, 0.25, 1)(1)).toBe(1);
    expect(() => interpolate(1, [10, 0], [0, 1])).toThrow();
  });

  it("cores e sorteio repetível", () => {
    expect(interpolateColors(5, [0, 10], ["#000000", "#ffffff"])).toBe("rgba(128, 128, 128, 1)");
    expect(random("a")).toBe(random("a"));
    expect(random("a")).not.toBe(random("b"));
  });

  it("Sequence: só aparece no trecho e conta o quadro a partir do começo dele", () => {
    const Quadro = () => createElement("i", null, String(useCurrentFrame()));
    const em = (frame: number) => renderToStaticMarkup(createElement(PalcoDaCena, { frame, config: { width: 100, height: 100, fps: 30, durationInFrames: 90, id: "t", defaultProps: {}, props: {} } },
      createElement(Sequence, { from: 10, durationInFrames: 20, layout: "none" }, createElement(Quadro))));
    expect(em(5)).toBe("");
    expect(em(12)).toBe("<i>2</i>");
    expect(em(30)).toBe("");
  });
});

describe("cena pronta: campos da Cora → animação", () => {
  it("barras: \"Jan 18 | Fev: 31 | Mar 47%\"", () => {
    expect(barrasDaCena("Jan 18 | Fev: 31 | Mar 47%")).toEqual({ rotulos: ["Jan", "Fev", "Mar"], valores: [18, 31, 47] });
    expect(barrasDaCena("Q1 1,5 | Q2 2,5").valores).toEqual([1.5, 2.5]);
  });

  it("passos do agente: ícone pelo nome, nome e detalhe pelo travessão", () => {
    const [a, b, c] = passosDoAgente("grafico: Consultar o funil — últimos 7 dias | banco: Rodar a consulta | Ler os registros");
    expect(a).toMatchObject({ icon: "chart", name: "Consultar o funil", detail: "últimos 7 dias" });
    expect(b).toMatchObject({ icon: "database", name: "Rodar a consulta" });
    expect(c).toMatchObject({ icon: "terminal", name: "Ler os registros" });
  });

  it("resposta do agente: 1ª parte é o título, \"- \" vira lista", () => {
    expect(respostaDoAgente("O pagamento travou | As vendas caíram 18%. | - Celular: 1,6% | - Computador: 3,4%"))
      .toBe("## O pagamento travou\n\nAs vendas caíram 18%.\n\n- Celular: 1,6%\n- Computador: 3,4%");
  });

  it("a frase cabe na largura livre, com a aproximação de 3,5% por palavra", () => {
    const medir = (t: string, px: number) => t.length * px * 0.6;
    const fs = tamanhoDaFrase("Não use IA. Opere com IA.", 874, medir);
    expect("Não use IA. Opere com IA.".length * fs * 0.6 * (1 + 0.035 * 5)).toBeLessThanOrEqual(874);
    expect(tamanhoDaFrase("Opa", 2000, medir)).toBe(128);
    expect(tamanhoDaFrase("uma frase longa demais para caber em qualquer lugar da tela mesmo", 300, medir)).toBe(30);
  });

  it("agente em português, sem roteiro em branco; cena desconhecida vira a frase", () => {
    const m = montagemDaCena({ cena: "agente", pergunta: "Por que caiu?", plano: "a | b" }, 270, 900, () => 100);
    expect((m.props.run as { prompt: string; plan: string[] }).prompt).toBe("Por que caiu?");
    expect((m.props.run as { plan: string[] }).plan).toEqual(["a", "b"]);
    expect(montagemDaCena({ cena: "outra", titulo: "Oi" }, 90, 900, () => 100).props.text).toBe("Oi");
  });

  it("entra nas listas da moldura: emenda, ordem do catálogo, tira a legenda; a Inter vai para o motor", () => {
    expect(RECEITAS["cena-pronta"].janela).toBeTypeOf("function");
    expect(EMENDA_A_MOLDURA.has("cena-pronta")).toBe(true);
    expect(ORDEM_DAS_RECEITAS).toContain("cena-pronta");
    expect(escondeLegenda([{ receita: "cena-pronta", parametros: {}, inicio: 1, fim: 4 }], 2)).toBe(true);
    expect(FONTES_DOS_EFEITOS.find((f) => f.familia === "Inter")).toMatchObject({ arquivo: "Inter.ttf", variavel: true });
  });
});

describe("catálogo de animações (28/11)", () => {
  it("cada cena é oferecida ou está fora com motivo; todas têm carregador, e a que saiu ainda abre", async () => {
    const { ANIMACOES_DO_CATALOGO, ehDoCatalogo } = await import("@/lib/video/cenas-prontas");
    const { CARREGADORES } = await import("@/lib/video/cenas-prontas/carregadores");
    const { default: doMotor } = await import("../../../../estudio-video/catalogo-animacoes.json");
    const { default: fora } = await import("../../../../estudio-video/cenas-fora.json");
    const todas = doMotor.map((a) => a.chave).sort();
    // a galeria do editor e o catálogo da Cora oferecem as mesmas: nenhuma nos dois lados, nenhuma esquecida
    expect([...ANIMACOES_DO_CATALOGO, ...fora.map((x) => x.chave)].sort()).toEqual(todas);
    expect(Object.keys(CARREGADORES).sort()).toEqual(todas);
    expect(fora.filter((x) => !x.motivo)).toEqual([]);
    expect(ANIMACOES_DO_CATALOGO.length).toBeGreaterThan(150);
    expect(ehDoCatalogo("chat-gpt")).toBe(true);
    expect(ehDoCatalogo("agent-run")).toBe(true);
    expect(ehDoCatalogo("texto")).toBe(false);
    // a escolha "Cena" fica com as 3 cenas; o catálogo se escolhe pela galeria (lista de 296 nomes técnicos era ilegível)
    const opcoes = (RECEITAS["cena-pronta"].campos ?? []).find((c) => c.chave === "cena")?.opcoes ?? [];
    expect(opcoes.map((o) => o.valor)).toEqual(["texto", "grafico", "agente"]);
  });

  it("exemplo em português: nenhum texto oferecido cita a Remocn nem ficou com o inglês do catálogo", async () => {
    const { ANIMACOES_DO_CATALOGO, camposDaAnimacao } = await import("@/lib/video/cenas-prontas");
    const ruins = ANIMACOES_DO_CATALOGO.filter((c) => /remocn|remotion|\b(the|your|with|ship|launch)\b/i.test(JSON.stringify(camposDaAnimacao(c).padroes)));
    expect(ruins).toEqual([]);
  });

  it("campo de destaque com palavra não vira cor; em fundo branco a letra fica escura", async () => {
    const { comMarca } = await import("@/lib/video/cenas-prontas");
    expect(comMarca({ highlight: "sem atalho" }, {}, {}).highlight).toBe("sem atalho");
    expect(comMarca({ baseColor: "#171717" }, {}, {}, true).baseColor).toBe("#171717");
  });

  it("cena que dá erro some e avisa, sem derrubar o vídeo", async () => {
    const { CenaSegura } = await import("@/lib/video/cenas-prontas");
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {}), erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const caixa = document.createElement("div"), raiz = createRoot(caixa);
    const Quebra = () => { throw Error("items.map is not a function"); };
    expect(() => flushSync(() => raiz.render(createElement(CenaSegura, { cena: "x" }, createElement(Quebra))))).not.toThrow();
    expect(caixa.textContent).toBe("");
    expect(aviso).toHaveBeenCalled();
    raiz.unmount(); aviso.mockRestore(); erro.mockRestore();
  });

  it("camada de marca: tema escuro, destaque na cor do kit (ou o azul), letra do kit; o que a Cora manda vale por cima", async () => {
    const { comMarca } = await import("@/lib/video/cenas-prontas");
    const padroes = { theme: "light", accent: "#2563eb", fontFamily: "Unbounded", text: "Hello", speed: 1 };
    expect(comMarca(padroes, {}, {})).toEqual({ theme: "dark", accent: "#1F89CA", fontFamily: "Plus Jakarta Sans", text: "Hello", speed: 1 });
    expect(comMarca(padroes, { text: "Olá" }, { cor: "#E41A11", fonte: "Sora" })).toMatchObject({ accent: "#E41A11", fontFamily: "Sora", text: "Olá" });
    expect(comMarca(padroes, { accent: "#00FF00" }, {}).accent).toBe("#00FF00");
    // sem tema, a letra escura (feita para fundo claro) vira clara; a clara fica
    expect(comMarca({ color: "#171717" }, {}, {}).color).toBe("#F2F2F3");
    expect(comMarca({ color: "#FAFAFA" }, {}, {}).color).toBe("#FAFAFA");
  });

  it("campos da Cora: objeto ou JSON; texto inválido não quebra", async () => {
    const { propsDaCora } = await import("@/lib/video/cenas-prontas");
    expect(propsDaCora('{"items":["a","b"]}')).toEqual({ items: ["a", "b"] });
    expect(propsDaCora({ value: 3 })).toEqual({ value: 3 });
    expect(propsDaCora("{quebrado")).toEqual({});
    expect(propsDaCora("[1,2]")).toEqual({});
  });
});

describe("cena pronta em vídeo sem gravação (entrega 4)", () => {
  const por = (nome: string, parametros: Record<string, unknown>) => {
    let p = novoProjeto({ id: "t", nome: "T", midias: [{ id: "m1", arquivo: "m1.mp4", nome, tipo: "video", duracao: 10, largura: 1920, altura: 1080 }] });
    const op = (o: Operacao) => { const r = aplicar(p, o, "cora", "2026-12-24T00:00:00Z"); p = r.projeto; return r; };
    op({ tipo: "montar", cenas: [{ nome: "A", pedacos: [{ midia: "m1", de: 0, ate: 10 }] }] });
    op({ tipo: "efeito", receita: "cena-pronta", ancora: p.conteudo.pedacos[0].id, deslocamento: 0, duracao: 5, parametros });
    return p.conteudo.efeitos[0].parametros;
  };
  it("toma o quadro todo quando não há pessoa; com pessoa, ou com o lugar escolhido, segue o pedido", () => {
    expect(por("fundo-do-motion.mp4", { cena: "three-steps" })).toEqual({ cena: "three-steps", arranjo: "cheia" });
    expect(por("fundo-do-motion.mp4", { cena: "three-steps", arranjo: "direita" })).toMatchObject({ arranjo: "direita" });
    expect(por("fala.mp4", { cena: "three-steps" })).toEqual({ cena: "three-steps" });
    expect(RECEITAS["cena-pronta"].janela!({ arranjo: "cheia" })).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
});

/* 24/12/2026: no primeiro vídeo só de animação em produção, a tela ficou 1,5 s vazia entre duas cenas, a frase final
   apareceu inteira por 1 s e sumiu antes do fim, e os títulos dos três passos quase encostaram. */
describe("ritmo das cenas em tela cheia (2.63.1)", () => {
  const linha = (pecas: [number, number, string?][], receita = "cena-pronta") => {
    let p = novoProjeto({ id: "t", nome: "T", midias: [{ id: "m1", arquivo: "m1.mp4", nome: "fundo-do-motion.mp4", tipo: "video", duracao: 10, largura: 1920, altura: 1080 }] });
    const op = (o: Operacao) => { p = aplicar(p, o, "cora", "2026-12-24T00:00:00Z").projeto; };
    op({ tipo: "montar", cenas: [{ nome: "A", pedacos: [{ midia: "m1", de: 0, ate: 10 }] }] });
    for (const [deslocamento, duracao, arranjo] of pecas) op({ tipo: "efeito", receita, ancora: p.conteudo.pedacos[0].id, deslocamento, duracao, parametros: { cena: "three-steps", ...(arranjo ? { arranjo } : {}) } });
    return linhaDoTempo(p).efeitos.map((e) => ({ inicio: e.inicio, fim: e.fim, de: e.parametros._emenda_inicio === true, ate: e.parametros._emenda_fim === true }));
  };

  it("folga pequena entre duas cenas cheias some, e a última segura até o fim do vídeo", () => {
    expect(linha([[0.15, 5.7], [5.9, 4]])).toEqual([{ inicio: 0.15, fim: 5.9, de: false, ate: true }, { inicio: 5.9, fim: 10, de: true, ate: true }]);
  });

  it("pausa de verdade fica como a pessoa deixou", () => {
    expect(linha([[0, 4], [5, 4]])).toEqual([{ inicio: 0, fim: 4, de: false, ate: false }, { inicio: 5, fim: 9, de: false, ate: false }]);
  });

  it("cena ao lado da pessoa continua devolvendo a tela no fim do vídeo", () => {
    expect(linha([[5, 4.9, "direita"]])[0]).toMatchObject({ fim: 9.9, ate: false });
  });

  it("sem pessoa para esperar, a cena cheia começa na hora", () => {
    const quadroEm = (arranjo: string, t: number) => {
      const raiz = document.createElement("div");
      const desenhar = RECEITAS["cena-pronta"].montar(raiz, { cena: "three-steps", arranjo }, 1, {} as never);
      return Number(/c(\d+)o/.exec(desenhar(t, 5, {} as never))![1]);
    };
    expect(quadroEm("cheia", 1)).toBe(30);
    expect(quadroEm("direita", 1)).toBe(17); // 0,45 s é a pessoa indo para a moldura
  });

  it("cena que apaga o próprio texto no fim para antes de apagar", () => {
    const raiz = document.createElement("div");
    const desenhar = RECEITAS["cena-pronta"].montar(raiz, { cena: "line-by-line-slide", arranjo: "cheia" }, 1, {} as never);
    const quadro = (t: number) => Number(/c(\d+)o/.exec(desenhar(t, 60, {} as never))![1]);
    expect(quadro(30)).toBe(quadro(50));
    expect(quadro(30)).toBeLessThan(Math.round(ANIMACOES_INFO.find((a) => a.chave === "line-by-line-slide")!.segundos * 30 * 0.9));
  });

  it("avisa o tempo que corta a animação e o texto bem maior que o do exemplo", () => {
    const passos = (...titulos: string[]) => ({ steps: titulos.map((title) => ({ title })) });
    expect(avisosDaCena("three-steps", passos("Medir", "Conferir", "Entrar"), 5, true)).toEqual([]);
    expect(avisosDaCena("three-steps", passos("Medir", "Conferir", "Entrar"), 3, true)).toEqual([expect.stringMatching(/dura 5 s.*3 s/)]);
    expect(avisosDaCena("three-steps", passos("Medir", "Conferir", "Entrar"), 5, false)).toEqual([expect.stringMatching(/5,5 s/)]);
    expect(avisosDaCena("three-steps", passos("Medir o ar", "Conferir o detector", "Entrar com vigia"), 5, true)).toEqual([expect.stringContaining("Conferir o detector")]);
    expect(avisosDaCena("three-steps", '{"steps":[{"title":"Conferir o detector"}]}', 5, true)).toHaveLength(1);
    expect(avisosDaCena("nao-existe", {}, 1, true)).toEqual([]);
  });
});
