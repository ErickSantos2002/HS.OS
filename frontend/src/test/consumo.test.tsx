/**
 * Aba Consumo (PK-42, #2833). O que custaria: "+Infinity%" para quem começou a
 * usar agora, e o teto salvo como vazio por cima do que já existia.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api }));
import { variacao } from "@/components/analytics/Consumo";
import TetoDeConsumo, { lerValor } from "@/components/analytics/TetoDeConsumo";

describe("consumo", () => {
  beforeEach(() => api.mockReset());

  it("variação contra o período anterior", () => {
    expect([variacao(3, 2), variacao(1, 2), variacao(2, 0), variacao(2, 2), variacao(0, 0)]).toEqual(["+50%", "-50%", "novo", "", ""]);
  });

  it("lê o valor como a pessoa escreve", () => {
    expect([lerValor(""), lerValor("1.500,50"), lerValor("150"), lerValor("0"), lerValor("abc")]).toEqual([null, 1500.5, 150, undefined, undefined]);
  });

  it("mostra a parte do teto e grava os limites", async () => {
    api.mockResolvedValueOnce({ value: { teto_mensal: 200, aviso_pct: 70 } }).mockResolvedValueOnce(undefined);
    render(<TetoDeConsumo gastoDoMes={100} />);
    expect(await screen.findByText(/\(50%\)/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/acima de/), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar limites" }));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/configuracoes/orcamento_ia",
      { method: "PUT", body: { value: { teto_mensal: 200, aviso_pct: 70, caro_no_dia: 5 } } }));
  });

  it("sem conseguir ler, não deixa gravar vazio por cima", async () => {
    api.mockRejectedValueOnce(new Error("fora"));
    render(<TetoDeConsumo gastoDoMes={0} />);
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Salvar limites" })).toBeDisabled();
  });
});
