/**
 * A tela do HS.Estúdio (#2801). O que custaria: a pessoa perder os originais sem
 * aviso; ver a pasta fechada como se fosse de todos; o Estúdio fora parecer
 * "nenhum vídeo ainda"; e gravar a lista de acesso vazia.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ErroApi } from "@/lib/api";
import EstudioPage from "@/pages/EstudioPage";

const m = vi.hoisted(() => ({ api: vi.fn(), erro: vi.fn(), celular: false }));
vi.mock("@/lib/api", async (o) => ({ ...(await o<typeof import("@/lib/api")>()), api: m.api }));
vi.mock("@/lib/realtime", () => ({ assinarTabela: () => () => {} }));
vi.mock("@/lib/chat-sender", () => ({ sendMessageInBackground: vi.fn() }));
vi.mock("@/lib/chat-persistence", () => ({ appendToConversations: vi.fn() }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => m.celular }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: m.erro } }));

const dias = (n: number) => new Date(Date.now() - n * 86400_000).toISOString();
const video = (projeto: string, nome: string, x = {}) => ({
  projeto, nome, duracao: 42, cenas: 6, atualizado: dias(0), autores: ["cora"], ultimo: null, tem_videos: true, final: false, etapa: "montagem",
  capa: null, dono_id: "ana", dono: "Ana Souza", pasta_id: null, arquivado: false, ...x,
});
let respostas: Record<string, unknown>;
const pedidos = () => m.api.mock.calls.filter(([, o]) => o?.method).map(([c, o]) => [o.method, c, o.body]);
const abrir = (endereco = "/estudio") => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[endereco]}>
    <Routes><Route path="/estudio/*" element={<EstudioPage />} /><Route path="/chat" element={<p>conversa</p>} /></Routes>
  </MemoryRouter></QueryClientProvider>);
const menu = async (nome: string) => { fireEvent.keyDown(await screen.findByRole("button", { name: nome }), { key: "Enter" }); return screen.findByRole("menu"); };

beforeEach(() => {
  localStorage.clear(); m.celular = false; m.erro.mockReset();
  respostas = {
    "/estudio/acesso": { pode: true, admin: false, instalado: true },
    "/estudio/projetos": { guardar_dias: 14, projetos: [video("cap-1", "Capacete", { pasta_id: "p1", etapa: "final", final: true }), video("feira-1", "Bastidores da feira", { atualizado: dias(11.5) }), video("bia-1", "Extintor", { dono_id: "bia", dono: "Bia Lima" })] },
    "/estudio/pastas": { pastas: [{ id: "p1", nome: "Treinamentos", cor: "#1f89ca", ordem: 0, visibilidade: "equipe", criado_por: "ana", pai_id: null }, { id: "p2", nome: "Meus rascunhos", cor: null, ordem: 1, visibilidade: "so_eu", criado_por: "ana", pai_id: null }] },
    "/estudio/pessoas": { pessoas: [{ id: "ana", nome: "Ana Souza" }, { id: "bia", nome: "Bia Lima" }], eu: "ana" },
    "/estudio/pessoas?todas=true": { pessoas: [{ id: "ana", nome: "Ana Souza", usa: true, admin: true }, { id: "bia", nome: "Bia Lima", usa: true, admin: false }, { id: "caio", nome: "Caio", usa: false, admin: false }] },
  };
  m.api.mockReset().mockImplementation(async (c: string, o?: { method?: string }) => {
    const r = respostas[o?.method ? `${o.method} ${c}` : c];
    if (r instanceof Error) throw r;
    return r ?? {};
  });
});
afterEach(cleanup);

it("mostra os vídeos com dono e etapa, e avisa dos originais que vão sair", async () => {
  abrir();
  expect(await screen.findByText("Final pronto")).toBeTruthy();
  expect(screen.getByText(/^Bia ·/)).toBeTruthy();
  expect(screen.getAllByText(/^Você ·/)).toHaveLength(2);
  expect(screen.getByText("Originais saem em 3 dias")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver" }));
  const detalhe = await screen.findByRole("complementary", { name: "Detalhe do vídeo" });
  expect(within(detalhe).getByRole("heading", { name: "Bastidores da feira" })).toBeTruthy();
});

it("pasta fechada tem cadeado e diz quem vê; abrir a pasta filtra", async () => {
  abrir();
  const fechada = await screen.findByTitle("Só você");
  expect(fechada.textContent).toContain("Meus rascunhos");
  expect(within(fechada).getByRole("img", { name: "só quem criou vê" })).toBeTruthy();
  fireEvent.click(await screen.findByTitle("Todos do Estúdio"));
  expect(screen.getByText("Capacete")).toBeTruthy();
  expect(screen.queryByText("Extintor")).toBeNull();
});

it("mover muda na hora; recusado, volta e diz o motivo", async () => {
  abrir("/estudio?video=bia-1");
  const pasta = (await screen.findByLabelText("Pasta do vídeo")) as HTMLSelectElement;
  respostas["PATCH /estudio/projetos/bia-1"] = new ErroApi(404, "Esta pasta não existe.");
  await waitFor(() => expect(pasta.options).toHaveLength(3));
  fireEvent.change(pasta, { target: { value: "p1" } });
  expect(pedidos()).toEqual([["PATCH", "/estudio/projetos/bia-1", { pasta_id: "p1" }]]);
  await waitFor(() => expect(m.erro).toHaveBeenCalledWith("Esta pasta não existe."));
  await waitFor(() => expect(pasta.value).toBe(""));
});

it("baixar o final usa a rota que também acha a cópia, e sem arquivo diz o motivo", async () => {
  const clicou = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { baixou.push(this.href); });
  const baixou: string[] = [];
  respostas["/estudio/projetos/cap-1/final"] = { url: "https://r2.exemplo/x?nome=Capacete.mp4", de: "copia" };
  abrir("/estudio?video=cap-1");
  fireEvent.click(await screen.findByRole("button", { name: "Baixar final" }));
  await waitFor(() => expect(baixou).toEqual(["https://r2.exemplo/x?nome=Capacete.mp4"]));
  respostas["/estudio/projetos/cap-1/final"] = new ErroApi(404, "Este vídeo não tem um final guardado. Exporte de novo.");
  fireEvent.click(screen.getByRole("button", { name: "Baixar final" }));
  await waitFor(() => expect(m.erro).toHaveBeenCalledWith("Não consegui baixar agora", { description: "Este vídeo não tem um final guardado. Exporte de novo." }));
  expect(baixou).toHaveLength(1);
  clicou.mockRestore();
});

it.each([[false, 0], [true, 1]])("lixeira: administrador %s vê %i botão de apagar de vez", async (admin, quantos) => {
  respostas["/estudio/acesso"] = { pode: true, admin, instalado: true };
  respostas["/estudio/lixeira"] = { lixeira_dias: 15, itens: [{ item: "x-1--1766500000000", projeto: "x-1", nome: "Antigo", apagado_em: "2026-12-22T10:00:00Z", por: "ana", some_em: "2027-01-06T10:00:00Z" }] };
  abrir();
  fireEvent.click(await screen.findByRole("button", { name: /Lixeira/ }));
  expect(await screen.findByRole("button", { name: "Restaurar" })).toBeTruthy();
  expect(screen.queryAllByRole("button", { name: "Apagar de vez" })).toHaveLength(quantos);
});

it("apagar pasta diz para onde os vídeos vão de verdade", async () => {
  const p = (id: string, nome: string, visibilidade: string, pai_id: string | null) => ({ id, nome, cor: null, ordem: 0, visibilidade, criado_por: "ana", pai_id });
  respostas["/estudio/pastas"] = { pastas: [p("p1", "Treinamentos", "equipe", null), p("p2", "Altura", "equipe", "p1"), p("p3", "Reservada", "so_eu", "p1")] };
  abrir("/estudio?pasta=p1");
  for (const [nome, texto] of [["Altura", /sobem para a pasta "Treinamentos"/], ["Reservada", /vão para Sem pasta/]] as const) {
    fireEvent.click(within(await menu(`Ações da pasta ${nome}`)).getByRole("menuitem", { name: "Apagar pasta" }));
    const janela = await screen.findByRole("dialog");
    expect(within(janela).getByText(texto)).toBeTruthy();
    fireEvent.click(within(janela).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
});

it("apagar pede confirmação", async () => {
  abrir();
  const opcoes = await menu("Ações de Extintor");
  fireEvent.click(within(opcoes).getByRole("menuitem", { name: "Apagar" }));
  expect(pedidos()).toEqual([]);
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Apagar" }));
  await waitFor(() => expect(pedidos()).toEqual([["DELETE", "/estudio/projetos/bia-1", undefined]]));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("estúdio fora não é estúdio vazio: diz e deixa tentar de novo", async () => {
  const antes = respostas["/estudio/projetos"];
  respostas["/estudio/projetos"] = new ErroApi(503, "O estúdio de vídeo está fora do ar.");
  abrir();
  expect(await screen.findByText("O Estúdio está fora do ar")).toBeTruthy();
  expect(screen.queryByText("Nenhum vídeo ainda")).toBeNull();
  respostas["/estudio/projetos"] = antes;
  fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
  expect(await screen.findByText("Capacete")).toBeTruthy();
});

it("quem usa o Estúdio: só o administrador vê, e salvar não derruba ninguém", async () => {
  abrir();
  await screen.findByText("Capacete");
  expect(screen.queryByText("Quem usa o Estúdio")).toBeNull();
  cleanup();
  respostas["/estudio/acesso"] = { pode: true, admin: true, instalado: true };
  abrir();
  fireEvent.click(await screen.findByText("Quem usa o Estúdio"));
  fireEvent.click(await screen.findByLabelText("Caio"));
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  await waitFor(() => expect(pedidos()).toEqual([["PUT", "/estudio/acesso", { usuarios: ["bia", "caio"] }]]));
});

it("sem acesso, vai para a conversa; no celular, o detalhe diz que o editor é do computador", async () => {
  respostas["/estudio/acesso"] = { pode: false, admin: false, instalado: true };
  abrir();
  expect(await screen.findByText("conversa")).toBeTruthy();
  cleanup();
  m.celular = true; respostas["/estudio/acesso"] = { pode: true, admin: false, instalado: true };
  abrir("/estudio?video=cap-1");
  expect(await screen.findByText(/O editor abre só no computador/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
  expect(screen.queryByText(/O editor abre só no computador/)).toBeNull();
});
