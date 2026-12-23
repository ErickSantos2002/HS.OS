/* Revisor do dn.estudio (05/10): o pente fino que o agente não consegue fazer só pela transcrição.
   Recebe os sinais de cada trecho da montagem (analise/examinar.py: volume a cada 0,1 s, rosto e
   olhos a cada 0,2 s) e aponta onde há coisa que não devia estar no vídeo:
     - som sem fala (tosse, pigarro, riso, respiração forte);
     - rosto que vira ou some e olho fechado por mais de meio segundo fora da fala (reação depois de errar);
     - corte no meio de uma palavra;
     - palavra esticada demais (a transcrição engoliu uma repetição ou tropeço);
     - silêncio que sobrou dentro do trecho.
   Quem decide o que fazer é o agente (ou a pessoa); aqui só os pontos, com o tempo e uma sugestão. */
import { duracaoMaxima } from "./montagem";
import { tempoEm, type LinhaDoTempo } from "./linha-do-tempo";
import type { Palavra } from "./projeto";

export interface SinaisDoTrecho {
  midia: string; de: number; ate: number;
  som: { t: number; db: number }[];
  rosto: { t: number; rosto: boolean; olhos: number; perfil: boolean }[];
}
export type TipoDePonto = "som_sem_fala" | "rosto_virou" | "olhos_fechados" | "corte_no_meio" | "palavra_esticada" | "silencio";
export interface PontoDaRevisao {
  tipo: TipoDePonto; pedaco: string; midia: string;
  de: number; ate: number;          // segundos da mídia
  tempo: number;                    // onde aparece no vídeo final
  detalhe: string; sugestao: string;
}

const r2 = (x: number) => Math.round(x * 100) / 100;
/** fim real da palavra: o Whisper estica a última sílaba por cima do silêncio */
const fimReal = (w: Palavra) => Math.min(w.ate, w.de + duracaoMaxima(w.texto));

/** Junta amostras seguidas que passam no teste em trechos [de, ate], com o passo de cada amostra. */
function trechos<T extends { t: number }>(amostras: T[], passo: number, ok: (a: T) => boolean, minimo: number) {
  const out: { de: number; ate: number }[] = [];
  let ini: number | null = null, ult = 0;
  for (const a of amostras) {
    if (ok(a)) { if (ini === null) ini = a.t; ult = a.t; }
    else if (ini !== null) { if (ult + passo - ini >= minimo - 1e-6) out.push({ de: ini, ate: ult + passo }); ini = null; }
  }
  if (ini !== null && ult + passo - ini >= minimo - 1e-6) out.push({ de: ini, ate: ult + passo });
  return out;
}

export function revisarMontagem(linha: LinhaDoTempo, transcricao: Record<string, Palavra[]>, sinais: SinaisDoTrecho[],
  limiarDb: Record<string, number> = {}): PontoDaRevisao[] {
  const pontos: PontoDaRevisao[] = [];
  for (const p of linha.pedacos) {
    const ws = (transcricao[p.midia] ?? []).filter((w) => w.ate > p.de - 0.5 && w.de < p.ate + 0.5);
    const falando = (t: number) => ws.some((w) => t >= w.de - 0.12 && t <= fimReal(w) + 0.12);
    const dentro = (t: number) => t >= p.de && t < p.ate;
    const s = sinais.filter((x) => x.midia === p.midia && x.ate > p.de && x.de < p.ate);
    const som = s.flatMap((x) => x.som).filter((a) => dentro(a.t)).sort((a, b) => a.t - b.t);
    const rosto = s.flatMap((x) => x.rosto).filter((a) => dentro(a.t)).sort((a, b) => a.t - b.t);
    const limiar = limiarDb[p.midia] ?? -40;
    const ponto = (tipo: TipoDePonto, de: number, ate: number, detalhe: string, sugestao: string) =>
      pontos.push({ tipo, pedaco: p.id, midia: p.midia, de: r2(de), ate: r2(ate), tempo: r2(tempoEm(p, Math.max(p.de, de))), detalhe, sugestao });
    const apagar = (de: number, ate: number) => `operar → apagar_fala com midia ${p.midia}, de ${r2(de)}, ate ${r2(ate)} (ou aparar o pedaço ${p.id}, se for na ponta)`;

    // som alto sem ninguém falando: tosse, pigarro, riso, respiração forte
    for (const t of trechos(som, 0.1, (a) => a.db > limiar + 8 && !falando(a.t + 0.05), 0.2))
      ponto("som_sem_fala", t.de - 0.1, t.ate + 0.1, `som forte sem fala (${t.de.toFixed(1)}–${t.ate.toFixed(1)} s): tosse, pigarro, riso ou respiração`, apagar(t.de - 0.1, t.ate + 0.1));

    // rosto: o de frente some (virou a cabeça, saiu) por 0,4 s ou mais — conta fora da fala ou nas pontas do trecho
    const naPonta = (a: { de: number; ate: number }) => a.ate > p.ate - 1.2 || a.de < p.de + 0.6;
    for (const t of trechos(rosto, 0.2, (a) => !a.rosto, 0.4)) {
      const fora = !falando((t.de + t.ate) / 2);
      if (fora || naPonta(t)) ponto("rosto_virou", t.de, t.ate, `o rosto sai de frente (${t.de.toFixed(1)}–${t.ate.toFixed(1)} s)${fora ? " sem fala" : " na ponta do trecho"}${rosto.some((a) => a.perfil && a.t >= t.de && a.t < t.ate) ? ", de perfil" : ""}`, apagar(t.de, t.ate));
    }
    // olhos fechados por 0,6 s ou mais fora da fala (o detector erra com a pessoa falando; piscada é mais curta)
    for (const t of trechos(rosto, 0.2, (a) => a.rosto && a.olhos === 0 && !falando(a.t), 0.6))
      ponto("olhos_fechados", t.de, t.ate, `olhos fechados sem fala (${t.de.toFixed(1)}–${t.ate.toFixed(1)} s): reação, careta ou pensando`, apagar(t.de, t.ate));

    // corte no meio de palavra (na entrada ou na saída do trecho). Pedaço colado no vizinho do mesmo vídeo
    // (dividido na tesoura) não é corte; 0,1 s de folga porque o Whisper erra o começo das palavras nessa ordem
    const i = linha.pedacos.indexOf(p), ant = linha.pedacos[i - 1], prox = linha.pedacos[i + 1];
    const coladoDepois = !!prox && prox.midia === p.midia && Math.abs(prox.de - p.ate) < 0.1;
    const coladoAntes = !!ant && ant.midia === p.midia && Math.abs(p.de - ant.ate) < 0.1;
    for (const w of ws) {
      if (!coladoDepois && w.de < p.ate - 0.1 && fimReal(w) > p.ate + 0.1 && w.de > p.de)
        ponto("corte_no_meio", w.de, fimReal(w), `o trecho termina no meio de "${w.texto}"`, `aparar o pedaço ${p.id} com ate ${r2(fimReal(w) + 0.08)} (inteira) ou ${r2(w.de - 0.02)} (sem ela)`);
      if (!coladoAntes && w.de < p.de - 0.1 && fimReal(w) > p.de + 0.1)
        ponto("corte_no_meio", w.de, fimReal(w), `o trecho começa no meio de "${w.texto}"`, `aparar o pedaço ${p.id} com de ${r2(w.de - 0.05)} (inteira) ou ${r2(fimReal(w) + 0.02)} (sem ela)`);
    }
    // palavra esticada no meio (não a última do trecho): a transcrição engoliu algo ali
    const meio = ws.filter((w) => w.de >= p.de && w.ate < p.ate - 0.3);
    for (const w of meio) {
      const dur = w.ate - w.de;
      if (dur > 1.8 && dur > 4 * duracaoMaxima(w.texto))
        ponto("palavra_esticada", w.de, w.ate, `"${w.texto}" ocupa ${dur.toFixed(1)} s: a transcrição pode ter pulado uma repetição, tosse ou tropeço`,
          `acao retranscrever com midia ${p.midia}, de ${r2(Math.max(0, w.de - 1.5))}, ate ${r2(w.ate + 1)}; depois corte a parte ruim com apagar_fala`);
    }
    // silêncio que sobrou: mais de 0,9 s sem fala e sem som
    for (const t of trechos(som, 0.1, (a) => a.db < limiar + 3 && !falando(a.t + 0.05), 0.9))
      if (t.de > p.de + 0.15 && t.ate < p.ate - 0.15) ponto("silencio", t.de, t.ate, `${(t.ate - t.de).toFixed(1)} s de silêncio dentro do trecho`, apagar(t.de + 0.1, t.ate - 0.1));
  }
  // o mesmo lugar apontado por dois motivos fica uma vez só (o primeiro motivo, que é o mais forte)
  return pontos.sort((a, b) => a.tempo - b.tempo).filter((x, i, l) => !l.slice(0, i).some((y) => y.midia === x.midia && y.de < x.ate && x.de < y.ate && y.tipo === x.tipo));
}
