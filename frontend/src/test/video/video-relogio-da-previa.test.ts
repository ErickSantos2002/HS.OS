import { describe, expect, it } from "vitest";
import { lacoDeAmostra, relogioDaPrevia } from "@/lib/video/relogio";

describe("relógio da prévia", () => {
  it("parado, vale o tempo da página; tocando, o do último quadro", () => {
    expect(relogioDaPrevia.agora(3)).toBe(3);
    relogioDaPrevia.tocar(true);
    relogioDaPrevia.avisar(7.25);
    expect(relogioDaPrevia.agora(3)).toBe(7.25);
    relogioDaPrevia.tocar(false);
    expect(relogioDaPrevia.agora(3)).toBe(3);
  });
  it("avisa quem escuta e para de avisar ao sair", () => {
    const vistos: number[] = [];
    const sair = relogioDaPrevia.ouvir((t) => vistos.push(t));
    relogioDaPrevia.avisar(1);
    sair();
    relogioDaPrevia.avisar(2);
    expect(vistos).toEqual([1]);
  });
});

describe("laço das amostras do catálogo", () => {
  it("para com a prévia tocando e volta ao parar", () => {
    const pedidos: FrameRequestCallback[] = [];
    const raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (f) => { pedidos.push(f); return pedidos.length; };
    globalThis.cancelAnimationFrame = () => {};
    const vistos: number[] = [];
    const el = document.createElement("div");
    const sair = lacoDeAmostra(el, (agora) => vistos.push(agora));
    // sem IntersectionObserver no teste, a amostra conta como visível
    pedidos.shift()?.(1);
    expect(vistos).toEqual([1]);
    relogioDaPrevia.tocar(true);
    pedidos.shift()?.(2); // o quadro já pedido chega depois do play: não desenha
    expect(vistos).toEqual([1]);
    relogioDaPrevia.tocar(false);
    pedidos.pop()?.(3);
    expect(vistos).toEqual([1, 3]);
    sair();
    globalThis.requestAnimationFrame = raf; globalThis.cancelAnimationFrame = caf;
  });
});
