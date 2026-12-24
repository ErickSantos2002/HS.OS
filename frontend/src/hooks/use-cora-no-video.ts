/** "A Cora está mexendo neste vídeo": acende a moldura do editor e apaga 20 s depois do último sinal dela (#2801). */
import { useCallback, useEffect, useRef, useState } from "react";
import { assinar } from "@/lib/realtime";

export const CORA_APAGA_MS = 20_000;

export function useCoraNoVideo(projeto: string, userId?: string) {
  const [acesa, setAcesa] = useState(false);
  const fim = useRef<number>();
  const acender = useCallback(() => {
    setAcesa(true);
    window.clearTimeout(fim.current);
    fim.current = window.setTimeout(() => setAcesa(false), CORA_APAGA_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(fim.current), []);
  // enquanto ela lê e procura ainda não há versão nova: o motor avisa pelo tempo real. Só o vídeo aberto conta.
  useEffect(() => {
    if (!userId) return;
    return assinar(`usuario:${userId}`, (tipo, dados) => {
      if (tipo === "estudio-trabalhando" && (dados as { projeto?: string } | null)?.projeto === projeto) acender();
    });
  }, [projeto, userId, acender]);
  /** Chegou versão nova do vídeo, feita por `autor`. */
  const mexeram = useCallback((autor: string) => { if (autor === "cora") acender(); }, [acender]);
  return { acesa, mexeram };
}
