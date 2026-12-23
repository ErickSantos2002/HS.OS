/* Guias de alinhamento (07/10, como no Canva): ao arrastar na prévia, o elemento gruda no centro da tela e nas
   bordas/centros dos outros elementos quando chega perto, e a linha aparece. Frações do quadro (0 a 1). */
export interface Caixa { x: number; y: number; w: number; h: number }
export const LIMIAR_DA_GUIA = 0.012;

/** Desloca (dx, dy) para grudar na linha mais próxima de cada eixo; devolve as linhas a mostrar. */
export function alinharNasGuias(j: Caixa, dx: number, dy: number, outros: Caixa[], limiar = LIMIAR_DA_GUIA): { dx: number; dy: number; v: number[]; h: number[] } {
  const melhor = (cands: number[], alvos: number[]) => {
    let m: { d: number; t: number } | null = null;
    for (const c of cands) for (const t of alvos) { const d = t - c; if (Math.abs(d) < limiar && (!m || Math.abs(d) < Math.abs(m.d))) m = { d, t }; }
    return m;
  };
  const mx = melhor([j.x + dx, j.x + dx + j.w / 2, j.x + dx + j.w], [0.5, ...outros.flatMap((b) => [b.x, b.x + b.w / 2, b.x + b.w])]);
  const my = melhor([j.y + dy, j.y + dy + j.h / 2, j.y + dy + j.h], [0.5, ...outros.flatMap((b) => [b.y, b.y + b.h / 2, b.y + b.h])]);
  return { dx: dx + (mx?.d ?? 0), dy: dy + (my?.d ?? 0), v: mx ? [mx.t] : [], h: my ? [my.t] : [] };
}
