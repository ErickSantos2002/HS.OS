/** Proposta e histórico da ficha (#2886): nada é salvo sem a pessoa ver. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import FichaDoAgente from "@/components/agents/FichaDoAgente";
import { valorLegivel } from "@/lib/ficha-do-agente";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (original) => ({ ...(await original<object>()), api }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const PROPOSTA = { responsabilidades: ["Prazos"], quando_chamar: "Aparelho parado", quando_nao_chamar: null };

describe("proposta da ficha", () => {
  let voltas = 0;
  beforeEach(() => {
    voltas = 0;
    api.mockReset();
    api.mockImplementation(async (rota: string, o?: { method?: string }) => {
      if (rota.endsWith("/historico")) return [];
      if (rota.endsWith("/proposta")) return { pedido: "p1" };
      if (rota.endsWith("/proposta/p1")) return ++voltas === 1 ? { status: "executando" } : { status: "pronta", proposta: PROPOSTA };
      return o?.method === "PATCH" ? {} : { description: null, responsabilidades: [], quando_chamar: null, quando_nao_chamar: null };
    });
  });
  const patches = () => api.mock.calls.filter(([, o]) => o?.method === "PATCH");

  it("preenche o formulário, avisa que não salvou e só grava no Salvar", async () => {
    render(<FichaDoAgente agentId="flow" />);
    fireEvent.click(await screen.findByText("Pedir proposta ao agente"));
    expect(await screen.findByDisplayValue("Aparelho parado")).toBeInTheDocument();
    expect(screen.getByText(/nada foi salvo ainda/)).toBeInTheDocument();
    expect(patches()).toHaveLength(0);
    fireEvent.click(screen.getByText("Salvar"));
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(patches()[0][1].body).toMatchObject({ responsabilidades: ["Prazos"], da_proposta: true });
  });

  it("edição à mão não é marcada como proposta", async () => {
    render(<FichaDoAgente agentId="flow" />);
    fireEvent.click(await screen.findByText("Editar"));
    fireEvent.click(screen.getByText("Salvar"));
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(patches()[0][1].body.da_proposta).toBe(false);
  });
});

describe("valorLegivel", () => {
  it("fala como gente", () => {
    expect(valorLegivel("allowed_user_ids", ["a", "b"])).toBe("2 pessoas");
    expect(valorLegivel("access_type", "admins_only")).toBe("só administradores");
    expect(valorLegivel("quando_chamar", null)).toBe("vazio");
  });
});
