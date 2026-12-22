/* "Sobre você" do Guardi (#2826). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api, ErroApi: class extends Error {} }));
import SobreVoce from "@/components/settings/SobreVoce";

const VAZIO = { chamar_de: "", carteira: "", estilo: "", resumo_hora: null, silencio_de: null, silencio_ate: null };
afterEach(() => { cleanup(); api.mockReset(); });

describe("SobreVoce", () => {
  it("salva o que mudou, com o silêncio inteiro", async () => {
    api.mockImplementation(async (_: string, o?: { body: unknown }) => o?.body ?? VAZIO);
    render(<SobreVoce />);
    const nome = await screen.findByLabelText("Como ele deve chamar você");
    expect((screen.getByText("Salvar") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(nome, { target: { value: "Aninha" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("Salvar"));
    await waitFor(() => expect(api).toHaveBeenLastCalledWith("/bots/meu/combinado", {
      method: "PUT", body: { ...VAZIO, chamar_de: "Aninha", silencio_de: "19:00", silencio_ate: "07:00" },
    }));
  });

  it("quem não tem Guardi não vê nada", async () => {
    api.mockRejectedValue(new Error("404"));
    const { container } = render(<SobreVoce />);
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
  });
});
