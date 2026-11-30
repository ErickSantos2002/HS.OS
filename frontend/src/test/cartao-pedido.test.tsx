/**
 * O cartão do pedido com volta (spec 2026-11-30). O que custa caro aqui é a
 * resposta ir para quem não pediu, ou sair diferente do que o administrador
 * escreveu: o botão tem que dizer o nome de quem recebe, o texto tem que ir
 * igual, e sem quem pediu não pode haver "Responder".
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const verPedido = vi.fn();
const responderPedido = vi.fn();
const resolverPedido = vi.fn();
const pegarPedido = vi.fn();
vi.mock("@/lib/pedidos", async (orig) => ({
  ...(await orig<typeof import("@/lib/pedidos")>()),
  verPedido: (id: string) => verPedido(id),
  responderPedido: (id: string, t: string) => responderPedido(id, t),
  resolverPedido: (id: string, m: string) => resolverPedido(id, m),
  pegarPedido: (id: string) => pegarPedido(id),
}));

import CartaoPedido from "@/components/chat/CartaoPedido";

const aberto = (solicitante: { id: string; nome: string } | null) => ({
  id: "p-1", agentId: "gustavo-bot", assunto: "Etiqueta", detalhe: "…", gravidade: "atencao",
  status: "aberto", criadoEm: "2026-11-30T14:00:00Z", solicitante,
  emAndamentoPor: null, emAndamentoEm: null,
  fechadoPor: null, fechadoEm: null, resposta: null, motivo: null, retomada: null,
});

describe("CartaoPedido", () => {
  beforeEach(() => {
    verPedido.mockReset(); responderPedido.mockReset(); resolverPedido.mockReset(); pegarPedido.mockReset();
  });

  it("o botão diz a quem a resposta vai e o texto sai exatamente como escrito", async () => {
    verPedido.mockResolvedValue(aberto({ id: "u-g", nome: "Gustavo Lima" }));
    responderPedido.mockResolvedValue({ ...aberto({ id: "u-g", nome: "Gustavo Lima" }), status: "respondido",
      fechadoPor: "Erick Santos", fechadoEm: "2026-11-30T15:00:00Z", resposta: "Até sexta, 27/11." });
    render(<CartaoPedido id="p-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Responder a Gustavo/ }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Até sexta, 27/11." } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar a Gustavo/ }));
    await waitFor(() => expect(responderPedido).toHaveBeenCalledWith("p-1", "Até sexta, 27/11."));
    expect(await screen.findByText("Respondido")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Responder/ })).toBeNull();
  });

  it("sem quem pediu não há Responder, só Resolvido", async () => {
    verPedido.mockResolvedValue(aberto(null));
    render(<CartaoPedido id="p-1" />);
    expect(await screen.findByRole("button", { name: /Resolvido/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Responder/ })).toBeNull();
    expect(screen.getByText(/Não identifiquei quem fez este pedido/)).toBeTruthy();
  });

  it("Enviar fica desligado com o campo vazio", async () => {
    verPedido.mockResolvedValue(aberto({ id: "u-n", nome: "Nicholson" }));
    render(<CartaoPedido id="p-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Responder a Nicholson/ }));
    expect((screen.getByRole("button", { name: /Enviar a Nicholson/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Resolvido sem responder pede o motivo e o envia", async () => {
    verPedido.mockResolvedValue(aberto({ id: "u-g", nome: "Gustavo" }));
    resolverPedido.mockResolvedValue({ ...aberto({ id: "u-g", nome: "Gustavo" }), status: "resolvido",
      fechadoPor: "Erick", fechadoEm: "2026-11-30T15:00:00Z", motivo: "Já está no cronograma." });
    render(<CartaoPedido id="p-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Resolvido/ }));
    const marcar = screen.getByRole("button", { name: /Marcar resolvido/ }) as HTMLButtonElement;
    expect(marcar.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Já está no cronograma." } });
    fireEvent.click(marcar);
    await waitFor(() => expect(resolverPedido).toHaveBeenCalledWith("p-1", "Já está no cronograma."));
    expect(await screen.findByText(/Motivo: Já está no cronograma./)).toBeTruthy();
  });

  it("Em andamento marca quem pegou e mantém o Responder", async () => {
    verPedido.mockResolvedValue(aberto({ id: "u-g", nome: "Gustavo" }));
    pegarPedido.mockResolvedValue({ ...aberto({ id: "u-g", nome: "Gustavo" }), status: "em_andamento",
      emAndamentoPor: "Erick Santos", emAndamentoEm: "2026-11-30T15:00:00Z" });
    render(<CartaoPedido id="p-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Em andamento/ }));
    expect(await screen.findByText(/Erick Santos pegou/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Responder a Gustavo/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Em andamento/ })).toBeNull();
  });
});
