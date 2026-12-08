/*
 * Cor oficial de cada agente (PK-45, item 4.4 do cartão 2880).
 *
 * A cor sai da própria foto — ninguém vai cadastrar cor a cor para 30
 * agentes. Algoritmo do DN.OS (07/09): 24 famílias de matiz, cada pixel
 * saturado vota (ignora fundo escuro, brilho branco e transparência), vence a
 * família mais presente, clareada para brilhar sobre fundo escuro.
 *
 * ⚠️ Diferente do DN.OS, a cor NÃO é lida da foto no navegador a cada tela:
 * aqui a foto vem por `/storage` → 302 → URL assinada do R2, e o
 * redirecionamento entre origens manda `Origin: null`, que o R2 não aceita —
 * o canvas sairia "sujo" e `getImageData` lançaria. Então a cor é calculada
 * NO ENVIO da foto (o navegador tem o arquivo na mão) e gravada em
 * `agent_profiles.color`. As fotos de antes de 08/12/2026 receberam a cor por
 * script único, com o mesmo algoritmo em Python.
 */
import { useEffect, useState } from "react";
import { getAgentEntry, subscribeAgentCatalog } from "@/lib/agent-catalog";

function hsl(r: number, g: number, b: number): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === R) h = ((G - B) / d + (G < B ? 6 : 0)) / 6;
  else if (max === G) h = ((B - R) / d + 2) / 6;
  else h = ((R - G) / d + 4) / 6;
  return [h, s, l];
}

/** Cor dominante saturada de pixels RGBA; `null` para foto cinza ou escura. */
export function corDominante(d: Uint8ClampedArray | number[]): string | null {
  const BINS = 24;
  const peso = new Array<number>(BINS).fill(0);
  const somaH = new Array<number>(BINS).fill(0), somaS = new Array<number>(BINS).fill(0), somaL = new Array<number>(BINS).fill(0);
  for (let i = 0; i + 3 < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const [h, s, l] = hsl(d[i], d[i + 1], d[i + 2]);
    if (s < 0.35 || l < 0.12 || l > 0.9) continue;
    const w = s * (1 - Math.abs(l - 0.5) * 1.2);
    if (w <= 0) continue;
    const k = Math.floor(h * BINS) % BINS;
    peso[k] += w; somaH[k] += h * w; somaS[k] += s * w; somaL[k] += l * w;
  }
  let melhor = -1, maior = 0;
  for (let k = 0; k < BINS; k++) if (peso[k] > maior) { maior = peso[k]; melhor = k; }
  if (melhor < 0 || maior < 2) return null;
  const H = Math.round((somaH[melhor] / maior) * 360) % 360;
  const S = Math.min(100, Math.round((somaS[melhor] / maior) * 100 + 10));
  const L = Math.min(68, Math.max(48, Math.round((somaL[melhor] / maior) * 100 + 8)));
  return `hsl(${H} ${S}% ${L}%)`;
}

/** Cor de uma foto que está na mão (envio). `null` se não der. */
export async function corDaFoto(blob: Blob): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(blob);
    const N = 32;
    const c = document.createElement("canvas");
    c.width = N; c.height = N;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, N, N);
    return corDominante(ctx.getImageData(0, 0, N, N).data);
  } catch {
    return null;
  }
}

/** "hsl(200 80% 55%)" → "200 80% 55%", para `--agent-accent`. Qualquer outra coisa → null. */
export function acentoDaCor(cor: string | null | undefined): string | null {
  const m = cor?.trim().match(/^hsl\(\s*(\d{1,3})\s+(\d{1,3})%\s+(\d{1,3})%\s*\)$/i);
  return m ? `${m[1]} ${m[2]}% ${m[3]}%` : null;
}

/** Cor gravada do agente (vem no catálogo, de `/agents`); `null` sem cor. */
export function useCorDoAgente(agentId?: string | null): string | null {
  const ler = () => (agentId ? acentoDaCor(getAgentEntry(agentId)?.color) : null);
  const [acento, setAcento] = useState<string | null>(ler);
  useEffect(() => {
    setAcento(ler());
    return subscribeAgentCatalog(() => setAcento(ler()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId]);
  return acento;
}

/** Estilo que troca o acento do agente num pedaço da tela. */
export function estiloDoAcento(acento: string | null): React.CSSProperties | undefined {
  return acento ? ({ ["--agent-accent" as string]: acento } as React.CSSProperties) : undefined;
}
