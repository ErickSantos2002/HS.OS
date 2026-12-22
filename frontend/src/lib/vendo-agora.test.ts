import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Errar para "estou vendo" cala o celular de quem não está olhando. Por isso o
// "saí" tem de sair na hora, e o aviso só vale enquanto é repetido (PK-28/50).

const api = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/api", () => ({ api }));

type Corpo = { aparelho: string; conversas: string[] };
const corpos = () => (api.mock.calls as unknown as [string, { body: Corpo }][]).map((c) => c[1].body);
const conversas = () => corpos().map((c) => c.conversas);

describe("avisarServidor", () => {
  let avisar: typeof import("./vendo-agora").avisarServidor;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    api.mockClear();
    ({ avisarServidor: avisar } = await import("./vendo-agora"));
  });
  afterEach(() => { avisar(() => []); vi.useRealTimers(); });

  it("o computador avisa, mesmo sem push ligado nele", () => {
    // Só o iPhone avisava: quem lia no computador recebia tudo no celular.
    avisar(() => ["canal:1"]);
    expect(conversas()).toEqual([["canal:1"]]);
    expect(corpos()[0].aparelho).toBeTruthy();
  });

  it("repete enquanto a conversa está na tela e para ao sair", () => {
    let tela = ["agente:nina"];
    avisar(() => tela);
    vi.advanceTimersByTime(50_000);
    expect(conversas()).toEqual([["agente:nina"], ["agente:nina"], ["agente:nina"]]);
    tela = [];
    avisar(() => tela);
    vi.advanceTimersByTime(100_000);
    expect(conversas()).toHaveLength(4);
    expect(conversas()[3]).toEqual([]);
  });

  it("evento repetido com a mesma tela não vira pedido novo", () => {
    avisar(() => ["canal:1"]);
    avisar(() => ["canal:1"]);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("quem levantou da mesa com a conversa aberta volta a ser avisado no celular", () => {
    avisar(() => ["canal:1"]);
    vi.advanceTimersByTime(4 * 60_000);
    expect(conversas().at(-1)).toEqual([]);
    window.dispatchEvent(new Event("pointermove"));
    expect(conversas().at(-1)).toEqual(["canal:1"]);
  });
});
