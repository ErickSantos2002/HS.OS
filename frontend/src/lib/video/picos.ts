/* Onda do som na linha do tempo (04/10): picos de cada áudio, guardados por endereço.
   A fala reaproveita o áudio que a prévia já decodificou (som-da-previa); a música,
   que toca num <audio>, é decodificada aqui uma vez. */
import { useEffect, useState } from "react";
import { passo as marcarPasso } from "@/lib/video/abertura";

/** Picos por segundo guardados (o desenho escolhe quantos usa conforme o zoom). */
export const PICOS_POR_SEGUNDO = 50;

const picos = new Map<string, Float32Array>();
const pedidos = new Map<string, Promise<void>>();
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

/** Guarda os picos de um áudio já decodificado (chamado pela prévia). */
export function guardarPicos(url: string, b: AudioBuffer) {
  if (picos.has(url)) return;
  const t0 = performance.now();
  const passo = Math.max(1, Math.floor(b.sampleRate / PICOS_POR_SEGUNDO));
  const n = Math.ceil(b.length / passo);
  const saida = new Float32Array(n);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) {
      let m = 0;
      // amostra a cada 4 (basta para o desenho e é 4x mais rápido)
      for (let j = i * passo, fim = Math.min(d.length, j + passo); j < fim; j += 4) { const v = d[j] < 0 ? -d[j] : d[j]; if (v > m) m = v; }
      if (m > saida[i]) saida[i] = m;
    }
  }
  picos.set(url, saida);
  marcarPasso(`picos:${url.split("?")[0].split("/").pop()?.slice(0, 30)}:${Math.round(performance.now() - t0)}ms`);
  avisar();
  marcarPasso("picos:avisou");
}

/** Decodifica um áudio só para a onda (música). */
function carregar(url: string) {
  if (picos.has(url) || pedidos.has(url)) return;
  const p = (async () => {
    try {
      marcarPasso("musica:pedida");
      const dados = await fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(Error(String(r.status)))));
      marcarPasso("musica:chegou");
      const ctx = new OfflineAudioContext(1, 1, 22050);
      const b = await new Promise<AudioBuffer>((ok, falha) => ctx.decodeAudioData(dados, ok, falha));
      guardarPicos(url, b);
    } catch { /* sem onda: a faixa mostra só a cor */ }
  })();
  pedidos.set(url, p);
}

/** Picos das urls pedidas; `buscar` = decodifica aqui as que ainda não vieram (a música). */
export function usePicos(urls: (string | undefined)[], buscar: (string | undefined)[] = []) {
  const [, setVersao] = useState(0);
  useEffect(() => {
    const f = () => setVersao((v) => v + 1);
    ouvintes.add(f);
    return () => { ouvintes.delete(f); };
  }, []);
  const chave = buscar.filter(Boolean).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave já diz quando mudou
  useEffect(() => { buscar.forEach((u) => u && carregar(u)); }, [chave]);
  return (url: string | undefined) => (url ? picos.get(url) : undefined);
}

/** Caminho SVG da onda (espelhada no meio) para um trecho [de, ate] do áudio, em `largura` px. */
export function caminhoDaOnda(p: Float32Array, de: number, ate: number, largura: number, altura: number) {
  const colunas = Math.max(1, Math.floor(largura / 2));
  const meio = altura / 2;
  let topo = `M0 ${meio}`, base = "";
  for (let i = 0; i < colunas; i++) {
    const t0 = de + ((ate - de) * i) / colunas, t1 = de + ((ate - de) * (i + 1)) / colunas;
    let m = 0;
    for (let k = Math.floor(t0 * PICOS_POR_SEGUNDO), fim = Math.max(k + 1, Math.floor(t1 * PICOS_POR_SEGUNDO)); k < fim; k++) { const v = p[k % p.length]; if (v > m) m = v; } // % = música em volta
    const h = Math.max(0.5, Math.min(1, Math.sqrt(m)) * (meio - 1)); // raiz: fala baixa ainda aparece
    const x = ((i + 0.5) * largura) / colunas;
    topo += ` L${x.toFixed(1)} ${(meio - h).toFixed(1)}`;
    base = ` L${x.toFixed(1)} ${(meio + h).toFixed(1)}` + base;
  }
  return `${topo} L${largura} ${meio}${base} Z`;
}
