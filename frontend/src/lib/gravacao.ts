/** Gravação de áudio no campo — spec 2026-12-08-campo-de-mensagem. */

/** Teto: aos 10 minutos a tela para sozinha (o servidor recusa acima de 25 MB). */
export const MAX_GRAVACAO_SEG = 600;

export function tempoDaGravacao(seg: number): string {
  const m = Math.floor(seg / 60);
  return `${m}:${String(seg % 60).padStart(2, "0")}`;
}
