/* Etapas da edição (05/10, desenho aprovado pelo Rodrigo). Primeiro vem o que muda o tempo do vídeo,
   depois o que fica por cima dele — assim um efeito nunca sai do lugar porque um trecho foi cortado depois.
   Cada etapa tem uma aprovação; a pessoa pode pedir para pular ("já gera o final"). */

export type NumeroDaEtapa = 1 | 2 | 3;
export interface EtapaDoProjeto { atual: NumeroDaEtapa; aprovadas: Partial<Record<"1" | "2" | "3", string>> }

export const ETAPAS: Record<NumeroDaEtapa, { nome: string; curto: string; entra: string; aprova: string }> = {
  1: { nome: "Corte e ritmo", curto: "Corte", entra: "takes bons, erros e reações fora, nomes certos na legenda", aprova: "a montagem" },
  2: { nome: "Visual", curto: "Visual", entra: "preset, cor, legenda, transições, gancho e efeitos", aprova: "a amostra de 8 s" },
  3: { nome: "Som e acabamento", curto: "Som e acabamento", entra: "música, voz, revisão dos cortes, capa, versões e o final", aprova: "o vídeo final" },
};

/** "Depois: Visual (…) → Som e acabamento (…)" — o que ainda vem pela frente. */
export function oQueVemDepois(atual: NumeroDaEtapa): string {
  const resto = ([1, 2, 3] as NumeroDaEtapa[]).filter((n) => n > atual);
  return resto.map((n) => `${ETAPAS[n].nome} (${ETAPAS[n].entra})`).join(" → ");
}

/** Etapa já aprovada? (a 3 aprovada = vídeo final entregue) */
export const etapaFeita = (e: EtapaDoProjeto | undefined, n: NumeroDaEtapa) => !!e?.aprovadas?.[String(n) as "1"];
