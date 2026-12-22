/**
 * O custo saía em dólar em quase toda tela, e na única em reais o câmbio era
 * 5,80 escrito no código (#2820).
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.fn();
vi.mock("@/lib/api", () => ({ api: (...a: unknown[]) => api(...a) }));

import CotacaoDoDolar from "@/components/settings/CotacaoDoDolar";
import { COTACAO_PADRAO, emReais, lerCotacao } from "@/lib/custo";

const texto = (s: string) => s.replace(/\u00a0/g, " ");

describe("emReais", () => {
  it("converte pela cotação", () => {
    expect(texto(emReais(2, 5.5))).toBe("R$ 11,00");
  });
  it("valor pequeno não vira zero", () => {
    expect(texto(emReais(0.0004, 5))).toBe("< R$ 0,01");
    expect(texto(emReais(0, 5))).toBe("R$ 0,00");
  });
});

describe("lerCotacao", () => {
  it("aceita vírgula e recusa o que não é cotação", () => {
    expect(lerCotacao("5,42")).toBe(5.42);
    expect(lerCotacao(5.42)).toBe(5.42);
    for (const ruim of ["", "abc", "0", "-3", "542", null]) expect(lerCotacao(ruim)).toBeNull();
  });
});

describe("CotacaoDoDolar", () => {
  beforeEach(() => api.mockReset());
  const montar = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CotacaoDoDolar />
    </QueryClientProvider>);

  it("sem valor salvo mostra o padrão, e salvar grava número", async () => {
    api.mockResolvedValue({ value: null });
    montar();
    const campo = await screen.findByLabelText(/cotação do dólar/i);
    await waitFor(() => expect(campo).toHaveValue(String(COTACAO_PADRAO.toFixed(2)).replace(".", ",")));
    fireEvent.change(campo, { target: { value: "5,42" } });
    fireEvent.click(screen.getByRole("button", { name: /salvar/i }));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/configuracoes/cotacao_dolar",
      expect.objectContaining({ method: "PUT", body: { value: 5.42 } })));
  });

  it("não deixa salvar valor inválido", async () => {
    api.mockResolvedValue({ value: 5.5 });
    montar();
    const campo = await screen.findByLabelText(/cotação do dólar/i);
    fireEvent.change(campo, { target: { value: "542" } });
    expect(screen.getByRole("button", { name: /salvar/i })).toBeDisabled();
  });
});
