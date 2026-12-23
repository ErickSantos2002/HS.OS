/* Onde está o rosto (15/10, ideia do Claude Creator Studio reescrita do nosso jeito): a análise guarda, para cada
   vídeo, a caixa do rosto ao longo do tempo (midia.rostos = [t, x, y, w, h], frações do quadro ORIGINAL). Aqui ela
   vira caixa no quadro FINAL (depois do recorte para o formato e do zoom do trecho), e cada bloco da legenda ganha
   o rosto do tempo dele — a legenda desvia sozinha (legenda.ts, foraDoRosto).
   Rosto do detector = da testa ao queixo; a área protegida vai dos olhos ao queixo. */
import type { Enquadramento, Midia, Projeto } from "./projeto";
import type { LinhaDoTempo, PedacoNoTempo } from "./linha-do-tempo";
import type { BlocoDeLegenda } from "./legenda";

export interface Caixa { x: number; y: number; w: number; h: number }

/** O rosto da mídia no segundo `t` dela: a amostra mais perto, até 0,6 s de distância (sem rosto perto = null). */
export function rostoNaMidia(m: Pick<Midia, "rostos">, t: number): Caixa | null {
  const r = m.rostos;
  if (!r?.length) return null;
  let lo = 0, hi = r.length - 1;
  while (lo < hi) { const meio = (lo + hi) >> 1; if (r[meio][0] < t) lo = meio + 1; else hi = meio; }
  const perto = [r[lo], r[lo - 1]].filter(Boolean).sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0];
  if (!perto || Math.abs(perto[0] - t) > 0.6) return null;
  return { x: perto[1], y: perto[2], w: perto[3], h: perto[4] };
}

/** O rosto no segundo `t` da mídia, entre as duas amostras vizinhas (rastreio, 16/10: a etiqueta anda junto, sem
    pular de amostra em amostra). Amostras a mais de 1 s uma da outra não se misturam: vale a mais perto. */
export function rostoInterpolado(m: Pick<Midia, "rostos">, t: number): Caixa | null {
  const r = m.rostos;
  if (!r?.length) return null;
  let hi = r.findIndex((x) => x[0] >= t);
  if (hi === -1) hi = r.length;
  const a = r[hi - 1], b = r[hi];
  if (a && b && b[0] - a[0] <= 1) {
    const k = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
    const mis = (i: number) => a[i] + (b[i] - a[i]) * k;
    return { x: mis(1), y: mis(2), w: mis(3), h: mis(4) };
  }
  return rostoNaMidia(m, t);
}

/** Caixa do quadro original → quadro final: o vídeo cobre o formato (escala e corta no centro) e depois o zoom
    do trecho amplia em volta do foco (a mesma conta do motor, baseDoTrecho). */
export function noQuadro(c: Caixa, m: Pick<Midia, "largura" | "altura">, saida: { largura: number; altura: number }, enq: Pick<Enquadramento, "foco_x" | "foco_y">, zoom = 1): Caixa {
  const sw = m.largura || saida.largura, sh = m.altura || saida.altura, W = saida.largura, H = saida.altura;
  const s = Math.max(W / sw, H / sh), SW = sw * s, SH = sh * s;
  const ox = (SW - W) / 2, oy = (SH - H) / 2;
  const px = (f: number) => (f * SW - ox) * zoom - (W * zoom - W) * enq.foco_x;
  const py = (f: number) => (f * SH - oy) * zoom - (H * zoom - H) * enq.foco_y;
  const x1 = px(c.x), y1 = py(c.y), x2 = px(c.x + c.w), y2 = py(c.y + c.h);
  return { x: x1 / W, y: y1 / H, w: (x2 - x1) / W, h: (y2 - y1) / H };
}

const uniao = (a: Caixa | null, b: Caixa): Caixa => {
  if (!a) return b;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Cada bloco da legenda com o rosto do tempo dele, já no quadro final (a união do começo, do meio e do fim do
    bloco: a pessoa se mexe enquanto o bloco está na tela). Sem rosto medido, o bloco fica como está. */
export function comRostos(blocos: BlocoDeLegenda[], p: Pick<Projeto, "midias" | "saida">, linha: Pick<LinhaDoTempo, "pedacos">): BlocoDeLegenda[] {
  const midias = new Map(p.midias.map((m) => [m.id, m]));
  const pedacos = new Map<string, PedacoNoTempo>(linha.pedacos.map((x) => [x.id, x]));
  const saida = { largura: p.saida?.largura ?? 1080, altura: p.saida?.altura ?? 1920 };
  return blocos.map((b) => {
    const ws = b.palavras;
    if (!ws.length) return b;
    let rosto: Caixa | null = null;
    for (const w of [ws[0], ws[Math.floor(ws.length / 2)], ws[ws.length - 1]]) {
      const m = midias.get(w.midia), ped = pedacos.get(w.pedaco);
      if (!m?.rostos?.length || !ped) continue;
      const c = rostoNaMidia(m, (w.de_midia + w.ate_midia) / 2);
      if (!c) continue;
      const e = ped.enquadramento;
      const frac = ped.fim > ped.inicio ? Math.max(0, Math.min(1, (w.inicio - ped.inicio) / (ped.fim - ped.inicio))) : 0;
      const zoom = e.zoom + ((e.zoom_fim ?? e.zoom) - e.zoom) * frac;
      rosto = uniao(rosto, noQuadro(c, m, saida, e, zoom));
    }
    return rosto ? { ...b, rosto } : b;
  });
}

/** Faixa que a legenda não cobre: dos olhos ao queixo (a caixa do detector começa na testa). */
export function areaProtegida(r: Caixa): { topo: number; baixo: number; esquerda: number; direita: number } {
  return { topo: r.y + r.h * 0.22, baixo: r.y + r.h * 1.06, esquerda: r.x - r.w * 0.05, direita: r.x + r.w * 1.05 };
}

/** Novo centro (fração da altura) para uma legenda de `altura` que hoje ocupa [topo, topo+altura] e [esq, dir] na
    largura, para sair de cima do rosto sem sair da área segura [min, max]. Prefere embaixo do queixo; não cabendo,
    acima da cabeça; nenhum dos dois cabe inteiro: o que cobrir menos (de preferência boca e queixo, não os olhos).
    null = já está livre. */
export function centroForaDoRosto(leg: { topo: number; altura: number; esquerda: number; direita: number }, rosto: Caixa,
  area: { topo: number; baixo: number }, folga = 0.012): number | null {
  const a = areaProtegida(rosto);
  const cobre = (topo: number) => Math.max(0, Math.min(topo + leg.altura, a.baixo) - Math.max(topo, a.topo));
  const ladoALado = leg.direita > a.esquerda && leg.esquerda < a.direita;
  if (!ladoALado || cobre(leg.topo) <= 0) return null;
  const cabe = (topo: number) => topo >= area.topo - 1e-6 && topo + leg.altura <= area.baixo + 1e-6;
  const embaixo = a.baixo + folga, cabeca = rosto.y - rosto.h * 0.3, emCima = cabeca - folga - leg.altura;
  if (cabe(embaixo)) return embaixo + leg.altura / 2;
  if (cabe(emCima)) return emCima + leg.altura / 2;
  // não cabe inteira: encosta na borda da área segura do lado que cobre menos
  const opcoes = [Math.min(embaixo, area.baixo - leg.altura), Math.max(emCima, area.topo)];
  const melhor = opcoes.sort((x, y) => cobre(x) - cobre(y))[0];
  return cobre(melhor) < cobre(leg.topo) ? melhor + leg.altura / 2 : null;
}

/* ---------- trilha do rosto (29/11, janela do apresentador): o centro do rosto ao longo de um trecho da mídia, a cada
   0,25 s, com os buracos do detector preenchidos (vale o último lugar conhecido; antes do 1º, o 1º) e suavizado
   (média de 1,25 s) para a janela não tremer. O motor vira a trilha numa expressão do ffmpeg; o editor lê o ponto. */
export interface PontoDoRosto { t: number; x: number; y: number }
export function trilhaDoRosto(m: Pick<Midia, "rostos">, de: number, ate: number, passo = 0.25): PontoDoRosto[] | null {
  if (!m.rostos?.length || !(ate > de)) return null;
  const brutos: ({ x: number; y: number } | null)[] = [];
  const n = Math.max(2, Math.ceil((ate - de) / passo) + 1);
  for (let i = 0; i < n; i++) { const c = rostoInterpolado(m, de + i * passo); brutos.push(c ? { x: c.x + c.w / 2, y: c.y + c.h / 2 } : null); }
  const primeiro = brutos.find(Boolean);
  if (!primeiro) return null;
  let ultimo = primeiro;
  const cheios = brutos.map((c) => (c ? (ultimo = c) : ultimo));
  const k = 2; // média de 5 amostras
  return cheios.map((_, i) => {
    const viz = cheios.slice(Math.max(0, i - k), i + k + 1);
    return { t: +(de + i * passo).toFixed(3), x: +(viz.reduce((s, c) => s + c.x, 0) / viz.length).toFixed(4), y: +(viz.reduce((s, c) => s + c.y, 0) / viz.length).toFixed(4) };
  });
}
export function pontoDaTrilha(tr: PontoDoRosto[], t: number): { x: number; y: number } {
  if (t <= tr[0].t) return tr[0];
  for (let i = 1; i < tr.length; i++) if (t <= tr[i].t) { const a = tr[i - 1], b = tr[i], k = (t - a.t) / (b.t - a.t); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; }
  return tr[tr.length - 1];
}
/** A trilha numa expressão do ffmpeg (linear por partes), no tempo `tempo` (segundos da mídia). */
export function expressaoDaTrilha(tr: PontoDoRosto[], campo: "x" | "y", tempo: string): string {
  let ex = `${tr[tr.length - 1][campo]}`;
  for (let i = tr.length - 1; i >= 1; i--) {
    const a = tr[i - 1], b = tr[i];
    ex = `if(lt(${tempo},${b.t}),${a[campo]}+(${(b[campo] - a[campo]).toFixed(4)})*(${tempo}-${a.t})/${(b.t - a.t).toFixed(3)},${ex})`;
  }
  return `if(lt(${tempo},${tr[0].t}),${tr[0][campo]},${ex})`;
}
