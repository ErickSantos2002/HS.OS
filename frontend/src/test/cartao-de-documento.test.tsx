/**
 * Link da base de conhecimento vira cartão (item 2.7). O que custaria: o
 * cartão engolir o link quando a pessoa não tem acesso (404) — sumiria a única
 * pista do documento; ou casar qualquer link com "doc=" no meio.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const api = vi.fn();
vi.mock("@/lib/api", () => ({ api: (...a: unknown[]) => api(...a) }));

import { CartaoDeDocumento, idDoDocumento, trechoDoDocumento } from "@/components/chat/CartaoDeDocumento";

const ID = "3f1c2b8e-1111-4222-8333-444455556666";
const montar = () => render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter><CartaoDeDocumento id={ID} fallback={<a href="#">link-cru</a>} /></MemoryRouter>
  </QueryClientProvider>,
);

describe("CartaoDeDocumento", () => {
  it("reconhece só o link da base", () => {
    expect(idDoDocumento(`https://hsos.exemplo/base-de-conhecimento?doc=${ID}`)).toBe(ID);
    expect(idDoDocumento(`https://outro.com/x?doc=${ID}`)).toBeNull();
    expect(trechoDoDocumento("<p>Olá&nbsp;<b>mundo</b></p>")).toBe("Olá mundo");
  });
  it("mostra título e trecho", async () => {
    api.mockResolvedValueOnce({ id: ID, title: "Política de caixa", content: "<p>Piso de R$ 50 mil</p>", space_id: "s", updated_at: "2026-12-08T10:00:00Z" });
    montar();
    await waitFor(() => expect(screen.getByText("Política de caixa")).toBeTruthy());
    expect(screen.getByText("Piso de R$ 50 mil")).toBeTruthy();
  });
  it("sem acesso fica o link comum", async () => {
    api.mockRejectedValueOnce(new Error("404"));
    montar();
    await waitFor(() => expect(screen.getByText("link-cru")).toBeTruthy());
  });
});
