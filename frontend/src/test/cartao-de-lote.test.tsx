/**
 * Cartão de lote (PK-51, #2832): o pedido que gerava até 24 cartões vira um só.
 * O que se tranca: os CAMPOS de cada ação continuam à vista antes do "sim";
 * a desmarcada vai como cancelada; a que falhou aparece com o motivo.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import CartaoLote from "@/components/chat/CartaoLote";
import { agruparAcoes, avisarAcoesCanceladas } from "@/lib/acoes";
import type { MediaAttachment } from "@/lib/mock-data";

const s = vi.hoisted(() => ({ itens: [] as Record<string, unknown>[], api: vi.fn() }));
vi.mock("@/lib/api", async (real) => ({ ...(await real<typeof import("@/lib/api")>()), api: s.api }));

const acao = (id: string, k = {}) => ({ id, status: "pendente", sistema: "taskhs", acao: "comentar", resumo: "",
  payload: { list_id: 3, card_id: 9, texto: `texto de ${id}` }, ...k });
const carta = (id: string, k = {}) => ({ type: "acao_aprovacao", id, name: id, mimeType: "", base64: "", ...k }) as MediaAttachment;

beforeEach(() => {
  s.itens = [acao("a"), acao("b"), acao("c")];
  s.api.mockReset();
  s.api.mockImplementation(async () => ({ itens: s.itens }));
});

it("junta só os cartões avulsos da mesma mensagem", () => {
  expect(agruparAcoes([carta("a"), carta("b")])).toEqual([{ ...carta("a"), lote: ["a", "b"] }]);
  const um = [carta("a")];
  expect(agruparAcoes(um)).toBe(um);
  const comPar = [carta("a"), carta("p", { par: { id: "q" } })];
  expect(agruparAcoes(comPar)).toBe(comPar);
});

it("mostra os campos de todas e confirma de uma vez, cancelando a desmarcada", async () => {
  render(<CartaoLote ids={["a", "b", "c"]} />);
  const botao = await screen.findByRole("button", { name: "Confirmar 3" });
  for (const i of ["a", "b", "c"]) expect(screen.getByText(new RegExp(`texto de ${i}`))).toBeTruthy();
  fireEvent.click(screen.getAllByRole("checkbox")[1]);
  expect(botao.textContent).toContain("Confirmar 2");
  s.itens = [acao("a", { status: "feita", resultado: "Comentário publicado." }), acao("b", { status: "cancelada" }),
             acao("c", { status: "erro", erro: "o TaskHS não deixa" })];
  await act(async () => { fireEvent.click(botao); });
  const [rota, opcoes] = s.api.mock.calls.at(-1)!;
  expect(rota).toBe("/acoes/lote/decidir");
  expect(opcoes).toMatchObject({ method: "POST", body: { confirmar: ["a", "c"], cancelar: ["b"] } });
  expect(screen.getByText("Comentário publicado.")).toBeTruthy();
  expect(screen.getByText("o TaskHS não deixa")).toBeTruthy();
  expect(screen.getByText("1 feita · 1 não foi feita · 1 cancelada")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Confirmar/ })).toBeNull();
});

it("sem nenhuma marcada não deixa confirmar; cancelar tudo cancela todas", async () => {
  render(<CartaoLote ids={["a", "b", "c"]} />);
  await screen.findByRole("button", { name: "Confirmar 3" });
  screen.getAllByRole("checkbox").forEach((c) => fireEvent.click(c));
  expect((screen.getByRole("button", { name: "Confirmar 0" }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancelar tudo" })); });
  expect(s.api.mock.calls.at(-1)![1]).toMatchObject({ body: { confirmar: [], cancelar: ["a", "b", "c"] } });
});

it("queda no meio do envio relê a situação em vez de reabrir o que já foi feito", async () => {
  render(<CartaoLote ids={["a", "b", "c"]} />);
  const botao = await screen.findByRole("button", { name: "Confirmar 3" });
  s.itens = [acao("a", { status: "feita" }), acao("b"), acao("c")];
  s.api.mockRejectedValueOnce(new Error("rede"));
  await act(async () => { fireEvent.click(botao); });
  expect(await screen.findByRole("button", { name: "Confirmar 2" })).toBeTruthy();
});

it("recusa por escrito tira o Confirmar na hora", async () => {
  render(<CartaoLote ids={["a", "b", "c"]} />);
  await screen.findByRole("button", { name: "Confirmar 3" });
  s.itens = s.itens.map((i) => ({ ...i, status: "cancelada" }));
  await act(async () => { avisarAcoesCanceladas(["a", "b", "c"]); });
  expect(screen.queryByRole("button", { name: /Confirmar/ })).toBeNull();
});
