import { useLayoutEffect } from "react";

/* Diagnóstico da abertura do dn.estudio (11/10): "demora para carregar quando clico no link do chat". Marca o tempo de
   cada etapa desde que o editor começou a abrir, mede as travadas da página (o WebKit não tem "longtask": um relógio
   de 50 ms que atrasa = página ocupada) e os arquivos que mais demoraram (só o nome, sem o link assinado). */

let inicio = typeof performance !== "undefined" ? performance.now() : 0;
const marcas: Record<string, number> = {};
const travas: { em: number; ms: number }[] = [];
let relogio: ReturnType<typeof setInterval> | undefined;
// rastro (11/10, 2ª rodada): a 1ª leitura mostrou 13 s de página parada sem dizer o quê; cada passo entra aqui com o
// tempo, e o que fica antes e depois de uma travada aponta o culpado
const passos: { em: number; n: string }[] = [];
const curto = (u: string) => { try { return new URL(u, location.href).pathname.split("/").filter(Boolean).slice(-1)[0]?.slice(0, 40) ?? ""; } catch { return u.slice(-30); } };
let ouvindoMidia = false;
const EVENTOS_DE_MIDIA = ["loadstart", "loadedmetadata", "loadeddata", "canplay", "seeking", "seeked", "error"];

/** Anota um passo da abertura (até 30 s depois de começar). */
export function passo(nome: string) {
  if (relogio && passos.length < 500) passos.push({ em: Math.round(performance.now() - inicio), n: nome });
}

export function comecarAbertura() {
  inicio = performance.now();
  // o navegador guarda 250 arquivos por padrão e o dn.os já usou antes de o editor abrir: limpa e aumenta
  try { performance.clearResourceTimings(); performance.setResourceTimingBufferSize(1500); } catch { /* segue */ }
  for (const k of Object.keys(marcas)) delete marcas[k];
  travas.length = 0; passos.length = 0; desenhos.clear();
  if (relogio) clearInterval(relogio);
  // eventos de vídeo e áudio não sobem pela página, mas a captura no documento pega todos (editor e conversa)
  if (!ouvindoMidia) {
    ouvindoMidia = true;
    for (const t of EVENTOS_DE_MIDIA) document.addEventListener(t, (e) => {
      const el = e.target as HTMLMediaElement | null;
      if (el && (el.tagName === "VIDEO" || el.tagName === "AUDIO")) passo(`${t}:${el.tagName === "VIDEO" ? "v" : "a"}:${curto(el.currentSrc || el.src)}`);
    }, true);
  }
  let antes = performance.now();
  relogio = setInterval(() => {
    const agora = performance.now(), atraso = agora - antes - 50;
    if (atraso > 120 && travas.length < 60) travas.push({ em: Math.round(antes - inicio), ms: Math.round(atraso) });
    antes = agora;
    if (agora - inicio > 30_000 && relogio) { clearInterval(relogio); relogio = undefined; }
  }, 50);
}

/** Marca a etapa (só a primeira vez desde o começo da abertura). */
export function marcar(nome: string) {
  if (!(nome in marcas)) marcas[nome] = Math.round(performance.now() - inicio);
}

export function relatorioDaAbertura() {
  const recursos = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
    .filter((r) => r.startTime >= inicio - 50)
    .map((r) => ({ nome: (() => { try { const u = new URL(r.name); return `${u.host.split(".")[0]}…/${u.pathname.split("/").filter(Boolean).slice(-1)[0] ?? ""}`.slice(0, 70); } catch { return r.name.slice(-40); } })(),
      tipo: r.initiatorType, comeco: Math.round(r.startTime - inicio), ms: Math.round(r.duration), kb: Math.round((r.transferSize || r.encodedBodySize || 0) / 1024) }))
    .sort((a, b) => b.ms - a.ms);
  return { marcas: { ...marcas }, travas: [...travas], passos: [...passos], visivel: document.visibilityState, foco: document.hasFocus(), recursos_lentos: recursos.slice(0, 15), recursos_total: recursos.length, kb_total: recursos.reduce((s, r) => s + r.kb, 0) };
}

/** Passo a cada vez que este pedaço da tela termina de desenhar (React), até 25 vezes por nome. */
const desenhos = new Map<string, number>();
export function usePassoAoDesenhar(nome: string) {
  useLayoutEffect(() => {
    if (!relogio) return;
    const n = (desenhos.get(nome) ?? 0) + 1; desenhos.set(nome, n);
    if (n <= 25) passo(`desenho:${nome}`);
  });
}
