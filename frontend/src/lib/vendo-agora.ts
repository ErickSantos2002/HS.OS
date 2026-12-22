/**
 * Esta aba diz ao servidor qual conversa está na tela (PK-28, PK-50).
 *
 * ⚠️ **Todo aparelho avisa, não só o iPhone.** Até 22/12/2026 o computador só
 * calava a si mesmo, e quem conversava nele recebia no celular cada mensagem
 * que já estava lendo. O servidor cala todos os aparelhos da pessoa e apaga os
 * avisos daquela conversa que já tinham chegado.
 *
 * O aviso vale 40 s no servidor e é repetido a cada 25 s enquanto a conversa
 * estiver aberta. Sair da conversa ou ir para o fundo apaga na hora; 3 minutos
 * sem mexer em nada também: a tela aberta com a pessoa longe da mesa não pode
 * calar o celular dela.
 */
import { api } from "@/lib/api";

const REPETIR_MS = 25_000;
const PARADO_MS = 3 * 60_000;
const SINAIS = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const;

/** Um id por aba: a aba que perde o foco não apaga o "estou vendo" da outra. */
const aparelho = Array.from(crypto.getRandomValues(new Uint8Array(12)),
  (b) => b.toString(16).padStart(2, "0")).join("");

let relogio: ReturnType<typeof setInterval> | null = null;
let ultimo = "";
let mexeuEm = Date.now();
let naTelaAgora: () => string[] = () => [];

const parado = () => Date.now() - mexeuEm >= PARADO_MS;

function bater(repetindo: boolean): void {
  const conversas = parado() ? [] : naTelaAgora();
  const chave = conversas.join("|");
  if (!conversas.length && relogio) { clearInterval(relogio); relogio = null; }
  // Nada mudou: quem repete é o relógio, não cada evento de foco.
  if (chave === ultimo && !(repetindo && chave)) return;
  ultimo = chave;
  // `keepalive`: o "saí" precisa chegar mesmo com o app indo para o fundo.
  void api("/push/vendo", { method: "PUT", body: { aparelho, conversas }, keepalive: true })
    .catch(() => { ultimo = ""; });
  if (conversas.length && !relogio) relogio = setInterval(() => bater(true), REPETIR_MS);
}

export function avisarServidor(naTela: () => string[]): void {
  naTelaAgora = naTela;
  bater(false);
}

if (typeof window !== "undefined") {
  for (const sinal of SINAIS) {
    window.addEventListener(sinal, () => {
      const voltou = parado();
      mexeuEm = Date.now();
      if (voltou) bater(false);
    }, { passive: true, capture: true });
  }
}
