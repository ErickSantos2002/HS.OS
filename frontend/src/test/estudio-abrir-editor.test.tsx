/**
 * Abrir o vídeo no editor (#2801). O que custaria: a chave de escrita ir parar na barra de endereço; o editor abrir em
 * branco com o vídeo ainda em análise; e a pessoa editar um vídeo cujos originais já saíram.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ErroApi } from "@/lib/api";
import EditorDeVideoPage from "@/pages/EditorDeVideoPage";

const m = vi.hoisted(() => ({ api: vi.fn(), celular: false, pode: true }));
vi.mock("@/lib/api", async (o) => ({ ...(await o<typeof import("@/lib/api")>()), api: m.api }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => m.celular }));
vi.mock("@/hooks/use-acesso-estudio", () => ({ useAcessoAoEstudio: () => ({ pode: m.pode, admin: false, instalado: true }) }));
vi.mock("@/lib/video/projeto", async (o) => ({ ...(await o<typeof import("@/lib/video/projeto")>()), lerProjeto: (x: unknown) => x }));
vi.mock("@/components/estudio/editor/EditorDeVideo", () => ({ EditorDeVideo: (p: { inicial: { nome: string }; base: string; autor: string }) => <p>editor: {p.inicial.nome} por {p.autor} em {p.base}</p> }));

const BASE = "https://video.exemplo/a/1.e.x/capacete-1";
let lista: Record<string, unknown>[], status: number;
const Onde = () => <i data-testid="onde">{useLocation().pathname + useLocation().search}</i>;
const abrir = () => render(<MemoryRouter initialEntries={["/estudio/editar/capacete-1"]}><Onde /><Routes>
  <Route path="/estudio/editar/:projeto" element={<EditorDeVideoPage />} /><Route path="*" element={<p>outra tela</p>} /></Routes></MemoryRouter>);

beforeEach(() => {
  m.celular = false; m.pode = true; status = 200;
  lista = [{ projeto: "capacete-1", tem_videos: true, etapa: "montagem", ultimo: null }];
  m.api.mockReset().mockImplementation((c: string) => Promise.resolve(c.endsWith("/editar") ? { base: BASE, autor: "ana" } : { projetos: lista }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ nome: "Capacete" }), { status })));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("abre com o autor que a API diz, e a chave não aparece no endereço", async () => {
  abrir();
  expect(await screen.findByText(`editor: Capacete por ana em ${BASE}`)).toBeTruthy();
  expect(screen.getByTestId("onde").textContent).toBe("/estudio/editar/capacete-1");
});

it("em análise, avisa e abre sozinho quando termina", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  status = 404;
  abrir();
  expect(await screen.findByText("O vídeo ainda está sendo analisado")).toBeTruthy();
  status = 200;
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(await screen.findByText(/editor: Capacete/)).toBeTruthy();
});

it("sem os originais, pede para enviar de novo em vez de abrir vazio", async () => {
  lista[0].tem_videos = false;
  abrir();
  expect(await screen.findByText("Os originais já saíram do Estúdio")).toBeTruthy();
});

it.each([[404, "Não achei este vídeo"], [503, "O Estúdio não respondeu"]])("a API responde %i", async (s, titulo) => {
  m.api.mockImplementation((c: string) => (c.endsWith("/editar") ? Promise.reject(new ErroApi(s, "x")) : Promise.resolve({ projetos: lista })));
  abrir();
  expect(await screen.findByText(titulo)).toBeTruthy();
});

it("vídeo ainda sendo enviado: avisa e tenta de novo sozinho", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const normal = m.api.getMockImplementation()!;
  m.api.mockImplementation((c: string) => (c.endsWith("/editar") ? Promise.reject(new ErroApi(409, "x")) : normal(c)));
  abrir();
  expect(await screen.findByText("O vídeo ainda está sendo enviado")).toBeTruthy();
  m.api.mockImplementation(normal);
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(await screen.findByText(/editor: Capacete/)).toBeTruthy();
});

it("no celular oferece o vídeo e não pede a chave", async () => {
  m.celular = true;
  abrir();
  act(() => screen.getByRole("button", { name: "Ver o vídeo" }).click());
  expect(screen.getByTestId("onde").textContent).toBe("/estudio?video=capacete-1");
  expect(m.api).not.toHaveBeenCalled();
});
