/* Transições (28/11): uma série de cenas em que a passagem de uma para a outra é uma animação. Mesmos nomes que as
   animações do Remocn chamam (TransitionSeries com .Sequence e .Transition, linearTiming, springTiming, e o contrato
   das "apresentações": { component, props }, com o componente recebendo children, presentationDirection,
   presentationProgress e passedProps). Escrito do zero a partir de como o Remocn usa, sem olhar o código do Remotion.

   Regra da série: as cenas ficam uma depois da outra; cada transição entre duas cenas sobrepõe o fim da primeira ao
   começo da segunda pela duração dela. Na sobreposição, a cena que sai é desenhada com a apresentação no sentido
   "exiting" e a que entra no sentido "entering", as duas com o mesmo progresso (0 → 1). */
import { Children, createElement, Fragment, isValidElement, type ComponentType, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { Easing, Sequence, spring, useCurrentFrame, useVideoConfig, type ConfigDaMola } from "./motor-de-cena";

export interface TransitionTiming {
  getDurationInFrames: (o: { fps: number }) => number;
  getProgress: (o: { frame: number; fps: number }) => number;
}
export type TransitionPresentationComponentProps<P = Record<string, unknown>> = {
  children?: ReactNode;
  presentationDirection: "entering" | "exiting";
  presentationProgress: number;
  presentationDurationInFrames: number;
  passedProps: P;
};
export type TransitionPresentation<P = Record<string, unknown>> = {
  component: ComponentType<TransitionPresentationComponentProps<P>>;
  props: P;
};

/** Progresso em linha reta (com suavização opcional). */
export function linearTiming(o: { durationInFrames: number; easing?: (t: number) => number }): TransitionTiming {
  const n = Math.max(1, o.durationInFrames);
  const suave = o.easing ?? Easing.linear;
  return { getDurationInFrames: () => n, getProgress: ({ frame }) => suave(Math.max(0, Math.min(1, frame / n))) };
}
/** Progresso por mola. */
export function springTiming(o: { config?: ConfigDaMola; durationInFrames?: number; durationRestThreshold?: number; reverse?: boolean } = {}): TransitionTiming {
  return {
    getDurationInFrames: ({ fps }) => o.durationInFrames ?? Math.ceil(
      // dura até a mola assentar
      (() => { let f = 0; while (f < fps * 10 && Math.abs(1 - spring({ frame: f, fps, config: o.config })) > (o.durationRestThreshold ?? 0.005)) f++; return f; })()),
    getProgress: ({ frame, fps }) => spring({ frame, fps, config: o.config, durationInFrames: o.durationInFrames, reverse: o.reverse }),
  };
}

type PropsDaCena = { durationInFrames: number; offset?: number; children?: ReactNode; name?: string; layout?: "absolute-fill" | "none"; style?: CSSProperties; className?: string; premountFor?: number };
type PropsDaTransicao = { timing: TransitionTiming; presentation?: TransitionPresentation<Record<string, unknown>> };
function CenaDaSerie(_: PropsDaCena): ReactElement | null { throw Error("TransitionSeries.Sequence só vale dentro de TransitionSeries"); }
function TransicaoDaSerie(_: PropsDaTransicao): ReactElement | null { throw Error("TransitionSeries.Transition só vale dentro de TransitionSeries"); }

/** Sem apresentação: a cena que entra aparece por cima, de opacidade 0 a 1. */
const Esmaecer: ComponentType<TransitionPresentationComponentProps> = ({ children, presentationDirection, presentationProgress }) =>
  createElement("div", { style: { position: "absolute", inset: 0, opacity: presentationDirection === "entering" ? presentationProgress : 1 } }, children);

function achatar(children: ReactNode): ReactElement[] {
  const out: ReactElement[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    if (c.type === Fragment) out.push(...achatar((c.props as { children?: ReactNode }).children));
    else out.push(c);
  });
  return out;
}

function Serie({ children }: { children?: ReactNode }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const itens = achatar(children);
  type Cena = { props: PropsDaCena; de: number; entra?: { t: TransitionTiming; p?: TransitionPresentation<Record<string, unknown>>; d: number }; sai?: { t: TransitionTiming; p?: TransitionPresentation<Record<string, unknown>>; d: number } };
  const cenas: Cena[] = [];
  let cursor = 0;
  let pendente: { t: TransitionTiming; p?: TransitionPresentation<Record<string, unknown>>; d: number } | null = null;
  for (const it of itens) {
    if (it.type === CenaDaSerie) {
      const props = it.props as PropsDaCena;
      const de = cursor - (pendente?.d ?? 0) + (props.offset ?? 0);
      const c: Cena = { props, de };
      if (pendente) { c.entra = pendente; cenas[cenas.length - 1].sai = pendente; pendente = null; }
      cenas.push(c);
      cursor = de + props.durationInFrames;
    } else if (it.type === TransicaoDaSerie) {
      const props = it.props as PropsDaTransicao;
      if (!cenas.length) continue; // transição antes da 1ª cena não tem o que sobrepor
      pendente = { t: props.timing, p: props.presentation, d: Math.max(0, props.timing.getDurationInFrames({ fps })) };
    }
  }
  return createElement(Fragment, null, ...cenas.map((c, i) => {
    const fim = c.de + c.props.durationInFrames;
    if (frame < c.de || frame >= fim) return null;
    let conteudo: ReactNode = createElement(Sequence, { key: "s", from: c.de, durationInFrames: c.props.durationInFrames, layout: c.props.layout, style: c.props.style, className: c.props.className, name: c.props.name }, c.props.children);
    const envolver = (lado: "entering" | "exiting", tr: NonNullable<Cena["entra"]>, local: number) => {
      const Comp = (tr.p?.component ?? Esmaecer) as ComponentType<TransitionPresentationComponentProps<Record<string, unknown>>>;
      conteudo = createElement(Comp, { presentationDirection: lado, presentationProgress: tr.t.getProgress({ frame: local, fps }), presentationDurationInFrames: tr.d, passedProps: tr.p?.props ?? {} }, conteudo);
    };
    if (c.sai && frame >= fim - c.sai.d) envolver("exiting", c.sai, frame - (fim - c.sai.d));
    if (c.entra && frame < c.de + c.entra.d) envolver("entering", c.entra, frame - c.de);
    return createElement(Fragment, { key: i }, conteudo);
  }));
}

export const TransitionSeries = Object.assign(Serie, { Sequence: CenaDaSerie, Transition: TransicaoDaSerie });
