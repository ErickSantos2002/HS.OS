import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { irParaMensagem } from "@/lib/ir-para-mensagem";

/**
 * O clique na citação de um anexo (cartão #2749 do TaskHS, 07/12/2026).
 *
 * Os três consertos de 30/11 (b375782, 6f74983, 18c64fa) acertaram QUAL
 * mensagem procurar — no banco, as 25 citações gravadas desde então apontam o
 * id certo —, e o Erick continuou caindo na mais recente. O defeito era a
 * ROLAGEM: o clique rolava suave até a citada sem travar o "colar no fim", e a
 * primeira imagem que carregava no caminho disparava o ResizeObserver, que
 * devolvia a tela ao fim da conversa. Imagem é justamente o que a citação de
 * anexo tem por perto, por isso a de texto parecia funcionar.
 *
 * O link `?message=` do desktop já resolvia isso — trava e reafirma depois dos
 * reflows. Esta função é esse caminho, para a citação usar também.
 */

function montar(ids: string[]) {
  const caixa = document.createElement("div");
  for (const id of ids) {
    const el = document.createElement("div");
    el.dataset.messageId = id;
    el.scrollIntoView = vi.fn();
    caixa.appendChild(el);
  }
  document.body.appendChild(caixa);
  return caixa;
}

describe("irParaMensagem", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("trava a rolagem automática ANTES de rolar e só solta no fim", () => {
    const caixa = montar(["a", "b"]);
    const ordem: string[] = [];
    const alvo = caixa.querySelector<HTMLElement>('[data-message-id="a"]')!;
    (alvo.scrollIntoView as ReturnType<typeof vi.fn>).mockImplementation(() => ordem.push("rolou"));

    const ok = irParaMensagem(caixa, "a", {
      travar: () => ordem.push("travou"),
      soltar: () => ordem.push("soltou"),
    });

    expect(ok).toBe(true);
    expect(ordem.slice(0, 2)).toEqual(["travou", "rolou"]);
    vi.advanceTimersByTime(3000);
    expect(ordem[ordem.length - 1]).toBe("soltou");
  });

  it("reafirma a posição depois dos reflows de imagem", () => {
    const caixa = montar(["a"]);
    const alvo = caixa.querySelector<HTMLElement>('[data-message-id="a"]')!;
    irParaMensagem(caixa, "a", { travar: () => {}, soltar: () => {} });
    vi.advanceTimersByTime(3000);
    // a rolagem suave e pelo menos uma reafirmação seca
    expect((alvo.scrollIntoView as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(2);
    expect((alvo.scrollIntoView as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0]).toMatchObject({ behavior: "auto" });
  });

  it("destaca a mensagem e tira o destaque depois", () => {
    const caixa = montar(["a"]);
    const alvo = caixa.querySelector<HTMLElement>('[data-message-id="a"]')!;
    irParaMensagem(caixa, "a", { travar: () => {}, soltar: () => {}, classes: ["ring-2"] });
    expect(alvo.classList.contains("ring-2")).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(alvo.classList.contains("ring-2")).toBe(false);
  });

  it("sem a mensagem na tela devolve false e não trava nada", () => {
    const caixa = montar(["a"]);
    const travar = vi.fn();
    expect(irParaMensagem(caixa, "zzz", { travar, soltar: () => {} })).toBe(false);
    expect(travar).not.toHaveBeenCalled();
  });
});
