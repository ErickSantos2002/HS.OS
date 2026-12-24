/**
 * Cartões do HS.Estúdio no chat (#2801, do pacote do dn.os). O que custaria:
 * dois cliques mandarem a aprovação duas vezes; o clique com a Cora ainda
 * trabalhando sumir com o botão já travado; e o vídeo de um cartão antigo dar
 * erro sem dizer o motivo.
 */
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { ErroApi } from "@/lib/api";
import { APROVAR_CORTE, APROVAR_CORTE_DIRETO, SEGUIR_DIRETO, expiraEm, lerCartaoDoEstudio, linkVencido, trocarBase } from "@/lib/estudio-cartao";
import { esquecerLinks } from "@/lib/estudio-links";
import { usePreencherResposta, useRespostaPorOpcao } from "@/lib/opcoes-do-agente";
import { CartaoDoEstudio } from "@/components/chat/CartaoDoEstudio";
import { MarkdownMessageContent } from "@/components/chat/MessageContent";
import { esperaDaPrevia, type AndamentoDoEstudio } from "@/lib/video/andamento-estudio";

const { api, avisar } = vi.hoisted(() => ({ api: vi.fn(), avisar: vi.fn() }));
vi.mock("@/lib/api", async (o) => ({ ...(await o<typeof import("@/lib/api")>()), api }));
vi.mock("sonner", () => ({ toast: { info: avisar, error: avisar } }));

const BASE = "https://video.exemplo/a/9999999999.l.abc/video-abc123";
const VENCIDO = "https://video.exemplo/a/1791570492.l.velha/video-abc123";
const NOVO = "https://video.exemplo/a/9999999999.l.nova/video-abc123";
const ler = (o: Record<string, unknown>) => lerCartaoDoEstudio(JSON.stringify({ projeto: "video-abc123", nome: "Treinamento", ...o }))!;
const montagem = (extra = {}) => ler({ tipo: "montagem", duracao: 30, etapa: 1, aprovadas: [], estado_url: `${BASE}/estado.json`,
  cenas: [{ nome: "Gancho", inicio: 0, fim: 6 }, { nome: "A tese", inicio: 6, fim: 13 }, { nome: "Chamada", inicio: 13, fim: 30 }], ...extra });
const proposta = (extra = {}) => ler({ tipo: "proposta", etapa: 2, aprovadas: [1],
  presets: [{ id: "limpo", nome: "Limpo", descricao: "x" }, { id: "tecnologia", nome: "Tecnologia", descricao: "Frio" }],
  itens: [{ texto: "Palavra gigante no gancho", onde: "cena 1" }, { texto: "Zoom na frase forte", onde: "cena 3" }], ...extra });
const op = (letra: "A" | "B") => ({ letra, nome: `gancho ${letra}`, descricao: "calmo", url: `${BASE}/saidas/${letra}.mp4` });
const video = () => document.querySelector("video") as HTMLVideoElement;

const parado: AndamentoDoEstudio = { fase: "parado", trabalho: null, na_fila: [], recente: null, analisado: true,
  passos: [{ autor: "cora", resumo: "montou o corte", quando: new Date().toISOString() }], previa_pronta: null };
let andamento: AndamentoDoEstudio, saidas: Record<string, unknown>, assinatura = 0;
let enviadas: string[], preenchidas: string[], pode: boolean;
const desenhar = (c = montagem()) => render(<CartaoDoEstudio cartao={c} />, { wrapper: MemoryRouter });
const clicar = (nome: string | RegExp) => fireEvent.click(screen.getByRole("button", { name: nome }));

beforeEach(() => {
  esquecerLinks(); api.mockReset(); avisar.mockReset();
  andamento = parado; saidas = {}; enviadas = []; preenchidas = []; pode = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, json: async () => (String(url).includes("andamento.json") ? { ok: true, ...andamento } : { ok: true, saidas }) })));
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  renderHook(() => { useRespostaPorOpcao((t) => enviadas.push(t), pode); usePreencherResposta((t) => preenchidas.push(t)); });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("ler o bloco", () => {
  it("recusa JSON torto, cartão sem vídeo e endereço que não é http", () => {
    expect(lerCartaoDoEstudio('{"tipo":"montagem",')).toBeNull();
    expect(ler({ tipo: "amostra" })).toBeNull();
    expect(ler({ tipo: "amostra", url: "javascript:alert(1)" })).toBeNull();
    expect(ler({ tipo: "ganchos", opcoes: [op("A")] })).toBeNull();
  });

  it("no chat, o bloco vira cartão; o quebrado vira texto simples", () => {
    const bloco = (t: string) => "```estudio-video\n" + t + "\n```";
    const { unmount } = render(<MarkdownMessageContent text={bloco(JSON.stringify({ tipo: "final", projeto: "video-abc123", nome: "Pronto", url: `${BASE}/saidas/final.mp4` }))} />, { wrapper: MemoryRouter });
    expect(screen.getByText(/Vídeo final · Pronto/)).toBeTruthy();
    unmount();
    render(<MarkdownMessageContent text={bloco('{"tipo":"final","projeto":')} />, { wrapper: MemoryRouter });
    expect(screen.getByText(/"projeto"/)).toBeTruthy();
  });

  it("lê a validade do link e troca só o endereço do projeto", () => {
    expect(expiraEm(`${VENCIDO}/saidas/a.mp4`)).toBe(1791570492000);
    expect(linkVencido(`${VENCIDO}/saidas/a.mp4`)).toBe(true);
    expect(linkVencido("https://exemplo.com/video.mp4")).toBe(false);
    expect(trocarBase(`${VENCIDO}/saidas/a.mp4`, NOVO)).toBe(`${NOVO}/saidas/a.mp4`);
  });
});

describe("as cinco formas e o que cada botão manda", () => {
  it("montagem: aprovar envia, pedir ajuste só preenche o campo", () => {
    desenhar(montagem({ conferido: ["2 trechos com erro fora"], perguntas: ["Corto o final?"], fora: [{ texto: "é... então", motivo: "repetiu" }] }));
    expect(screen.getByLabelText(/Etapa 1 de 3: Corte e ritmo/)).toBeTruthy();
    expect(screen.getByText(/2 trechos com erro fora/)).toBeTruthy();
    expect(screen.getByText("Corto o final?")).toBeTruthy();
    clicar("Pedir ajuste");
    expect(preenchidas).toEqual(["No corte, muda isto: "]);
    clicar("Aprovar corte");
    expect(enviadas).toEqual([APROVAR_CORTE]);
  });

  it("montagem direta: ir ao final é o botão principal", () => {
    desenhar(montagem({ direto: true }));
    expect(screen.queryByRole("button", { name: "Aprovar corte" })).toBeNull();
    clicar("Aprovar e ir direto ao final");
    expect(enviadas).toEqual([APROVAR_CORTE_DIRETO]);
    expect(APROVAR_CORTE_DIRETO).not.toMatch(/proposta da etapa 2/);
  });

  it("proposta: vai o preset escolhido, o que ficou marcado e o que não fazer", () => {
    desenhar(proposta());
    fireEvent.click(screen.getByText("Tecnologia"));
    fireEvent.click(screen.getByText("Zoom na frase forte"));
    clicar("Gerar amostra de 8 s");
    expect(enviadas[0]).toMatch(/preset Tecnologia \(tecnologia\)/);
    expect(enviadas[0]).toMatch(/Fazer: Palavra gigante no gancho\./);
    expect(enviadas[0]).toMatch(/Não fazer: Zoom na frase forte\./);
    expect(enviadas[0]).toMatch(/gerar a amostra de 8 s\.$/);
  });

  it("proposta direto ao final leva a ordem de seguir sem amostra", () => {
    desenhar(proposta());
    clicar("Ir direto ao final");
    expect(enviadas[0]).toContain(SEGUIR_DIRETO);
    expect(enviadas[0]).not.toMatch(/amostra de 8 s/);
  });

  it("proposta mostra a miniatura nova de cada preset e não a de uma proposta antiga", async () => {
    saidas = { "miniatura-limpo": { url: `${BASE}/saidas/m.jpg`, quando: "2026-12-05T18:00:05Z" }, "miniatura-tecnologia": { url: `${BASE}/saidas/v.jpg`, quando: "2026-12-04T10:00:00Z" } };
    desenhar(proposta({ estado_url: `${BASE}/estado.json`, miniaturas_desde: "2026-12-05T18:00:00Z" }));
    expect(await screen.findByAltText("O vídeo com o preset Limpo")).toBeTruthy();
    expect(screen.queryByAltText("O vídeo com o preset Tecnologia")).toBeNull();
  });

  it("ganchos: escolher manda a letra e trava o outro", () => {
    desenhar(ler({ tipo: "ganchos", ate: 6, opcoes: [op("A"), op("B")] }));
    clicar("Seguir com B");
    expect(enviadas[0]).toContain("gancho B");
    expect((screen.getByRole("button", { name: "Seguir com A" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("amostra aprova o visual; final baixa o arquivo com nome", () => {
    const { unmount } = desenhar(ler({ tipo: "amostra", etapa: 2, aprovadas: [1], url: `${BASE}/saidas/a.mp4`, janela: { de: 0, ate: 8 } }));
    expect(video().getAttribute("src")).toBe(`${BASE}/saidas/a.mp4`);
    clicar("Aprovar visual");
    expect(enviadas[0]).toMatch(/Aprovo o visual \(etapa 2\)/);
    unmount();
    desenhar(ler({ tipo: "final", url: `${BASE}/saidas/f.mp4` }));
    expect(screen.getByRole("link", { name: /Baixar/ }).getAttribute("href")).toBe(`${BASE}/saidas/f.mp4?baixar=Treinamento.mp4`);
  });
});

describe("o clique", () => {
  it("dois cliques, ou dois botões do mesmo cartão, mandam uma mensagem", () => {
    desenhar();
    const b = screen.getByRole("button", { name: "Aprovar corte" });
    const outro = screen.getByRole("button", { name: "Aprovar e ir direto ao final" });
    act(() => { b.click(); b.click(); outro.click(); });
    expect(enviadas).toEqual([APROVAR_CORTE]);
    expect(screen.getByText("Enviado")).toBeTruthy();
  });

  it("com a Cora ainda trabalhando, avisa e deixa tentar de novo", () => {
    pode = false; cleanup();
    renderHook(() => useRespostaPorOpcao((t) => enviadas.push(t), pode));
    desenhar();
    clicar("Aprovar corte");
    expect(enviadas).toEqual([]);
    expect(avisar).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button", { name: "Aprovar corte" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("link vencido, sem acesso e estúdio fora", () => {
  const amostra = () => ler({ tipo: "amostra", url: `${VENCIDO}/saidas/a.mp4` });

  it("cartão antigo pede outro link sozinho, uma vez por projeto", async () => {
    api.mockResolvedValue({ url: NOVO, expira_em: "2099-01-01T00:00:00Z" });
    desenhar(amostra()); desenhar(ler({ tipo: "final", url: `${VENCIDO}/saidas/f.mp4` }));
    await waitFor(() => expect([...document.querySelectorAll("video")].map((v) => v.getAttribute("src"))).toEqual([`${NOVO}/saidas/a.mp4`, `${NOVO}/saidas/f.mp4`]));
    expect(api.mock.calls).toEqual([["/estudio/projetos/video-abc123/link"]]);
  });

  it.each([[403, /Você não tem acesso a este vídeo/], [404, /não está mais no estúdio/], [503, /não está respondendo/]])("%i vira aviso no lugar do vídeo", async (status, texto) => {
    api.mockRejectedValue(new ErroApi(status, "x"));
    desenhar(amostra());
    expect(await screen.findByText(texto)).toBeTruthy();
    expect(video()).toBeNull();
  });

  it("estúdio fora: tentar de novo traz o vídeo", async () => {
    api.mockRejectedValueOnce(new ErroApi(503, "x")).mockResolvedValue({ url: NOVO });
    desenhar(amostra());
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(video()?.getAttribute("src")).toBe(`${NOVO}/saidas/a.mp4`));
  });

  it("vídeo que não carrega renova uma vez e depois avisa, sem laço", async () => {
    api.mockResolvedValue({ url: NOVO });
    desenhar(ler({ tipo: "amostra", url: `${BASE}/saidas/a.mp4` }));
    fireEvent.error(video());
    await waitFor(() => expect(video().getAttribute("src")).toBe(`${NOVO}/saidas/a.mp4`));
    fireEvent.error(video());
    expect(await screen.findByText(/não está respondendo/)).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("montagem com o estúdio fora diz isso e os botões seguem valendo", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
      desenhar();
      await act(async () => { await vi.advanceTimersByTimeAsync(16_000); });
      expect(screen.getByRole("status").textContent).toMatch(/não está respondendo/);
      clicar("Aprovar corte");
      expect(enviadas).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
});

describe("prévia do corte", () => {
  const comPrevia = (arquivo = "saidas/previa-a.mp4") => { saidas = { previa: { arquivo, url: `https://video.exemplo/a/${9999999990 + (++assinatura % 9)}.l.x/video-abc123/${arquivo}` } }; };
  const achar = () => waitFor(() => { expect(video()).toBeTruthy(); return video(); });
  const noTempo = (v: HTMLVideoElement, t: number) => Object.defineProperty(v, "currentTime", { value: t, writable: true, configurable: true });

  it("diz o que a máquina está fazendo, com a porcentagem", async () => {
    expect(esperaDaPrevia(parado)).toMatchObject({ gerando: false, pct: null });
    andamento = { ...parado, fase: "trabalhando", trabalho: { tipo: "previa", rotulo: "Gerando a prévia", etapa: null, pct: 62 } };
    desenhar();
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Gerando a prévia do corte\s*62%/));
  });

  it("um player só: trocar de cena salta, para uma vez no fim e larga", async () => {
    comPrevia(); desenhar();
    const v = await achar();
    Object.defineProperty(v, "readyState", { value: 4, configurable: true });
    fireEvent.click(screen.getByText("Chamada"));
    fireEvent.click(screen.getByText("Gancho"));
    expect(video()).toBe(v);
    expect(v.currentTime).toBe(0);
    fireEvent.seeking(v);
    noTempo(v, 6.1); fireEvent.timeUpdate(v);
    noTempo(v, 9); fireEvent.timeUpdate(v);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
  });

  it("prévia nova troca o vídeo; a mesma com link novo não recarrega", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      comPrevia(); desenhar();
      const src = (await achar()).getAttribute("src");
      comPrevia(); andamento = { ...parado, previa_pronta: "2026-12-21T13:10:54.000Z" };
      await act(async () => { await vi.advanceTimersByTimeAsync(21_000); });
      expect(video().getAttribute("src")).toBe(src);
      comPrevia("saidas/previa-b.mp4"); andamento = { ...parado, previa_pronta: "2026-12-21T13:20:00.000Z" };
      await act(async () => { await vi.advanceTimersByTimeAsync(21_000); });
      expect(video().getAttribute("src")).toMatch(/previa-b\.mp4$/);
    } finally { vi.useRealTimers(); }
  });
});

it("o cartão leva ao editor pelo endereço que não carrega a chave de escrita", () => {
  desenhar();
  expect(screen.getByRole("link", { name: "Editar" }).getAttribute("href")).toMatch(/^\/estudio\/editar\/[a-z0-9-]+$/);
});
