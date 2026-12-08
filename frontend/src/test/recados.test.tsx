/**
 * Recado pelo Guardi (spec 2026-12-08). O que custa caro: recado sair sem o
 * clique de quem pediu, sair com "Pedir resposta" diferente do que está na
 * tela, ou a resposta ir de outra pessoa. O cartão tem de mostrar para quem e
 * o texto exato antes do Enviar.
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const verRecado = vi.fn();
const enviarRecado = vi.fn();
const cancelarRecado = vi.fn();
const verRecebido = vi.fn();
const responderRecado = vi.fn();
vi.mock("@/lib/recados", async (orig) => ({
  ...(await orig<typeof import("@/lib/recados")>()),
  verRecado: (id: string) => verRecado(id),
  enviarRecado: (id: string, p: boolean) => enviarRecado(id, p),
  cancelarRecado: (id: string) => cancelarRecado(id),
  verRecebido: (id: string) => verRecebido(id),
  responderRecado: (id: string, t: string) => responderRecado(id, t),
}));

import CartaoRecadoAprovacao from "@/components/chat/CartaoRecadoAprovacao";
import CartaoRecado from "@/components/chat/CartaoRecado";

const pendente = {
  id: "r-1", agentId: "midas", assunto: "TIC Trens", texto: "Cobrar a **TIC** hoje.",
  pedeResposta: true, status: "pendente", criadoEm: null, decididoEm: null,
  destinatarios: ["Ellen Souza", "André Costa"], enviados: [], pulados: [],
};

describe("CartaoRecadoAprovacao", () => {
  beforeEach(() => { [verRecado, enviarRecado, cancelarRecado].forEach((f) => f.mockReset()); });

  it("mostra para quem e o texto, e envia com o 'Pedir resposta' da tela", async () => {
    verRecado.mockResolvedValue(pendente);
    enviarRecado.mockResolvedValue({ ...pendente, status: "enviado", pedeResposta: false,
      enviados: [{ nome: "Ellen Souza", respondeu: false }], pulados: ["André Costa"] });
    render(<CartaoRecadoAprovacao id="r-1" />);
    expect(await screen.findByText(/Ellen Souza, André Costa/)).toBeTruthy();
    expect(screen.getByText(/Cobrar a \*\*TIC\*\* hoje\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox"));          // desliga o pedir resposta
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    await waitFor(() => expect(enviarRecado).toHaveBeenCalledWith("r-1", false));
    expect(await screen.findByText(/Não chegou a André Costa/)).toBeTruthy();
  });

  it("enviado não oferece Enviar de novo; 409 recarrega", async () => {
    verRecado.mockResolvedValueOnce(pendente).mockResolvedValueOnce({ ...pendente, status: "cancelado" });
    const { ErroApi } = await import("@/lib/api");
    enviarRecado.mockRejectedValue(new ErroApi(409, "Este recado não está mais aguardando envio."));
    render(<CartaoRecadoAprovacao id="r-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Enviar/ }));
    await waitFor(() => expect(verRecado).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("button", { name: /Enviar/ })).toBeNull();
  });
});

describe("CartaoRecado", () => {
  beforeEach(() => { [verRecebido, responderRecado].forEach((f) => f.mockReset()); });

  it("o botão diz a quem a resposta volta e o texto sai como escrito", async () => {
    const recebido = { id: "d-1", assunto: "TIC Trens", agentId: "midas", remetente: "Nicholson Pimentel",
      pedeResposta: true, resposta: null, respondidoEm: null };
    verRecebido.mockResolvedValue(recebido);
    responderRecado.mockResolvedValue({ ...recebido, resposta: "Já cobrei.", respondidoEm: "2026-12-08T15:00:00Z" });
    render(<CartaoRecado id="d-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Responder a Nicholson/ }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Já cobrei." } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar a Nicholson/ }));
    await waitFor(() => expect(responderRecado).toHaveBeenCalledWith("d-1", "Já cobrei."));
    expect(await screen.findByText("Já cobrei.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Responder a/ })).toBeNull();
  });
});
