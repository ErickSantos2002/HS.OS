/**
 * Feedback obrigatório (08/12/2026). O que não pode escapar: comentário de
 * espaços passar, enviar sem nota, e a janela do bloqueio ter como fechar.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const api = vi.fn();
vi.mock("@/lib/api", () => ({ api: (...a: unknown[]) => api(...a) }));

import { FormularioFeedback, JanelaFeedback } from "@/components/feedback/FormularioFeedback";

const com = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe("FormularioFeedback", () => {
  beforeEach(() => { api.mockReset(); }); // devolver o mock o faria virar teardown

  it("só libera com nota e 20 caracteres de verdade", () => {
    com(<FormularioFeedback pesquisa="hsos" />);
    const botao = screen.getByRole("button", { name: "Enviar avaliação" });
    const campo = screen.getByLabelText("Comentário");
    fireEvent.change(campo, { target: { value: "a".repeat(25) } });
    expect(botao).toBeDisabled(); // sem nota
    fireEvent.click(screen.getByRole("radio", { name: "7" }));
    fireEvent.change(campo, { target: { value: "a".repeat(19) } });
    expect(botao).toBeDisabled();
    fireEvent.change(campo, { target: { value: " ".repeat(30) } });
    expect(botao).toBeDisabled();
    fireEvent.change(campo, { target: { value: "a".repeat(20) } });
    expect(botao).toBeEnabled();
  });

  it("envia nota e comentário aparado", async () => {
    api.mockResolvedValue({ hsos: "ok", guardi: "ok", prazo: null });
    const aoEnviar = vi.fn();
    com(<FormularioFeedback pesquisa="guardi" aoEnviar={aoEnviar} />);
    fireEvent.click(screen.getByRole("radio", { name: "0" }));
    fireEvent.change(screen.getByLabelText("Comentário"), { target: { value: "  Não uso porque não entendi.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar avaliação" }));
    await waitFor(() => expect(aoEnviar).toHaveBeenCalled());
    expect(api).toHaveBeenCalledWith("/feedback", {
      method: "POST",
      body: { pesquisa: "guardi", nota: 0, comentario: "Não uso porque não entendi." },
    });
  });

  it("a janela do bloqueio não tem fechar", () => {
    com(<JanelaFeedback pesquisa="hsos" />);
    expect(screen.queryByRole("button", { name: "Fechar" })).toBeNull();
  });

  it("erro no envio (409: já respondeu em outro aparelho) rele o estado", async () => {
    api.mockRejectedValue(new Error("Você já respondeu esta pesquisa."));
    const qc = new QueryClient();
    const rele = vi.spyOn(qc, "invalidateQueries");
    render(<QueryClientProvider client={qc}><FormularioFeedback pesquisa="hsos" /></QueryClientProvider>);
    fireEvent.click(screen.getByRole("radio", { name: "5" }));
    fireEvent.change(screen.getByLabelText("Comentário"), { target: { value: "b".repeat(20) } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar avaliação" }));
    await waitFor(() => expect(screen.getByText("Você já respondeu esta pesquisa.")).toBeTruthy());
    expect(rele).toHaveBeenCalledWith({ queryKey: ["feedback-estado"] });
  });
});
