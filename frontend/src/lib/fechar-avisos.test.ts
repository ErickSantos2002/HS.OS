import { describe, expect, it, vi } from "vitest";
import { ehFechar, fecharAvisos } from "./fechar-avisos";

// Lida no computador, a mensagem continuava na bandeja do celular (PK-50).
describe("fecharAvisos", () => {
  it("fecha só os avisos das conversas lidas; lembrete e outras ficam", async () => {
    const aviso = (data: unknown) => ({ data, close: vi.fn() });
    const lida = aviso({ conversa: "canal:1" });
    const outra = aviso({ conversa: "canal:2" });
    const lembrete = aviso({ url: "/agenda" });
    const getNotifications = async () => [lida, outra, lembrete] as unknown as Notification[];
    await fecharAvisos({ getNotifications }, ["canal:1"]);
    expect(lida.close).toHaveBeenCalled();
    expect(outra.close).not.toHaveBeenCalled();
    expect(lembrete.close).not.toHaveBeenCalled();
  });

  it("mensagem comum não é confundida com o pedido de fechar", () => {
    expect(ehFechar({ tipo: "fechar", conversas: ["canal:1"] })).toBe(true);
    expect(ehFechar({ title: "Ana", conversa: "canal:1" })).toBe(false);
    expect(ehFechar(null)).toBe(false);
  });
});
