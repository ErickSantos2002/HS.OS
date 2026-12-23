/* Peça de compatibilidade do dn.estudio (26/11): roda animações escritas no formato do Remotion (as do Remocn, MIT, em
   ./remocn) no nosso motor, quadro a quadro, sem o Remotion. Escrita do zero pela documentação pública de uso (nomes,
   parâmetros e o que cada peça faz) e pela física da mola; nenhuma linha do código-fonte do Remotion foi lida ou
   copiada. A mola bate com a medida na prévia do Remocn (17 pontos, diferença máx. 0,0001; teste em
   src/test/video-cenas-prontas.test.ts). Regra de ouro: tudo é função só do número do quadro (o motor grava partes
   do vídeo em navegadores diferentes, começando em quadros quaisquer). */
import { createContext, createElement, forwardRef, useContext, type CSSProperties, type HTMLAttributes, type ImgHTMLAttributes, type ReactNode } from "react";

// ---------- o quadro e o tamanho da cena
export interface ConfigDaCena {
  width: number; height: number; fps: number; durationInFrames: number;
  id: string; defaultProps: Record<string, unknown>; props: Record<string, unknown>;
}
interface Estado { frame: number; config: ConfigDaCena }
const ContextoDoQuadro = createContext<Estado | null>(null);
const ContextoDoTrecho = createContext<number>(0); // quanto os trechos (Sequence) de fora já descontaram

/** Envolve a cena: o motor passa o quadro de agora e o tamanho do palco. */
export function PalcoDaCena(props: { frame: number; config: ConfigDaCena; children?: ReactNode }) {
  return createElement(ContextoDoQuadro.Provider, { value: { frame: props.frame, config: props.config } }, props.children);
}

function useEstado(): Estado {
  const e = useContext(ContextoDoQuadro);
  if (!e) throw Error("cena fora do palco: falta o PalcoDaCena em volta");
  return e;
}
export function useCurrentFrame(): number {
  return useEstado().frame - useContext(ContextoDoTrecho);
}
export function useVideoConfig(): ConfigDaCena {
  return useEstado().config;
}

// ---------- suavizações (curvas de 0 a 1)
export type EasingFunction = (t: number) => number;
function curvaBezier(x1: number, y1: number, x2: number, y2: number): EasingFunction {
  // curva cúbica com pontas em (0,0) e (1,1): acha o parâmetro s cujo x é t (Newton, com bisseção de reserva)
  const bx = (s: number) => 3 * x1 * s * (1 - s) ** 2 + 3 * x2 * s * s * (1 - s) + s ** 3;
  const by = (s: number) => 3 * y1 * s * (1 - s) ** 2 + 3 * y2 * s * s * (1 - s) + s ** 3;
  const dbx = (s: number) => 3 * x1 * (1 - s) ** 2 + 6 * (x2 - x1) * s * (1 - s) + 3 * (1 - x2) * s * s;
  return (t) => {
    if (t <= 0 || t >= 1) return t <= 0 ? 0 : 1;
    let s = t;
    for (let i = 0; i < 8; i++) {
      const d = dbx(s);
      if (Math.abs(d) < 1e-6) break;
      const prox = s - (bx(s) - t) / d;
      if (prox < 0 || prox > 1) break;
      s = prox;
    }
    if (Math.abs(bx(s) - t) > 1e-5) { // bisseção
      let a = 0, b = 1;
      for (let i = 0; i < 40; i++) { s = (a + b) / 2; if (bx(s) < t) a = s; else b = s; }
    }
    return by(s);
  };
}
const pulo = (t: number) => {
  if (t < 1 / 2.75) return 7.5625 * t * t;
  if (t < 2 / 2.75) { const u = t - 1.5 / 2.75; return 7.5625 * u * u + 0.75; }
  if (t < 2.5 / 2.75) { const u = t - 2.25 / 2.75; return 7.5625 * u * u + 0.9375; }
  const u = t - 2.625 / 2.75; return 7.5625 * u * u + 0.984375;
};
export const Easing = {
  linear: (t: number) => t,
  ease: curvaBezier(0.42, 0, 1, 1),
  quad: (t: number) => t * t,
  cubic: (t: number) => t * t * t,
  poly: (n: number): EasingFunction => (t) => t ** n,
  sin: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
  circle: (t: number) => 1 - Math.sqrt(Math.max(0, 1 - t * t)),
  exp: (t: number) => (t <= 0 ? 0 : 2 ** (10 * (t - 1))),
  elastic: (bounciness = 1): EasingFunction => { const p = bounciness * Math.PI; return (t) => 1 - Math.cos((t * Math.PI) / 2) ** 3 * Math.cos(t * p); },
  back: (s = 1.70158): EasingFunction => (t) => t * t * ((s + 1) * t - s),
  bounce: pulo,
  bezier: (x1: number, y1: number, x2: number, y2: number): EasingFunction => curvaBezier(x1, y1, x2, y2),
  in: (f: EasingFunction): EasingFunction => f,
  out: (f: EasingFunction): EasingFunction => (t) => 1 - f(1 - t),
  inOut: (f: EasingFunction): EasingFunction => (t) => (t < 0.5 ? f(t * 2) / 2 : 1 - f((1 - t) * 2) / 2),
  /** degrau: 0 até o fim (step1) ou 1 desde o começo (step0) */
  step0: (t: number) => (t > 0 ? 1 : 0),
  step1: (t: number) => (t >= 1 ? 1 : 0),
  /** mola como suavização (28/11): o tempo 0→1 vira o tempo que a mola leva para assentar */
  spring: (config: ConfigDaMola = {}): EasingFunction => {
    const c = { ...MOLA, ...config };
    const total = measureSpring({ fps: 600, config: c }) / 600;
    return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : posicaoDaMola(t * total, c));
  },
};

// ---------- passar de um valor a outro
type Ponta = "extend" | "clamp" | "identity" | "wrap";
export interface OpcoesDaPassagem { easing?: EasingFunction; extrapolateLeft?: Ponta; extrapolateRight?: Ponta }
export function interpolate(x: number, entrada: readonly number[], saida: readonly number[], op: OpcoesDaPassagem = {}): number {
  if (entrada.length !== saida.length) throw Error("interpolate: entrada e saída com tamanhos diferentes");
  if (entrada.length < 2) throw Error("interpolate: precisa de pelo menos 2 pontos");
  for (let i = 1; i < entrada.length; i++) if (!(entrada[i] >= entrada[i - 1])) throw Error("interpolate: a entrada precisa crescer");
  const easing = op.easing ?? Easing.linear;
  let i = 1;
  while (i < entrada.length - 1 && x > entrada[i]) i++;
  const a = entrada[i - 1], b = entrada[i], ya = saida[i - 1], yb = saida[i];
  if (x < a || x > b) {
    const ponta = x < a ? (op.extrapolateLeft ?? "extend") : (op.extrapolateRight ?? "extend");
    if (ponta === "identity") return x;
    if (ponta === "clamp") return x < a ? ya : yb;
    if (ponta === "wrap") { const larg = b - a; x = larg > 0 ? a + ((((x - a) % larg) + larg) % larg) : a; }
  }
  if (b === a) return x <= a ? ya : yb;
  const t = easing((x - a) / (b - a));
  return ya + (yb - ya) * t;
}

let pintor: CanvasRenderingContext2D | null = null;
function rgba(cor: string): [number, number, number, number] {
  const c = cor.trim();
  const hex = /^#([0-9a-f]{3,8})$/i.exec(c);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join("");
    const n = (k: number) => parseInt(h.slice(k, k + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const fn = /^rgba?\(([^)]+)\)$/i.exec(c);
  if (fn) {
    const v = fn[1].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith("%") ? (parseFloat(x) / 100) * 255 : parseFloat(x)));
    return [v[0], v[1], v[2], v[3] === undefined ? 1 : fn[1].split(/[\s,/]+/).filter(Boolean)[3].endsWith("%") ? v[3] / 255 : v[3]];
  }
  // nomes, hsl, etc.: o navegador traduz
  if (typeof document !== "undefined") {
    pintor ??= document.createElement("canvas").getContext("2d");
    if (pintor) { pintor.fillStyle = "#000"; pintor.fillStyle = c; const t = String(pintor.fillStyle); if (t !== c) return rgba(t); }
  }
  return [0, 0, 0, 1];
}
export function interpolateColors(x: number, entrada: readonly number[], cores: readonly string[]): string {
  const cs = cores.map(rgba);
  const canal = (k: number) => interpolate(x, entrada, cs.map((c) => c[k]), { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const r = Math.round(canal(0)), g = Math.round(canal(1)), b = Math.round(canal(2)), a = Math.round(canal(3) * 1000) / 1000;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

// ---------- mola (oscilador amortecido, resolvido na forma fechada)
export interface ConfigDaMola { mass?: number; damping?: number; stiffness?: number; overshootClamping?: boolean }
const MOLA = { mass: 1, damping: 10, stiffness: 100, overshootClamping: false };
/** posição de 0 a 1 da mola solta em 0, parada, t segundos depois */
function posicaoDaMola(t: number, c: typeof MOLA): number {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(c.stiffness / c.mass), z = c.damping / (2 * Math.sqrt(c.stiffness * c.mass));
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
  }
  if (z === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const raiz = Math.sqrt(z * z - 1), r1 = -w0 * (z - raiz), r2 = -w0 * (z + raiz);
  return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}
/** quantos quadros a mola leva para assentar (fica a menos de `limiar` do fim para sempre) */
export function measureSpring(o: { fps: number; config?: ConfigDaMola; threshold?: number }): number {
  const c = { ...MOLA, ...o.config }, limiar = o.threshold ?? 0.005;
  // o envelope e^(-ζω₀t) dá um teto seguro para procurar
  const w0 = Math.sqrt(c.stiffness / c.mass), z = c.damping / (2 * Math.sqrt(c.stiffness * c.mass));
  const lento = z < 1 ? z * w0 : w0 * (z - Math.sqrt(Math.max(0, z * z - 1)));
  const teto = Math.min(100000, Math.ceil(((Math.log(1 / limiar) + 6) / Math.max(1e-6, lento)) * o.fps) + 2);
  let ultimoFora = 0;
  for (let f = 0; f <= teto; f++) {
    let x = posicaoDaMola(f / o.fps, c);
    if (c.overshootClamping) x = Math.min(x, 1);
    if (Math.abs(x - 1) >= limiar) ultimoFora = f;
  }
  return ultimoFora + 1;
}
export function spring(o: {
  frame: number; fps: number; config?: ConfigDaMola; from?: number; to?: number; delay?: number;
  durationInFrames?: number; durationRestThreshold?: number; reverse?: boolean;
}): number {
  const c = { ...MOLA, ...o.config };
  const de = o.from ?? 0, ate = o.to ?? 1;
  let f = o.frame - (o.delay ?? 0);
  const natural = o.durationInFrames !== undefined || o.reverse ? measureSpring({ fps: o.fps, config: c, threshold: o.durationRestThreshold }) : 0;
  const total = o.durationInFrames ?? natural;
  if (o.reverse) f = total - f;
  if (f < 0) return o.reverse ? ate : de;
  if (o.durationInFrames !== undefined && o.durationInFrames > 0) f = (f * natural) / o.durationInFrames;
  let x = posicaoDaMola(f / o.fps, c);
  if (c.overshootClamping) x = Math.min(x, 1);
  return de + (ate - de) * x;
}

// ---------- sorteio que se repete (mesma semente, mesmo número)
export function random(semente: string | number | null): number {
  if (semente === null) throw Error("random: passe uma semente (o vídeo precisa sair igual em todo quadro)");
  let h = 2166136261;
  for (const ch of String(semente)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let t = (h += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------- camadas e trechos
const PREENCHE: CSSProperties = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, width: "100%", height: "100%", display: "flex", flexDirection: "column" };
export const AbsoluteFill = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function AbsoluteFill(props, ref) {
  return createElement("div", { ...props, ref, style: { ...PREENCHE, ...props.style } });
});

export function Sequence(props: { from?: number; durationInFrames?: number; children?: ReactNode; name?: string; layout?: "absolute-fill" | "none"; style?: CSSProperties; className?: string; premountFor?: number }) {
  const fora = useContext(ContextoDoTrecho);
  const agora = useEstado().frame - fora;
  const de = props.from ?? 0, dur = props.durationInFrames ?? Infinity;
  if (agora < de || agora >= de + dur) return null;
  const dentro = createElement(ContextoDoTrecho.Provider, { value: fora + de }, props.children);
  if (props.layout === "none") return dentro;
  return createElement("div", { className: props.className, style: { ...PREENCHE, ...props.style } }, dentro);
}

function SerieSequencia(_: { durationInFrames: number; offset?: number; children?: ReactNode; layout?: "absolute-fill" | "none"; style?: CSSProperties; className?: string; name?: string }) {
  throw Error("Series.Sequence só vale dentro de Series");
}
function SerieRaiz(props: { children?: ReactNode }) {
  let inicio = 0;
  const filhos: ReactNode[] = [];
  const lista = Array.isArray(props.children) ? props.children.flat(Infinity) : [props.children];
  lista.forEach((filho, i) => {
    if (!filho || typeof filho !== "object" || !("props" in filho)) return;
    const p = (filho as { props: Parameters<typeof SerieSequencia>[0] }).props;
    inicio += p.offset ?? 0;
    filhos.push(createElement(Sequence, { key: i, from: inicio, durationInFrames: p.durationInFrames, layout: p.layout, style: p.style, className: p.className, name: p.name }, p.children));
    inicio += p.durationInFrames;
  });
  return createElement("div", { style: PREENCHE }, ...filhos);
}
export const Series = Object.assign(SerieRaiz, { Sequence: SerieSequencia });

// ---------- imagens e arquivos
export const Img = forwardRef<HTMLImageElement, ImgHTMLAttributes<HTMLImageElement>>(function Img(props, ref) {
  return createElement("img", { ...props, ref, decoding: "sync" });
});
export const staticFile = (caminho: string) => (caminho.startsWith("/") ? caminho : `/${caminho}`);

// ---------- esperar antes de gravar (fonte, imagem): o motor já carrega tudo antes do 1º quadro
const esperas = new Set<number>();
let proximaEspera = 1;
export function delayRender(_rotulo?: string): number { const h = proximaEspera++; esperas.add(h); return h; }
export function continueRender(h: number): void { esperas.delete(h); }
export function cancelRender(erro: unknown): never { throw erro instanceof Error ? erro : Error(String(erro)); }
export const useDelayRender = () => ({ delayRender, continueRender, cancelRender });
export const esperasPendentes = () => esperas.size;

// ---------- onde está rodando
const AMBIENTE = { isStudio: false, isRendering: true, isPlayer: false, isReadOnlyStudio: false, isClientSideRendering: false };
export const getRemotionEnvironment = () => AMBIENTE;
export const useRemotionEnvironment = () => AMBIENTE;
