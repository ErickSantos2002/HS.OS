/**
 * O iPhone diz ao servidor qual conversa está na tela (PK-28).
 *
 * ⚠️ Só no WebKit da Apple. Nos outros navegadores o service worker pergunta à
 * aba na hora do push; no iPhone ele é obrigado a mostrar toda notificação que
 * chega, então quem tem de calar é o servidor, antes de mandar.
 *
 * O aviso vale 40 s no servidor e é repetido a cada 25 s enquanto a conversa
 * estiver aberta. Sair da conversa ou ir para o fundo apaga na hora.
 */
import { api } from "@/lib/api";

const REPETIR_MS = 25_000;

let relogio: ReturnType<typeof setInterval> | null = null;
let ultimo = "";

export function ehWebKitDaApple(ua: string): boolean {
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|Android/.test(ua);
}

function endpoint(): string | null {
  try { return localStorage.getItem("hsos:push:endpoint"); } catch { return null; }
}

export function avisarServidor(naTela: () => string[]): void {
  if (typeof navigator === "undefined" || !ehWebKitDaApple(navigator.userAgent)) return;
  const bater = (repetindo: boolean) => {
    const alvo = endpoint();
    const conversas = alvo ? naTela() : [];
    const chave = conversas.join("|");
    if (!conversas.length && relogio) { clearInterval(relogio); relogio = null; }
    // Nada mudou: quem repete é o relógio, não cada evento de foco.
    if (!alvo || (chave === ultimo && !(repetindo && chave))) return;
    ultimo = chave;
    // `keepalive`: o "saí" precisa chegar mesmo com o app indo para o fundo.
    void api("/push/vendo", { method: "PUT", body: { endpoint: alvo, conversas }, keepalive: true })
      .catch(() => { ultimo = ""; });
    if (conversas.length && !relogio) relogio = setInterval(() => bater(true), REPETIR_MS);
  };
  bater(false);
}
