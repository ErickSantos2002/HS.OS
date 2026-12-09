/**
 * Tela do Manual (item 4.8). O que tranca: o setor da pessoa abre primeiro com
 * a marca "seu setor"; "Levar ao Guardi" guarda o pedido PURO para a conversa
 * do Guardi certo e navega para ela; sem Guardi (404) sobra só o "Copiar".
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const { api, navegar, guardar } = vi.hoisted(() => ({
  api: vi.fn(),
  navegar: vi.fn(),
  guardar: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api, ErroApi: class extends Error { status = 0; } }));
vi.mock("@/lib/encaminhar", () => ({ guardarParaOGuardi: guardar }));
vi.mock("react-router-dom", async (orig) => ({
  ...(await orig<typeof import("react-router-dom")>()),
  useNavigate: () => navegar,
}));

import ManualDoHSOS from "./ManualDoHSOS";

function montar(guardi: boolean) {
  api.mockImplementation(async (caminho: string) => {
    if (caminho === "/profiles/me") return { departamento: "EXPEDIÇÃO" };
    if (caminho === "/bots/meu") {
      if (guardi) return { agent_id: "ana-bot" };
      throw new Error("404");
    }
    throw new Error(caminho);
  });
  return render(<MemoryRouter><ManualDoHSOS /></MemoryRouter>);
}

describe("ManualDoHSOS", () => {
  it("abre o setor da pessoa primeiro e leva o pedido ao Guardi", async () => {
    montar(true);
    expect(await screen.findByText("seu setor")).toBeInTheDocument();
    const expedicao = screen.getByText("Expedição").closest("details")!;
    expect(expedicao.open).toBe(true);

    const botoes = await screen.findAllByRole("button", { name: /Levar ao Guardi/ });
    fireEvent.click(botoes[0]);
    expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ agentId: "ana-bot", puro: true }));
    expect(navegar).toHaveBeenCalledWith("/chat?agent=ana-bot");
  });

  it("sem Guardi mostra só Copiar", async () => {
    montar(false);
    await waitFor(() => expect(api).toHaveBeenCalledWith("/bots/meu"));
    expect(await screen.findAllByRole("button", { name: /Copiar/ })).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Levar ao Guardi/ })).toBeNull();
  });
});
