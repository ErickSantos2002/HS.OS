import "@testing-library/jest-dom";

// Teste em ambiente `node` (o do empacotador do vídeo) não tem janela.
if (typeof window !== "undefined") Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// O jsdom não tem DOMRect, e o menu de contexto do Radix usa `DOMRect.fromRect`
// ao abrir: sem isto a suíte termina com 5 erros soltos mesmo passando.
if (!globalThis.DOMRect?.fromRect) {
  class Retangulo {
    constructor(public x = 0, public y = 0, public width = 0, public height = 0) {}
    get left() { return this.x; }
    get top() { return this.y; }
    get right() { return this.x + this.width; }
    get bottom() { return this.y + this.height; }
    static fromRect(r: Partial<DOMRect> = {}) { return new Retangulo(r.x, r.y, r.width, r.height); }
  }
  Object.defineProperty(globalThis, "DOMRect", { writable: true, configurable: true, value: Retangulo });
}
