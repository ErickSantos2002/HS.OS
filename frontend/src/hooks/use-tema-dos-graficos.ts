import { useEffect, useState } from "react";
import { temaDosGraficos } from "@/lib/tema-dos-graficos";
import type { TemaDosGraficos } from "@/lib/graficos";

/*
 * Tema dos gráficos e blocos no CHAT: segue o tema do app e refaz quando a
 * classe do <html> troca (claro/escuro). Cache por classe — resolver os tokens
 * custa uma sonda no DOM por cor, e cada mensagem com gráfico chamaria isso.
 */
let cache: { chave: string; tema: TemaDosGraficos } | null = null;

export function temaAtual(): TemaDosGraficos {
  const chave = typeof document !== "undefined" ? document.documentElement.className : "";
  if (cache && cache.chave === chave) return cache.tema;
  cache = { chave, tema: temaDosGraficos("atual") };
  return cache.tema;
}

export function useTemaDosGraficos(): TemaDosGraficos {
  const [tema, setTema] = useState<TemaDosGraficos>(temaAtual);
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const obs = new MutationObserver(() => setTema(temaAtual()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return tema;
}
