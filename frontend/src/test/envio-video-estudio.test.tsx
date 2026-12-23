/**
 * Vídeo grande pelo chat da Cora e retomada (#2801). O que custaria: reenviar
 * gigabytes porque a aba fechou; juntar dois vídeos diferentes no mesmo arquivo;
 * e insistir num envio que a máquina já recusou por falta de espaço.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useChatMedia } from "@/hooks/use-chat-media";
import { esquecerLinks } from "@/lib/estudio-links";

const m = vi.hoisted(() => ({ api: vi.fn(), chamadas: [] as string[], erro: vi.fn(), info: vi.fn(), gravar: vi.fn(), mandar: vi.fn(), preencher: vi.fn() }));
vi.mock("@/lib/api", async (o) => ({ ...(await o<typeof import("@/lib/api")>()), api: m.api, lerUsuarioDoToken: () => "ana" }));
vi.mock("@/lib/chat-persistence", () => ({ appendToConversations: m.gravar }));
vi.mock("@/lib/chat-sender", () => ({ sendMessageInBackground: m.mandar }));
vi.mock("@/lib/opcoes-do-agente", () => ({ preencherResposta: m.preencher }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: m.erro, info: m.info } }));

const MB = 1024 * 1024, BASE = "https://video.exemplo/a/x.e/", LEITURA = "https://video.exemplo/a/x.l/";
/** Arquivo com tamanho de mentira: o pedaço vai no XHR falso, nenhum byte é lido. */
function grande(nome = "bruto.mp4", tamanho = 150 * MB, data = 1000, type = "video/mp4") {
  const f = new File(["x"], nome, { type, lastModified: data });
  Object.defineProperty(f, "size", { value: tamanho });
  Object.defineProperty(f, "slice", { value: (de: number, ate: number) => ({ size: ate - de }) });
  return f;
}

/** O serviço da VPS: guarda quantos bytes tem de cada projeto e responde como ele. */
let servidor: Record<string, number>, pedidos: string[], cair: (n: number) => { status: number; erro?: string } | null;
class XhrFalso {
  upload: { onprogress?: (e: unknown) => void; onload?: () => void } = {};
  status = 0; responseText = ""; url = "";
  onload?: () => void; onerror?: () => void; onloadend?: () => void;
  open(_: string, url: string) { this.url = url; }
  abort() { /* quem cancela já rejeitou */ }
  send(corpo: { size: number }) {
    const u = new URL(this.url), projeto = u.pathname.split("/")[3], offset = Number(u.searchParams.get("offset")), total = Number(u.searchParams.get("total"));
    pedidos.push(`${projeto}@${offset / MB}`);
    setTimeout(() => {
      const problema = cair(pedidos.length);
      if (problema?.status === 0) { this.onerror?.(); this.onloadend?.(); return; }
      const dizer = (s: number, j: object) => { this.status = s; this.responseText = JSON.stringify(j); this.onload?.(); this.onloadend?.(); };
      // como no motor: a chave do `/link` só lê
      if (!u.pathname.startsWith("/a/x.e/")) return dizer(403, { ok: false, erro: "link sem permissão de edição" });
      if (problema) return dizer(problema.status, { ok: false, erro: problema.erro });
      if (offset === 0) servidor[projeto] = 0;
      if ((servidor[projeto] ?? 0) !== offset) return dizer(409, { ok: false, recebido: servidor[projeto] ?? 0 });
      servidor[projeto] = offset + corpo.size;
      dizer(200, servidor[projeto] < total ? { ok: true, parcial: true, recebido: servidor[projeto] } : { ok: true });
    }, 0);
  }
}

let pode: boolean, sumiu: boolean, comecou: boolean, criados: number;
/** "Reabrir a aba": o que estava na memória some, o localStorage fica. */
async function abrirAba() { cleanup(); vi.resetModules(); esquecerLinks(); return import("@/lib/video/novo-video"); }
let novo: Awaited<ReturnType<typeof abrirAba>>;
const pedido = (arquivos: File[], recado = "40 segundos") => ({ nome: "Capacete", arquivos, links: [], recado, pasta: null });

beforeEach(async () => {
  localStorage.clear(); servidor = {}; pedidos = []; cair = () => null; pode = true; sumiu = false; comecou = false; criados = 0; m.chamadas.length = 0;
  for (const f of [m.erro, m.info, m.preencher, m.mandar]) f.mockReset();
  m.gravar.mockReset().mockImplementation(async (_u, _a, msg) => msg);
  m.api.mockReset().mockImplementation(async (c: string, o?: { method?: string }) => {
    m.chamadas.push(`${o?.method ?? "GET"} ${c}`);
    if (c === "/estudio/acesso") return { pode, admin: false, instalado: true };
    if (c === "/estudio/projetos") { criados++; return { projeto: `cap-${criados}`, base: `${BASE}cap-${criados}` }; }
    const { ErroApi } = await import("@/lib/api");
    if (c.endsWith("/link")) { if (sumiu) throw new ErroApi(404, "não está mais"); return { url: `${LEITURA}${c.split("/")[3]}` }; }
    if (c.endsWith("/retomar")) { if (sumiu) throw new ErroApi(404, "não existe"); return comecou ? { base: null, comecou } : { base: `${BASE}${c.split("/")[3]}`, comecou }; }
    return {};
  });
  vi.stubGlobal("XMLHttpRequest", XhrFalso);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
  novo = await abrirAba();
});
afterEach(() => { act(() => { novo.cancelarEnvio(); }); cleanup(); vi.unstubAllGlobals(); });

describe("anexo no chat", () => {
  const anexar = async (agente: string, ...fs: File[]) => {
    const { result } = renderHook(() => useChatMedia(agente));
    await act(() => result.current.handlePasteOrDrop({ files: fs } as unknown as DataTransfer));
    return result;
  };

  it("até 100 MB continua sendo anexo comum, sem perguntar nada", async () => {
    const r = await anexar("cora", grande("curto.mp4", 100 * MB));
    expect(r.current.staged).toHaveLength(1);
    expect(await r.current.mandarAoEstudio("oi")).toBeNull();
    expect(m.api).not.toHaveBeenCalled();
  });

  it("acima disso cria pela API, envia, e o texto chega à Cora depois da análise começar", async () => {
    const r = await anexar("openclaw:cora", grande());
    expect(r.current.staged[0].name).toBe("bruto.mp4");
    let foi: boolean | null = null;
    await act(async () => { foi = await r.current.mandarAoEstudio("40 segundos, vertical"); });
    expect(foi).toBe(true);
    expect(r.current.staged).toHaveLength(0);
    await waitFor(() => expect(m.mandar).toHaveBeenCalledTimes(1));
    expect(m.chamadas).toEqual(["GET /estudio/acesso", "POST /estudio/projetos"]);
    expect(servidor["cap-1"]).toBe(150 * MB);
    expect(m.mandar.mock.calls[0][1][0].content).toContain("40 segundos, vertical");
  });

  it.each([
    ["fora da lista", "cora", () => { pode = false; }, grande()],
    ["outro agente", "nina", () => {}, grande()],
    ["não é vídeo", "cora", () => {}, grande("base.zip", 150 * MB, 1, "application/zip")],
  ])("%s: vale o limite comum e nada vai ao estúdio", async (_, agente, preparar, f) => {
    preparar();
    const r = await anexar(agente, f);
    expect(r.current.staged).toHaveLength(0);
    expect(m.erro).toHaveBeenCalledWith(`"${f.name}" passa do limite de 100 MB.`);
    expect(m.chamadas.filter((c) => c !== "GET /estudio/acesso")).toEqual([]);
    expect(pedidos).toEqual([]);
  });

  it("mais de 8 GB: diz o limite do estúdio", async () => {
    const r = await anexar("cora", grande("dia-inteiro.mov", 8_000_000_001));
    expect(r.current.staged).toHaveLength(0);
    expect(m.erro).toHaveBeenCalledWith("dia-inteiro.mov passa de 8 GB.");
  });

  it("o que não é vídeo grande fica no campo para outra mensagem", async () => {
    const r = await anexar("cora", grande(), grande("roteiro.pdf", 1 * MB, 1, "application/pdf"));
    await act(async () => { await r.current.mandarAoEstudio("oi"); });
    expect(r.current.staged.map((a) => a.name)).toEqual(["roteiro.pdf"]);
    expect(m.info).toHaveBeenCalled();
  });
});

describe("retomada", () => {
  it("a internet cai no meio: o 409 diz de onde continuar", async () => {
    cair = (n) => (n === 3 ? { status: 0 } : null);
    novo.enviarVideo(pedido([grande()]));
    await waitFor(() => expect(pedidos).toHaveLength(3));
    servidor["cap-1"] = 40 * MB; // metade do pedaço chegou antes da queda
    await waitFor(() => expect(m.mandar).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(pedidos.slice(0, 5)).toEqual(["cap-1@0", "cap-1@16", "cap-1@32", "cap-1@32", "cap-1@40"]);
    expect(servidor["cap-1"]).toBe(150 * MB);
  });

  /** Envia 48 MB e "fecha a aba" com o resto pendurado. */
  async function pelaMetade() {
    const espera = XhrFalso.prototype.send;
    XhrFalso.prototype.send = function (c) { if (pedidos.length < 3) espera.call(this, c); };
    novo.enviarVideo(pedido([grande()]));
    await waitFor(() => expect(servidor["cap-1"]).toBe(48 * MB));
    await act(() => new Promise((ok) => setTimeout(ok, 10)));
    XhrFalso.prototype.send = espera;
    novo = await abrirAba();
    pedidos = [];
  }

  it("fechou a aba e escolheu o mesmo arquivo: continua no mesmo vídeo, com o recado de antes", async () => {
    await pelaMetade();
    novo.enviarVideo(pedido([grande()], ""));
    await waitFor(() => expect(m.mandar).toHaveBeenCalledTimes(1));
    expect(criados).toBe(1);
    expect(pedidos[0]).toBe("cap-1@48");
    expect(m.mandar.mock.calls[0][1][0].content).toContain("40 segundos");
    expect(localStorage.length).toBe(0);
  });

  it.each([["outra data", () => grande("bruto.mp4", 150 * MB, 2000)], ["outro tamanho", () => grande("bruto.mp4", 151 * MB)], ["outro nome", () => grande("b.mp4")]])(
    "%s é outro arquivo: começa do zero, em outro vídeo", async (_, f) => {
      await pelaMetade();
      novo.enviarVideo(pedido([f()]));
      await waitFor(() => expect(m.mandar).toHaveBeenCalledTimes(1));
      expect(pedidos[0]).toBe("cap-2@0");
    });

  it("o rascunho já foi recolhido: começa de novo em vez de travar", async () => {
    await pelaMetade();
    sumiu = true;
    novo.enviarVideo(pedido([grande()]));
    await waitFor(() => expect(m.mandar).toHaveBeenCalledTimes(1));
    expect(pedidos[0]).toBe("cap-2@0");
  });

  it("a análise já tinha começado quando a aba fechou: só falta avisar a Cora", async () => {
    await pelaMetade();
    comecou = true;
    novo.enviarVideo(pedido([grande()], ""));
    await waitFor(() => expect(m.mandar).toHaveBeenCalledTimes(1));
    expect([criados, pedidos, vi.mocked(fetch).mock.calls.length]).toEqual([1, [], 0]);
  });

  it("subiu tudo e a análise não começou: cancelar não deixa o vídeo ocupando a máquina", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({ erro: "deu ruim" }) })));
    novo.enviarVideo(pedido([grande()]));
    await waitFor(() => expect(m.erro).toHaveBeenCalled());
    novo.cancelarEnvio();
    expect(m.chamadas).toContain("DELETE /estudio/projetos/cap-1?so_rascunho=true");
  });

  it("a conversa lembra do envio parado, e descartar apaga o rascunho", async () => {
    await pelaMetade();
    const { EnvioParaOEstudio } = await import("@/components/chat/EnvioParaOEstudio");
    render(<EnvioParaOEstudio />);
    expect(await screen.findByText(/Capacete.* parou em 32%/)).toBeTruthy();
    expect(screen.getByText(/Escolha o mesmo arquivo de novo para continuar/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(screen.queryByText(/parou em/)).toBeNull());
    expect(m.chamadas).toContain("DELETE /estudio/projetos/cap-1?so_rascunho=true");
    expect(localStorage.length).toBe(0);
  });

  it("sendo enviado em outra aba: esta não diz que parou nem mexe no envio", async () => {
    await pelaMetade();
    vi.stubGlobal("navigator", { ...navigator, locks: { query: async () => ({ held: [{ name: "hsos-estudio-envio" }] }), request: vi.fn() } });
    const { EnvioParaOEstudio } = await import("@/components/chat/EnvioParaOEstudio");
    render(<EnvioParaOEstudio />);
    novo.enviarVideo(pedido([grande()]));
    expect(await screen.findByText(/outra aba/)).toBeTruthy();
    expect(pedidos).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar envio" }));
    expect(m.chamadas.filter((c) => c.startsWith("DELETE"))).toEqual([]);
    expect(localStorage.length).toBe(1);
  });
});

describe("recusa do estúdio", () => {
  it.each([[507, "sem espaço na máquina de vídeo"], [413, "arquivo grande demais (até 8 GB)"]])("%i para na hora, com o motivo na conversa", async (status, erro) => {
    cair = () => ({ status, erro });
    const { EnvioParaOEstudio } = await import("@/components/chat/EnvioParaOEstudio");
    render(<EnvioParaOEstudio />);
    act(() => { novo.enviarVideo(pedido([grande()])); });
    expect(await screen.findByText(new RegExp(erro.slice(0, 18)))).toBeTruthy();
    await new Promise((ok) => setTimeout(ok, 50));
    expect(pedidos).toHaveLength(1);
    expect(m.gravar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar envio" }));
    expect(m.preencher).toHaveBeenCalledWith("40 segundos");
  });

  it("sem espaço já na criação: nenhum byte sai", async () => {
    m.api.mockImplementation(async () => { throw new Error("Sem espaço no Estúdio agora."); });
    const { EnvioParaOEstudio } = await import("@/components/chat/EnvioParaOEstudio");
    render(<EnvioParaOEstudio />);
    act(() => { novo.enviarVideo(pedido([grande()])); });
    expect(await screen.findByText(/Sem espaço no Estúdio agora/)).toBeTruthy();
    expect(pedidos).toEqual([]);
  });
});
