/**
 * Plano de envio da Nina (spec 2026-12-09). O que custa caro: sair algo que o
 * Nicholson desmarcou, o botão contar errado o que vai sair, ou um e-mail para
 * fora da empresa passar sem ele ver que é para fora.
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const verPlano = vi.fn();
const enviarPlano = vi.fn();
const cancelarPlano = vi.fn();
vi.mock("@/lib/planos", async (orig) => ({
  ...(await orig<typeof import("@/lib/planos")>()),
  verPlano: (id: string) => verPlano(id),
  enviarPlano: (id: string, itens: string[]) => enviarPlano(id, itens),
  cancelarPlano: (id: string) => cancelarPlano(id),
}));

import CartaoPlanoEnvio from "@/components/chat/CartaoPlanoEnvio";

const item = (id: string, tipo: string, dados: object, extra: object = {}) =>
  ({ id, ordem: Number(id.slice(1)), tipo, dados, marcado: true, status: "pendente", erro: null, ...extra });

const pendente = {
  id: "p1", agentId: "nina", titulo: "Rastreamento", status: "pendente", criadoEm: null, decididoEm: null,
  itens: [
    item("i0", "recado", { destinatarios: [{ id: "u1", nome: "Ellen" }], assunto: "A", texto: "Recado.", pede_resposta: true }),
    item("i1", "email", { de: "nich@hs.com", para: [{ nome: null, email: "x@cliente.com", fora_do_cadastro: true }],
      cc: [], assunto: "B", corpo: "Corpo." }),
    item("i2", "canal_criar", { nome: "rastreamento", membros: [{ id: "u1", nome: "Ellen" }], primeira_mensagem: null }),
  ],
};

describe("CartaoPlanoEnvio", () => {
  beforeEach(() => { [verPlano, enviarPlano, cancelarPlano].forEach((f) => f.mockReset()); });

  it("Enviar tudo conta só os marcados e manda só os ids marcados", async () => {
    verPlano.mockResolvedValue(pendente);
    enviarPlano.mockResolvedValue({ ...pendente, status: "enviado" });
    render(<CartaoPlanoEnvio id="p1" />);
    await screen.findByText(/Enviar tudo \(3\)/);
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    const botao = screen.getByRole("button", { name: /Enviar tudo \(2\)/ });
    fireEvent.click(botao);
    await waitFor(() => expect(enviarPlano).toHaveBeenCalledWith("p1", ["i0", "i2"]));
  });

  it("mostra o erro de cada item depois do envio", async () => {
    verPlano.mockResolvedValue({
      ...pendente, status: "enviado",
      itens: [{ ...pendente.itens[0], status: "enviado" },
              { ...pendente.itens[1], status: "erro", erro: "O rascunho mudou no Outlook." },
              { ...pendente.itens[2], status: "pulado", marcado: false }],
    });
    render(<CartaoPlanoEnvio id="p1" />);
    expect(await screen.findByText(/O rascunho mudou no Outlook/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Enviar tudo/ })).toBeNull();
  });

  it("e-mail fora do cadastro aparece marcado", async () => {
    verPlano.mockResolvedValue(pendente);
    render(<CartaoPlanoEnvio id="p1" />);
    expect(await screen.findByText(/fora do cadastro/i)).toBeInTheDocument();
  });

  it("sem nada marcado não deixa enviar", async () => {
    verPlano.mockResolvedValue(pendente);
    render(<CartaoPlanoEnvio id="p1" />);
    await screen.findByText(/Enviar tudo \(3\)/);
    screen.getAllByRole("checkbox").forEach((c) => fireEvent.click(c));
    expect(screen.getByRole("button", { name: /Enviar tudo \(0\)/ })).toBeDisabled();
  });
});
