/**
 * "Não precisa" cancela o cartão no servidor (#2887); a tela tem de tirar o
 * "Confirmar" na hora, sem F5 — senão o botão fica aceso e o toque dá erro.
 */
import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import CartaoAcao from "@/components/chat/CartaoAcao";
import { avisarAcoesCanceladas } from "@/lib/acoes";

const estado = vi.hoisted(() => ({ status: "pendente" }));
vi.mock("@/lib/api", async (real) => ({
  ...(await real<typeof import("@/lib/api")>()),
  api: vi.fn(async () => ({ id: "a1", status: estado.status, sistema: "taskhs", acao: "comentar", resumo: "",
                            payload: { list_id: 3, card_id: 9, texto: "ok" } })),
}));

it("some o Confirmar quando o cartão é recusado por escrito", async () => {
  render(<CartaoAcao id="a1" />);
  await screen.findByRole("button", { name: /confirmar/i });
  await act(async () => { avisarAcoesCanceladas(["outro"]); });
  expect(screen.getByRole("button", { name: /confirmar/i })).toBeTruthy();
  estado.status = "cancelada";
  await act(async () => { avisarAcoesCanceladas(["a1"]); });
  expect(screen.queryByRole("button", { name: /confirmar/i })).toBeNull();
  expect(screen.getByText("Cancelada")).toBeTruthy();
});
