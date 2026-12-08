/**
 * Cartão decidido vira linha (item 2.8). O que custaria: encolher o cartão que
 * a pessoa ACABOU de confirmar — o resultado (o link do cartão criado) sumiria
 * no exato momento em que ela quer vê-lo.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const acao = (status: string) => ({ id: "a1", status, sistema: "taskhs", acao: "criar_cartao", resumo: "", payload: { titulo: "Ligar para a Acme" }, resultado: "Cartão 2900 criado" });
const ver = vi.fn();
const confirmar = vi.fn();
vi.mock("@/lib/acoes", async (orig) => ({
  ...(await orig<typeof import("@/lib/acoes")>()),
  verAcao: (...a: unknown[]) => ver(...a),
  confirmarAcao: (...a: unknown[]) => confirmar(...a),
}));

import CartaoAcao from "@/components/chat/CartaoAcao";

describe("CartaoAcao compacto", () => {
  it("chegou feito: uma linha, que abre ao tocar", async () => {
    ver.mockResolvedValueOnce(acao("feita"));
    render(<CartaoAcao id="a1" />);
    const linha = await screen.findByTitle("Ver o cartão inteiro");
    fireEvent.click(linha);
    await waitFor(() => expect(screen.queryByTitle("Ver o cartão inteiro")).toBeNull());
  });

  it("confirmado agora: continua aberto", async () => {
    ver.mockResolvedValueOnce(acao("pendente"));
    confirmar.mockResolvedValueOnce({ status: "feita", resultado: "Cartão 2900 criado" });
    render(<CartaoAcao id="a1" />);
    fireEvent.click(await screen.findByText("Confirmar"));
    await screen.findByText("Cartão 2900 criado");
    expect(screen.queryByTitle("Ver o cartão inteiro")).toBeNull();
  });
});
