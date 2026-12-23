/* Som da prévia por trechos (03/10): o áudio de cada mídia é carregado uma vez
   (decodeAudioData) e cada pedaço da fala é agendado no relógio do AudioContext,
   emendado no tempo exato, com rampas curtas para não estalar (como o motor faz).

   Por quê: no app do Mac (WebKit), o som que saía dos <video> engasgava a cada
   corte — pular ou trocar de vídeo atrasa e até volta o tempo do vídeo (registro
   de 03/10). Agora o som não depende dos vídeos: eles ficam mudos e só desenham
   a imagem, seguindo este relógio, que é estável e nunca volta. */

import { guardarPicos } from "./picos";

/** velocidade ≠ 1 (10/10): o áudio dessa url já vem acelerado (voz limpa do serviço), o tempo t do original cai em t/velocidade */
export interface TrechoDeSom { midia: string; de: number; inicio: number; fim: number; volume?: number; velocidade?: number }

const RAMPA = 0.008;

/** Junta trechos [de, ate] que se tocam ou se sobrepõem (em ordem). */
export function juntarTrechos(lista: [number, number][]): [number, number][] {
  const saida: [number, number][] = [];
  for (const [a, b] of [...lista].sort((x, y) => x[0] - y[0])) {
    const ult = saida[saida.length - 1];
    if (ult && a <= ult[1]) ult[1] = Math.max(ult[1], b); else saida.push([a, b]);
  }
  return saida;
}

/** O que a voz limpa pedida agora vai cobrir (30/10): os trechos da mídia que a montagem usa, com a folga que o
    serviço limpa em volta (1 s; aqui 0,9 por segurança). O resto do arquivo dela vem em silêncio. */
export const coberturaDaVoz = (trechos: [number, number][]) => juntarTrechos(trechos.map(([a, b]) => [Math.max(0, a - 0.9), b + 0.9]));

/** O corte de agora cabe na voz que já veio? false = esticaram para fora: a parte nova tocaria muda. */
export const vozCobre = (cobertura: [number, number][], trechos: [number, number][]) =>
  trechos.every(([a, b]) => cobertura.some(([x, y]) => x <= a + 0.02 && b - 0.02 <= y));

export class SomDaPrevia {
  readonly ctx: AudioContext;
  /** Entrada do som (o player liga aqui os filtros de "tirar ruído" e o volume). */
  readonly entrada: GainNode;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private prontos = new Map<string, AudioBuffer>();
  /** veio o som original porque o serviço ainda limpava a voz (resposta redirecionada para a cópia leve) */
  private provisorios = new Set<string>();
  private fontes: AudioBufferSourceNode[] = [];
  private inicioCtx = 0;
  private inicioT = 0;
  private tocando = false;

  constructor() {
    this.ctx = new AudioContext();
    this.entrada = this.ctx.createGain();
  }

  /** Carrega (uma vez) o áudio de uma mídia. null = o navegador não conseguiu (a prévia usa o som do vídeo). */
  carregar(url: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(url);
    if (!p) {
      // redirecionada = veio o som original enquanto o serviço limpa; 503 = ainda limpando (voz acelerada): pergunta de novo depois
      p = fetch(url).then((r) => { if (r.redirected || r.status === 503) this.provisorios.add(url); return r.ok ? r.arrayBuffer() : Promise.reject(Error(String(r.status))); })
        .then((dados) => new Promise<AudioBuffer>((ok, falha) => this.ctx.decodeAudioData(dados, ok, falha)))
        .then((b) => { this.prontos.set(url, b); guardarPicos(url, b); return b; })
        .catch(() => null);
      this.buffers.set(url, p);
    }
    return p;
  }

  tem(url: string) { return this.prontos.has(url); }

  provisorio(url: string) { return this.provisorios.has(url); }

  /** A voz limpa que faltava ficou pronta? Pergunta ao serviço (sem baixar) e, se sim, carrega de novo.
      true = trocou: o player reagenda o som para ouvir já a voz limpa (09/10). */
  async conferir(url: string): Promise<boolean> {
    if (!this.provisorios.has(url)) return false;
    try {
      const r = await fetch(url, { method: "HEAD", redirect: "manual" });
      if (r.type === "opaqueredirect" || !r.ok) return false; // ainda limpando
    } catch { return false; }
    this.provisorios.delete(url);
    this.buffers.delete(url); // o som original continua tocando até a voz limpa chegar
    const b = await this.carregar(url);
    return !!b && !this.provisorios.has(url);
  }

  /** Agenda os trechos a partir de t0 (tempo do vídeo final). Devolve false se falta o áudio de alguma mídia. */
  tocar(trechos: TrechoDeSom[], t0: number, urlDe: (midia: string, velocidade: number) => string | undefined): boolean {
    this.parar();
    const futuros = trechos.filter((x) => x.fim > t0 + 0.005);
    if (futuros.some((x) => { const u = urlDe(x.midia, x.velocidade ?? 1); return !u || !this.prontos.has(u); })) return false;
    this.inicioCtx = this.ctx.currentTime + 0.06; // pequena folga para o primeiro trecho não cortar a ponta
    this.inicioT = t0;
    for (const x of futuros) {
      const v = x.velocidade ?? 1;
      const buf = this.prontos.get(urlDe(x.midia, v)!)!;
      const desde = Math.max(x.inicio, t0);
      const dur = x.fim - desde;
      const offset = x.de / v + (desde - x.inicio); // no áudio acelerado, o original anda v vezes mais rápido
      if (dur <= 0.005 || offset >= buf.duration) continue;
      const quando = this.inicioCtx + (desde - t0);
      const vol = Math.max(0, Math.min(2, x.volume ?? 1));
      const fonte = this.ctx.createBufferSource();
      fonte.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, quando);
      g.gain.linearRampToValueAtTime(vol, quando + Math.min(RAMPA, dur / 3));
      g.gain.setValueAtTime(vol, quando + Math.max(RAMPA, dur - RAMPA));
      g.gain.linearRampToValueAtTime(0, quando + dur);
      fonte.connect(g).connect(this.entrada);
      fonte.start(quando, offset, dur);
      this.fontes.push(fonte);
    }
    this.tocando = true;
    return true;
  }

  /** Onde estamos no vídeo final, pelo relógio do som (estável, nunca volta). */
  agora(): number {
    return this.inicioT + Math.max(0, this.ctx.currentTime - this.inicioCtx);
  }

  get ativo() { return this.tocando; }

  parar() {
    for (const f of this.fontes) { try { f.stop(); } catch { /* já parou */ } try { f.disconnect(); } catch { /* ok */ } }
    this.fontes = [];
    this.tocando = false;
  }
}
