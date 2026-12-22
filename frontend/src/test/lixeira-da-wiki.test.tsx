/* A lixeira da base (#2888): sem ela, um clique em "Deletar" não tinha volta. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api }));
vi.mock("@/contexts/auth-context", () => ({ useAuthContext: () => ({ user: { id: "eu" } }) }));

import { LixeiraDaWiki } from "@/components/wiki/LixeiraDaWiki";

afterEach(() => { cleanup(); api.mockReset(); });
const montar = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LixeiraDaWiki /></QueryClientProvider>,
);

describe("LixeiraDaWiki", () => {
  it("só busca ao abrir, lista e restaura", async () => {
    api.mockImplementation(async (rota: string) => rota === "/wiki/lixeira"
      ? [{ id: "d1", title: "Regras de férias", espaco: "RH", apagado_por: "Ana", apagado_em: "2026-12-20T12:00:00Z", some_em: "2027-01-19T12:00:00Z" }]
      : { id: "d1", space_id: "s1" });
    montar();
    expect(api).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Lixeira"));
    await screen.findByText("Regras de férias");
    expect(screen.getByText(/excluído em 20\/12 por Ana · some em 19\/01/)).toBeTruthy();
    fireEvent.click(screen.getByText("Restaurar"));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/wiki/lixeira/d1/restaurar", { method: "POST" }));
  });

  it("erro não se passa por lixeira vazia", async () => {
    api.mockRejectedValue(new Error("fora"));
    montar();
    fireEvent.click(screen.getByText("Lixeira"));
    await screen.findByText("Não foi possível abrir a lixeira.");
    expect(screen.queryByText("A lixeira está vazia.")).toBeNull();
  });
});
