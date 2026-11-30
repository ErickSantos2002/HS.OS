/**
 * Editar canal (30/11/2026): o diálogo vive montado na tela do canal e
 * guardava nome e tipo do PRIMEIRO canal aberto. O Erick abriu "Editar" em
 * "Qualidade ↔ Financeiro" e o campo dizia "Erick Santos" (uma DM), com
 * "Canal privado" desligado — salvar renomearia o canal e o tornaria público.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/auth-context", () => ({
  useAuthContext: () => ({ user: { id: "u-erick" }, role: "administrador" }),
}));
vi.mock("@/hooks/use-channels", () => ({ useChannelMembers: () => [] }));
vi.mock("@/hooks/use-people", () => ({ usePeople: () => ({ people: [] }) }));
vi.mock("@/lib/api", () => ({ api: vi.fn() }));

import EditChannelDialog from "@/components/chat/EditChannelDialog";

const canal = (id: string, name: string, type: string) => ({
  id, name, type, description: null, created_by: "u-erick", created_at: "", so_alguns_escrevem: false,
});
const nada = () => {};

describe("EditChannelDialog", () => {
  it("ao abrir, mostra o canal ATUAL — não o primeiro que a tela carregou", () => {
    const { rerender } = render(
      <EditChannelDialog channel={canal("dm", "Erick Santos", "dm") as never} open={false}
        onClose={nada} onUpdated={nada} onDeleted={nada} />);
    rerender(
      <EditChannelDialog channel={canal("q", "Qualidade ↔ Financeiro", "private") as never} open
        onClose={nada} onUpdated={nada} onDeleted={nada} />);
    expect((screen.getByDisplayValue("Qualidade ↔ Financeiro") as HTMLInputElement).value).toBe("Qualidade ↔ Financeiro");
    expect(screen.getByRole("switch", { name: /privado/i }).getAttribute("aria-checked")).toBe("true");
  });
});
