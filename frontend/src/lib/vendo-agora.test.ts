import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Errar para "estou vendo" cala o celular de quem não está olhando. Por isso o
// "saí" tem de sair na hora, e o aviso só vale enquanto é repetido (PK-28).

const api = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/api", () => ({ api }));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36";
const corpos = () => (api.mock.calls as unknown as [string, { body: { conversas: string[] } }][]).map((c) => c[1].body.conversas);

describe("avisarServidor", () => {
  let avisar: typeof import("./vendo-agora").avisarServidor;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    api.mockClear();
    localStorage.setItem("hsos:push:endpoint", "https://web.push.apple.com/x");
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
    ({ avisarServidor: avisar } = await import("./vendo-agora"));
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); });

  it("avisa, repete enquanto a conversa está na tela e para ao sair", () => {
    let tela = ["agente:nina"];
    avisar(() => tela);
    vi.advanceTimersByTime(50_000);
    expect(corpos()).toEqual([["agente:nina"], ["agente:nina"], ["agente:nina"]]);
    tela = [];
    avisar(() => tela);
    vi.advanceTimersByTime(100_000);
    expect(corpos()).toHaveLength(4);
    expect(corpos()[3]).toEqual([]);
  });

  it("evento repetido com a mesma tela não vira pedido novo", () => {
    avisar(() => ["canal:1"]);
    avisar(() => ["canal:1"]);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("fora do iPhone, ou sem push neste aparelho, não chama", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ANDROID);
    avisar(() => ["canal:1"]);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
    localStorage.clear();
    avisar(() => ["canal:1"]);
    expect(api).not.toHaveBeenCalled();
  });
});
