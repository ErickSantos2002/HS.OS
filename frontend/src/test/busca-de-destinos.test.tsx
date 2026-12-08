/**
 * Busca do "Encaminhar" (item 1.7). O que custaria: procurar "edu luna" ou
 * "comercial" e não achar ninguém — a pessoa desiste e copia a mensagem à mão.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { buscar, notaDaBusca } from "@/lib/busca-de-destinos";

describe("notaDaBusca", () => {
  it("palavras em qualquer ordem, sem acento, começo de palavra", () => {
    expect(notaDaBusca("Eduardo Silva de Luna Filho", "luna edu")).toBe(1);
    expect(notaDaBusca("Márcio", "marc")).toBe(0);
    expect(notaDaBusca("Ana Malu", "alu")).toBe(2);
    expect(notaDaBusca("Sandra", "comercial", "COMERCIAL-VENDAS")).toBe(3);
    expect(notaDaBusca("Sandra", "xyz", "COMERCIAL-VENDAS")).toBeNull();
  });
  it("quem começa com o digitado vem primeiro", () => {
    const l = [{ n: "Ana Malu" }, { n: "Malu" }, { n: "Rosemalu" }];
    expect(buscar(l, "malu", (x) => x.n).map((x) => x.n)).toEqual(["Malu", "Ana Malu", "Rosemalu"]);
  });
});

const origem = vi.hoisted(() => ({ previa: "oi" }));
vi.mock("@/lib/encaminhar", () => ({
  // O mesmo objeto sempre: a tela recarrega a lista quando a origem muda.
  useOrigemEncaminhar: () => origem,
  carregarDestinos: async () => ({
    guardi: null, pessoal: null,
    grupos: [{ id: "g1", nome: "Comercial geral" }],
    pessoas: [
      { id: "p1", nome: "Eduardo Silva de Luna Filho", avatar_url: null, departamento: "COMERCIAL-VENDAS" },
      { id: "p2", nome: "Erick Santos", avatar_url: null, departamento: "TI" },
    ],
  }),
  encaminhar: vi.fn(), fecharEncaminhar: vi.fn(), guardarParaOGuardi: vi.fn(), LIMITE_DESTINOS: 5,
}));

import EncaminharDialog from "@/components/chat/EncaminharDialog";

describe("EncaminharDialog", () => {
  it("acha por duas palavras, mostra o setor e mantém o marcado à vista", async () => {
    render(<MemoryRouter><EncaminharDialog /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText("Erick Santos")).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText(/Buscar/), { target: { value: "luna edu" } });
    expect(screen.getByText("Eduardo Silva de Luna Filho")).toBeInTheDocument();
    expect(screen.queryByText("Erick Santos")).toBeNull();
    expect(screen.getByText("COMERCIAL-VENDAS")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByLabelText("Limpar busca"));
    expect(screen.getByText("Erick Santos")).toBeInTheDocument();
    expect(screen.getAllByText("Eduardo Silva de Luna Filho").length).toBe(2); // linha + selo do marcado
  });
});
