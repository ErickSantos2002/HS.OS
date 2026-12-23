/**
 * A faixa do vídeo na conversa da Cora (#2801). Entre mandar o vídeo e chegar
 * o primeiro cartão passam minutos: sem ela a pessoa não sabe se o pedido
 * andou. E ela não pode aparecer para quem não usa o estúdio nem em outra conversa.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { esquecerLinks } from "@/lib/estudio-links";
import { VideoNoEstudio } from "@/components/chat/VideoNoEstudio";

const { api, ouvintes } = vi.hoisted(() => ({ api: vi.fn(), ouvintes: new Map<string, (t: string, d: unknown) => void>() }));
vi.mock("@/lib/api", async (o) => ({ ...(await o<typeof import("@/lib/api")>()), api }));
vi.mock("@/lib/realtime", () => ({ assinar: (topico: string, fn: (t: string, d: unknown) => void) => { ouvintes.set(topico, fn); return () => ouvintes.delete(topico); } }));

let rotas: Record<string, unknown>, andamento: Record<string, unknown>;
const analisando = { ok: true, fase: "trabalhando", trabalho: { tipo: "analise", rotulo: "Analisando o vídeo", etapa: "ouvindo a fala", pct: 42 }, na_fila: [], recente: null, analisado: false, passos: [] };
const desenhar = (agente = "cora") => render(<QueryClientProvider client={new QueryClient()}><VideoNoEstudio agentId={agente} userId="ana" trabalhando={false} /></QueryClientProvider>);

beforeEach(() => {
  esquecerLinks(); ouvintes.clear(); api.mockReset();
  rotas = { "/estudio/acesso": { pode: true, admin: false, instalado: true }, "/estudio/em-andamento": { projeto: "um" },
    "/estudio/projetos/um/link": { url: "https://v.exemplo/a/9999999999.l.x/um" }, "/estudio/projetos/dois/link": { url: "https://v.exemplo/a/9999999999.l.x/dois" } };
  api.mockImplementation(async (c: string) => rotas[c]);
  andamento = analisando;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => andamento })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("faixa do vídeo em andamento", () => {
  it("mostra o que está sendo feito e quanto falta", async () => {
    desenhar();
    expect((await screen.findByRole("status")).textContent).toMatch(/Analisando o vídeo.*ouvindo a fala.*42%/);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("42");
  });

  it("some quando não há nada andando", async () => {
    andamento = { ...analisando, fase: "parado", trabalho: null, analisado: true };
    desenhar();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("não pergunta nada em outra conversa nem para quem não usa o estúdio", async () => {
    desenhar("midas");
    expect(api).not.toHaveBeenCalled();
    rotas["/estudio/acesso"] = { pode: false, admin: false, instalado: true };
    desenhar();
    await waitFor(() => expect(api).toHaveBeenCalledWith("/estudio/acesso"));
    await act(async () => {});
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("o aviso do motor troca para o vídeo em que a Cora mexeu agora", async () => {
    rotas["/estudio/em-andamento"] = { projeto: null };
    desenhar();
    await waitFor(() => expect(ouvintes.has("usuario:ana")).toBe(true));
    act(() => ouvintes.get("usuario:ana")!("estudio-trabalhando", { projeto: "dois", agente: "cora" }));
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain("/dois/andamento.json");
  });
});
