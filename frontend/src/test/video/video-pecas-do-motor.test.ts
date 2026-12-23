import { describe, expect, it } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Easing, PalcoDaCena, useCurrentFrame } from "@/lib/video/cenas-prontas/motor-de-cena";
import { evolvePath, getBoundingBox, getLength, getPointAtLength, getSubpaths, getTangentAtLength, interpolatePath, reversePath, warpPath } from "@/lib/video/cenas-prontas/tracados";
import { linearTiming, TransitionSeries, type TransitionPresentationComponentProps } from "@/lib/video/cenas-prontas/transicoes";
import { createTikTokStyleCaptions } from "@/lib/video/cenas-prontas/legendas";

/** Peças do motor de 28/11 (traçados, transições, legendas, mola como suavização), escritas do zero pelo uso do Remocn.
    Os testes do próprio Remocn que dependem delas também passam (legendas: 19 de 19; total do catálogo: 2.924). */
describe("traçados", () => {
  it("mede retas, curvas e arcos", () => {
    expect(getLength("M 0 0 L 30 40")).toBeCloseTo(50, 6);
    expect(getLength("M0 0 H10 V10 Z")).toBeCloseTo(10 + 10 + Math.SQRT2 * 10, 6);
    // meia circunferência de raio 50: π·50
    expect(getLength("M 0 0 A 50 50 0 0 1 100 0")).toBeCloseTo(Math.PI * 50, 1);
    // cúbica reta (controles na linha) = comprimento da reta
    expect(getLength("M0 0 C 10 0 20 0 30 0")).toBeCloseTo(30, 3);
  });

  it("ponto e direção a uma distância", () => {
    expect(getPointAtLength("M 0 0 L 100 0", 25)).toEqual({ x: 25, y: 0 });
    expect(getPointAtLength("M 0 0 L 100 0", 999)).toEqual({ x: 100, y: 0 });
    const t = getTangentAtLength("M 0 0 L 0 100", 50);
    expect(t.x).toBeCloseTo(0, 6); expect(t.y).toBeCloseTo(1, 6);
  });

  it("subcaminhos, desenhar aos poucos, de trás para a frente", () => {
    expect(getSubpaths("M0 0 L10 0 M20 0 L30 0")).toEqual(["M 0 0 L 10 0", "M 20 0 L 30 0"]);
    expect(evolvePath(0.25, "M 0 0 L 100 0")).toEqual({ strokeDasharray: "100 100", strokeDashoffset: 75 });
    expect(reversePath("M 0 0 L 10 0 C 10 5 5 10 0 10")).toBe("M 0 10 C 5 10 10 5 10 0 L 0 0");
    // relativo vira absoluto
    expect(getSubpaths("m 10 10 l 5 0")).toEqual(["M 10 10 L 15 10"]);
  });

  it("mistura dois caminhos e entorta pontos", () => {
    expect(interpolatePath(0.5, "M 0 0 L 10 0", "M 0 10 L 10 10")).toBe("M 0 5 L 10 5");
    const misto = interpolatePath(0.5, "M 0 0 L 10 0", "M 0 0 C 0 10 10 10 10 0");
    expect(misto.startsWith("M 0 0 C")).toBe(true);
    expect(warpPath("M 0 0 L 10 0", ({ x, y }) => ({ x: x * 2, y: y + 1 }))).toBe("M 0 1 L 20 1");
    expect(getBoundingBox("M 0 0 L 10 0 L 10 20")).toMatchObject({ x1: 0, y1: 0, x2: 10, y2: 20, width: 10, height: 20 });
  });
});

describe("transições", () => {
  const config = { width: 100, height: 100, fps: 30, durationInFrames: 200, id: "t", defaultProps: {}, props: {} };
  const Marca = ({ nome }: { nome: string }) => createElement("i", null, `${nome}${useCurrentFrame()}`);
  const Lado = ({ children, presentationDirection, presentationProgress }: TransitionPresentationComponentProps) =>
    createElement("b", { "data-lado": presentationDirection, "data-p": presentationProgress.toFixed(2) }, children as ReactNode);
  const serie = (frame: number) => renderToStaticMarkup(createElement(PalcoDaCena, { frame, config },
    createElement(TransitionSeries, null,
      createElement(TransitionSeries.Sequence, { durationInFrames: 60, layout: "none" }, createElement(Marca, { nome: "a" })),
      createElement(TransitionSeries.Transition, { timing: linearTiming({ durationInFrames: 20 }), presentation: { component: Lado, props: {} } }),
      createElement(TransitionSeries.Sequence, { durationInFrames: 60, layout: "none" }, createElement(Marca, { nome: "b" })))));

  it("as cenas se sobrepõem pela duração da transição, com o mesmo progresso nos dois lados", () => {
    expect(serie(10)).toBe("<i>a10</i>");
    // a 2ª cena começa em 60-20 = 40; no quadro 50 a transição está na metade
    expect(serie(50)).toBe('<b data-lado="exiting" data-p="0.50"><i>a50</i></b><b data-lado="entering" data-p="0.50"><i>b10</i></b>');
    expect(serie(70)).toBe("<i>b30</i>");
    expect(serie(100)).toBe("");
  });
});

describe("legendas", () => {
  const cap = (text: string, startMs: number, endMs: number, extra = {}) => ({ text, startMs, endMs, timestampMs: null, confidence: null, ...extra });
  it("quebra a página no pedido, no silêncio e no tempo máximo", () => {
    const { pages } = createTikTokStyleCaptions({
      captions: [cap(" Olá", 0, 200), cap(" mundo.", 200, 500, { pageBreakAfter: true }), cap(" De", 600, 700), cap(" novo", 2000, 2200)],
      combineTokensWithinMilliseconds: 1200, breakOnSilenceAfterMilliseconds: 600,
    });
    expect(pages.map((p) => p.text)).toEqual(["Olá mundo.", "De", "novo"]);
    expect(pages[0]).toMatchObject({ startMs: 0, durationMs: 500 });
    expect(pages[0].tokens[1]).toEqual({ text: " mundo.", fromMs: 200, toMs: 500 });
  });
});

describe("mola como suavização", () => {
  it("vai de 0 a 1, passa um pouco do fim com pouco amortecimento e termina em 1", () => {
    const f = Easing.spring({ damping: 8, stiffness: 120, mass: 1 });
    expect(f(0)).toBe(0);
    expect(f(1)).toBe(1);
    const pico = Math.max(...Array.from({ length: 50 }, (_, i) => f(i / 50)));
    expect(pico).toBeGreaterThan(1);
    expect(Easing.step1(0.99)).toBe(0);
    expect(Easing.step0(0.01)).toBe(1);
  });
});
