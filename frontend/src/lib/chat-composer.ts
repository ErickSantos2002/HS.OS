export const CHAT_COMPOSER_MIN_HEIGHT = 40;
// Três linhas (20 px cada + 12 px de respiro) e depois rola — como no DN.OS
// (spec 2026-12-08-campo-de-mensagem). Eram 120 px, ~6 linhas, e o campo
// comia a conversa ao colar um texto.
export const CHAT_COMPOSER_MAX_HEIGHT = 72;

let resizeRafId: number | null = null;

export function resizeComposerTextarea(element: HTMLTextAreaElement | null) {
  if (!element) return;

  if (resizeRafId !== null) cancelAnimationFrame(resizeRafId);

  resizeRafId = requestAnimationFrame(() => {
    resizeRafId = null;
    element.style.height = "auto";
    const nextHeight = Math.min(
      Math.max(element.scrollHeight, CHAT_COMPOSER_MIN_HEIGHT),
      CHAT_COMPOSER_MAX_HEIGHT,
    );

    element.style.height = `${nextHeight}px`;
    element.style.overflowY = element.scrollHeight > CHAT_COMPOSER_MAX_HEIGHT ? "auto" : "hidden";
  });
}

export function resetComposerTextarea(element: HTMLTextAreaElement | null) {
  if (!element) return;
  if (resizeRafId !== null) {
    cancelAnimationFrame(resizeRafId);
    resizeRafId = null;
  }
  element.style.height = `${CHAT_COMPOSER_MIN_HEIGHT}px`;
  element.style.overflowY = "hidden";
}
