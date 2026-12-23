/* Traçados (28/11): medir e desenhar caminhos SVG para as animações do catálogo (linhas, setas, contornos se
   desenhando). Mesmos nomes que as animações do Remocn chamam (getLength, getPointAtLength, getSubpaths, evolvePath,
   reversePath, interpolatePath, getBoundingBox). Escrito do zero a partir de como o Remocn usa cada função, sem olhar
   o código do Remotion. Tudo é conta pura (sem DOM): roda igual no navegador, no motor e nos testes. */

type Ponto = { x: number; y: number };
/** Segmento absoluto: L (reta), C (cúbica), Q (quadrática), A (arco) ou M (começo de subcaminho), Z (fecha). */
type Seg =
  | { c: "M"; p: [number, number] }
  | { c: "L"; p: [number, number] }
  | { c: "C"; p: [number, number, number, number, number, number] }
  | { c: "Q"; p: [number, number, number, number] }
  | { c: "A"; p: [number, number, number, number, number, number, number] }
  | { c: "Z"; p: [] };

const QUANTOS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

function fichas(d: string): (string | number)[] {
  const out: (string | number)[] = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) out.push(m[1] ?? Number(m[2]));
  return out;
}

/** Caminho → segmentos absolutos (H/V viram L, S/T viram C/Q). */
export function lerCaminho(d: string): Seg[] {
  const f = fichas(d);
  const segs: Seg[] = [];
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0;
  let ultC: [number, number] | null = null, ultQ: [number, number] | null = null;
  const num = () => Number(f[i++]);
  while (i < f.length) {
    if (typeof f[i] === "string") cmd = f[i++] as string;
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === "Z") { segs.push({ c: "Z", p: [] }); x = sx; y = sy; ultC = ultQ = null; cmd = ""; continue; }
    if (i + QUANTOS[C] > f.length || f.slice(i, i + QUANTOS[C]).some((v) => typeof v !== "number")) break;
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "M") {
      x = num() + ox; y = num() + oy; sx = x; sy = y;
      segs.push({ c: "M", p: [x, y] });
      cmd = rel ? "l" : "L"; // pares seguidos ao M são retas
      ultC = ultQ = null;
    } else if (C === "L") { x = num() + ox; y = num() + oy; segs.push({ c: "L", p: [x, y] }); ultC = ultQ = null; }
    else if (C === "H") { x = num() + (rel ? x : 0); segs.push({ c: "L", p: [x, y] }); ultC = ultQ = null; }
    else if (C === "V") { y = num() + (rel ? y : 0); segs.push({ c: "L", p: [x, y] }); ultC = ultQ = null; }
    else if (C === "C" || C === "S") {
      let x1: number, y1: number;
      if (C === "C") { x1 = num() + ox; y1 = num() + oy; }
      else { x1 = ultC ? 2 * x - ultC[0] : x; y1 = ultC ? 2 * y - ultC[1] : y; }
      const x2 = num() + ox, y2 = num() + oy, ex = num() + ox, ey = num() + oy;
      segs.push({ c: "C", p: [x1, y1, x2, y2, ex, ey] });
      ultC = [x2, y2]; ultQ = null; x = ex; y = ey;
    } else if (C === "Q" || C === "T") {
      let x1: number, y1: number;
      if (C === "Q") { x1 = num() + ox; y1 = num() + oy; }
      else { x1 = ultQ ? 2 * x - ultQ[0] : x; y1 = ultQ ? 2 * y - ultQ[1] : y; }
      const ex = num() + ox, ey = num() + oy;
      segs.push({ c: "Q", p: [x1, y1, ex, ey] });
      ultQ = [x1, y1]; ultC = null; x = ex; y = ey;
    } else if (C === "A") {
      const rx = num(), ry = num(), rot = num(), grande = num(), sentido = num(), ex = num() + ox, ey = num() + oy;
      segs.push({ c: "A", p: [rx, ry, rot, grande, sentido, ex, ey] });
      ultC = ultQ = null; x = ex; y = ey;
    }
  }
  return segs;
}

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);
export function escreverCaminho(segs: Seg[]): string {
  return segs.map((s) => (s.c === "Z" ? "Z" : `${s.c} ${s.p.map(fmt).join(" ")}`)).join(" ");
}

/** Ponto do arco SVG em t∈[0,1] (conversão para centro, como na especificação do SVG). */
function pontoDoArco(de: Ponto, p: Extract<Seg, { c: "A" }>["p"], t: number): Ponto {
  let [rx, ry] = [Math.abs(p[0]), Math.abs(p[1])];
  const fi = (p[2] * Math.PI) / 180, grande = !!p[3], sentido = !!p[4], x2 = p[5], y2 = p[6];
  if (!rx || !ry) return { x: de.x + (x2 - de.x) * t, y: de.y + (y2 - de.y) * t };
  const cf = Math.cos(fi), sf = Math.sin(fi);
  const dx = (de.x - x2) / 2, dy = (de.y - y2) / 2;
  const x1l = cf * dx + sf * dy, y1l = -sf * dx + cf * dy;
  const lam = (x1l * x1l) / (rx * rx) + (y1l * y1l) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1l * y1l - ry * ry * x1l * x1l;
  const den = rx * rx * y1l * y1l + ry * ry * x1l * x1l;
  const coef = (grande === sentido ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxl = (coef * rx * y1l) / ry, cyl = (-coef * ry * x1l) / rx;
  const cx = cf * cxl - sf * cyl + (de.x + x2) / 2, cy = sf * cxl + cf * cyl + (de.y + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1l - cxl) / rx, (y1l - cyl) / ry);
  let dt = ang((x1l - cxl) / rx, (y1l - cyl) / ry, (-x1l - cxl) / rx, (-y1l - cyl) / ry);
  if (!sentido && dt > 0) dt -= 2 * Math.PI;
  if (sentido && dt < 0) dt += 2 * Math.PI;
  const a = t1 + dt * t;
  return { x: cx + rx * Math.cos(a) * cf - ry * Math.sin(a) * sf, y: cy + rx * Math.cos(a) * sf + ry * Math.sin(a) * cf };
}

function pontoDoSeg(de: Ponto, s: Seg, t: number, inicio: Ponto): Ponto {
  const u = 1 - t;
  switch (s.c) {
    case "L": return { x: de.x + (s.p[0] - de.x) * t, y: de.y + (s.p[1] - de.y) * t };
    case "Z": return { x: de.x + (inicio.x - de.x) * t, y: de.y + (inicio.y - de.y) * t };
    case "C": return {
      x: u * u * u * de.x + 3 * u * u * t * s.p[0] + 3 * u * t * t * s.p[2] + t * t * t * s.p[4],
      y: u * u * u * de.y + 3 * u * u * t * s.p[1] + 3 * u * t * t * s.p[3] + t * t * t * s.p[5],
    };
    case "Q": return { x: u * u * de.x + 2 * u * t * s.p[0] + t * t * s.p[2], y: u * u * de.y + 2 * u * t * s.p[1] + t * t * s.p[3] };
    case "A": return pontoDoArco(de, s.p, t);
    default: return de;
  }
}

/** O caminho vira uma lista de pontos com a distância acumulada (curvas em 64 passos). */
interface Amostra { x: number; y: number; dist: number }
const cacheAmostras = new Map<string, Amostra[]>();
function amostras(d: string): Amostra[] {
  const guardada = cacheAmostras.get(d);
  if (guardada) return guardada;
  const segs = lerCaminho(d);
  const pts: Amostra[] = [];
  let atual: Ponto = { x: 0, y: 0 }, inicio: Ponto = { x: 0, y: 0 }, dist = 0;
  for (const s of segs) {
    if (s.c === "M") {
      atual = { x: s.p[0], y: s.p[1] }; inicio = atual;
      if (!pts.length) pts.push({ ...atual, dist: 0 });
      else pts.push({ ...atual, dist }); // salto: não soma distância
      continue;
    }
    const passos = s.c === "L" || s.c === "Z" ? 1 : 64;
    let ant = atual;
    for (let k = 1; k <= passos; k++) {
      const q = pontoDoSeg(atual, s, k / passos, inicio);
      dist += Math.hypot(q.x - ant.x, q.y - ant.y);
      pts.push({ ...q, dist });
      ant = q;
    }
    atual = s.c === "Z" ? inicio : ant;
  }
  if (cacheAmostras.size > 500) cacheAmostras.clear();
  cacheAmostras.set(d, pts);
  return pts;
}

/** Comprimento total do caminho. */
export function getLength(d: string): number {
  const a = amostras(d);
  return a.length ? a[a.length - 1].dist : 0;
}

/** Ponto a uma distância do começo (preso às pontas). */
export function getPointAtLength(d: string, comprimento: number): Ponto {
  const a = amostras(d);
  if (!a.length) return { x: 0, y: 0 };
  const L = Math.max(0, Math.min(a[a.length - 1].dist, comprimento));
  let lo = 0, hi = a.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].dist < L) lo = m + 1; else hi = m; }
  if (lo === 0) return { x: a[0].x, y: a[0].y };
  const p0 = a[lo - 1], p1 = a[lo];
  const t = p1.dist === p0.dist ? 1 : (L - p0.dist) / (p1.dist - p0.dist);
  return { x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t };
}

/** Um caminho com vários "M" vira uma lista de caminhos, cada um começando no seu M. */
export function getSubpaths(d: string): string[] {
  const out: Seg[][] = [];
  let atual: Seg[] = [];
  let fim: [number, number] = [0, 0];
  for (const s of lerCaminho(d)) {
    if (s.c === "M") { if (atual.length > 1) out.push(atual); atual = [s]; fim = s.p; continue; }
    if (!atual.length) atual = [{ c: "M", p: fim }];
    atual.push(s);
    if (s.c !== "Z") fim = [s.p[s.p.length - 2], s.p[s.p.length - 1]];
  }
  if (atual.length > 1) out.push(atual);
  return out.map(escreverCaminho);
}

/** O traço se desenhando: progresso 0 = nada, 1 = inteiro (para strokeDasharray/strokeDashoffset). */
export function evolvePath(progresso: number, d: string): { strokeDasharray: string; strokeDashoffset: number } {
  const L = getLength(d);
  return { strokeDasharray: `${L} ${L}`, strokeDashoffset: L - L * Math.max(0, Math.min(1, progresso)) };
}

/** O mesmo desenho percorrido de trás para a frente (cada subcaminho, e a ordem deles). */
export function reversePath(d: string): string {
  const partes: string[] = [];
  for (const sub of getSubpaths(d)) {
    const segs = lerCaminho(sub);
    const ini = segs[0] as Extract<Seg, { c: "M" }>;
    let fechado = false;
    // pontos de chegada de cada segmento
    const chegadas: [number, number][] = [ini.p];
    const corpo: Seg[] = [];
    for (const s of segs.slice(1)) {
      if (s.c === "Z") { fechado = true; if (chegadas[chegadas.length - 1][0] !== ini.p[0] || chegadas[chegadas.length - 1][1] !== ini.p[1]) { corpo.push({ c: "L", p: [ini.p[0], ini.p[1]] }); chegadas.push(ini.p); } continue; }
      corpo.push(s);
      chegadas.push([s.p[s.p.length - 2], s.p[s.p.length - 1]]);
    }
    const ultimo = chegadas[chegadas.length - 1];
    const novo: Seg[] = [{ c: "M", p: [ultimo[0], ultimo[1]] }];
    for (let k = corpo.length - 1; k >= 0; k--) {
      const s = corpo[k], ant = chegadas[k];
      if (s.c === "L") novo.push({ c: "L", p: [ant[0], ant[1]] });
      else if (s.c === "C") novo.push({ c: "C", p: [s.p[2], s.p[3], s.p[0], s.p[1], ant[0], ant[1]] });
      else if (s.c === "Q") novo.push({ c: "Q", p: [s.p[0], s.p[1], ant[0], ant[1]] });
      else if (s.c === "A") novo.push({ c: "A", p: [s.p[0], s.p[1], s.p[2], s.p[3], s.p[4] ? 0 : 1, ant[0], ant[1]] });
    }
    if (fechado) novo.push({ c: "Z", p: [] });
    partes.unshift(escreverCaminho(novo));
  }
  return partes.join(" ");
}

/** Tudo vira cúbica (para misturar dois caminhos de formatos diferentes). */
function emCubicas(d: string): { inicio: [number, number]; cs: number[][] }[] {
  return getSubpaths(d).map((sub) => {
    const segs = lerCaminho(sub);
    const ini = (segs[0] as Extract<Seg, { c: "M" }>).p;
    let x = ini[0], y = ini[1];
    const cs: number[][] = [];
    for (const s of segs.slice(1)) {
      if (s.c === "C") { cs.push([...s.p]); x = s.p[4]; y = s.p[5]; }
      else if (s.c === "Q") { const [qx, qy, ex, ey] = s.p; cs.push([x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey]); x = ex; y = ey; }
      else {
        const [ex, ey] = s.c === "Z" ? ini : s.c === "A" ? [s.p[5], s.p[6]] : (s.p as [number, number]);
        if (s.c === "A") { // arco em 4 cúbicas aproximadas pelos pontos do próprio arco
          const de = { x, y };
          for (let k = 0; k < 4; k++) {
            const a = pontoDoArco(de, s.p, k / 4), b = pontoDoArco(de, s.p, (k + 1 / 3) / 4), c = pontoDoArco(de, s.p, (k + 2 / 3) / 4), e = pontoDoArco(de, s.p, (k + 1) / 4);
            // controles que fazem a cúbica passar por b e c
            const c1x = (-5 * a.x + 18 * b.x - 9 * c.x + 2 * e.x) / 6, c1y = (-5 * a.y + 18 * b.y - 9 * c.y + 2 * e.y) / 6;
            const c2x = (2 * a.x - 9 * b.x + 18 * c.x - 5 * e.x) / 6, c2y = (2 * a.y - 9 * b.y + 18 * c.y - 5 * e.y) / 6;
            cs.push([c1x, c1y, c2x, c2y, e.x, e.y]);
          }
        } else cs.push([x + (ex - x) / 3, y + (ey - y) / 3, x + (2 * (ex - x)) / 3, y + (2 * (ey - y)) / 3, ex, ey]);
        x = ex; y = ey;
      }
    }
    return { inicio: [ini[0], ini[1]], cs };
  });
}

/** Mistura dois caminhos: 0 = o primeiro, 1 = o segundo. Com os mesmos comandos, mistura número a número; senão, os
    dois viram cúbicas com a mesma quantidade de trechos. */
export function interpolatePath(valor: number, de: string, para: string): string {
  const a = lerCaminho(de), b = lerCaminho(para);
  if (a.length === b.length && a.every((s, i) => s.c === b[i].c && s.p.length === b[i].p.length)) {
    return escreverCaminho(a.map((s, i) => ({ c: s.c, p: s.p.map((v, k) => (s.c === "A" && (k === 3 || k === 4) ? (valor < 0.5 ? v : b[i].p[k]) : v + (b[i].p[k] - v) * valor)) }) as Seg));
  }
  const A = emCubicas(de), B = emCubicas(para);
  const n = Math.max(A.length, B.length);
  const repete = <T,>(xs: T[], i: number) => xs[Math.min(i, xs.length - 1)];
  const iguala = (cs: number[][], alvo: number, ini: [number, number]) => {
    const out = cs.length ? [...cs] : [[ini[0], ini[1], ini[0], ini[1], ini[0], ini[1]]];
    while (out.length < alvo) { const u = out[out.length - 1]; out.push([u[4], u[5], u[4], u[5], u[4], u[5]]); }
    return out;
  };
  const partes: string[] = [];
  for (let i = 0; i < n; i++) {
    const sa = repete(A, i), sb = repete(B, i);
    if (!sa || !sb) continue;
    const m = Math.max(sa.cs.length, sb.cs.length, 1);
    const ca = iguala(sa.cs, m, sa.inicio), cb = iguala(sb.cs, m, sb.inicio);
    const mix = (u: number, v: number) => u + (v - u) * valor;
    let d = `M ${fmt(mix(sa.inicio[0], sb.inicio[0]))} ${fmt(mix(sa.inicio[1], sb.inicio[1]))}`;
    for (let k = 0; k < m; k++) d += ` C ${ca[k].map((v, j) => fmt(mix(v, cb[k][j]))).join(" ")}`;
    partes.push(d);
  }
  return partes.join(" ");
}

/** Caixa que contém o desenho (pelas amostras do caminho). */
export function getBoundingBox(d: string): { x1: number; y1: number; x2: number; y2: number; width: number; height: number; viewBox: string } {
  const a = amostras(d);
  if (!a.length) return { x1: 0, y1: 0, x2: 0, y2: 0, width: 0, height: 0, viewBox: "0 0 0 0" };
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const p of a) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); }
  return { x1, y1, x2, y2, width: x2 - x1, height: y2 - y1, viewBox: `${x1} ${y1} ${x2 - x1} ${y2 - y1}` };
}

/** Direção do caminho (vetor de tamanho 1) a uma distância do começo. */
export function getTangentAtLength(d: string, comprimento: number): Ponto {
  const L = getLength(d);
  if (!L) return { x: 1, y: 0 };
  const passo = Math.max(L / 2000, 1e-3);
  const a = getPointAtLength(d, Math.max(0, Math.min(L - passo, comprimento - passo / 2)));
  const b = getPointAtLength(d, Math.max(passo, Math.min(L, comprimento + passo / 2)));
  const n = Math.hypot(b.x - a.x, b.y - a.y);
  return n ? { x: (b.x - a.x) / n, y: (b.y - a.y) / n } : { x: 1, y: 0 };
}

/** Passa cada ponto do caminho por uma função (entortar, girar, esticar). Retas e curvas mantêm o tipo; arcos viram
    cúbicas antes, para entortar junto. */
export function warpPath(d: string, f: (p: Ponto) => Ponto): string {
  const partes: string[] = [];
  for (const sub of getSubpaths(d)) {
    const segs = lerCaminho(sub);
    const temArco = segs.some((s) => s.c === "A");
    if (temArco) {
      for (const { inicio, cs } of emCubicas(sub)) {
        const i = f({ x: inicio[0], y: inicio[1] });
        let out = `M ${fmt(i.x)} ${fmt(i.y)}`;
        for (const c of cs) {
          const a = f({ x: c[0], y: c[1] }), b = f({ x: c[2], y: c[3] }), e = f({ x: c[4], y: c[5] });
          out += ` C ${[a.x, a.y, b.x, b.y, e.x, e.y].map(fmt).join(" ")}`;
        }
        if (segs[segs.length - 1].c === "Z") out += " Z";
        partes.push(out);
      }
      continue;
    }
    partes.push(escreverCaminho(segs.map((s) => {
      if (s.c === "Z") return s;
      const p = [...s.p];
      for (let k = 0; k + 1 < p.length; k += 2) { const q = f({ x: p[k], y: p[k + 1] }); p[k] = q.x; p[k + 1] = q.y; }
      return { c: s.c, p } as Seg;
    })));
  }
  return partes.join(" ");
}
