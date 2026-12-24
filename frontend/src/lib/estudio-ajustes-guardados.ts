/**
 * Ajustes que o motor não conseguiu gravar (#2801). Sem isto, sair do editor com a máquina de vídeo fora perdia o que a
 * pessoa fez. Ficam neste navegador, por pessoa e por vídeo, e voltam quando ela abre o vídeo de novo.
 */
import type { Pendente } from "@/lib/video/reaplicar";

/** `feitos`: "passo|autor|quando|resumo" de cada ajuste, para não refazer o que chegou ao motor sem a resposta voltar. */
export interface AjustesGuardados { pendentes: Pendente[]; feitos: string[] }

const GUARDAR_MS = 15 * 24 * 3600_000;
const chave = (projeto: string, quem: string) => `hsos-estudio-ajustes:${quem}:${projeto}`;

export function guardarAjustes(projeto: string, quem: string, a: AjustesGuardados): boolean {
  try { localStorage.setItem(chave(projeto, quem), JSON.stringify({ ...a, quando: Date.now() })); return true; } catch { return false; }
}
export function esquecerAjustes(projeto: string, quem: string) {
  try { localStorage.removeItem(chave(projeto, quem)); } catch { /* sem storage não há o que esquecer */ }
}
/** Lê e apaga: se não gravar de novo, o editor guarda outra vez. */
export function pegarAjustes(projeto: string, quem: string): AjustesGuardados | null {
  try {
    const a = JSON.parse(localStorage.getItem(chave(projeto, quem)) ?? "null") as (AjustesGuardados & { quando: number }) | null;
    esquecerAjustes(projeto, quem);
    return a && Array.isArray(a.pendentes) && Array.isArray(a.feitos) && a.pendentes.length && Date.now() - a.quando < GUARDAR_MS ? a : null;
  } catch { return null; }
}
