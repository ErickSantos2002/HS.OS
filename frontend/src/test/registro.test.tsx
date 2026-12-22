/**
 * Aba Registro (PK-43, #2834): a linha tem de responder "quem deu ao agente X
 * acesso ao banco Y" sem nome de coluna no meio.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api }));
import Registro, { mudancaLegivel } from "@/components/analytics/Registro";

describe("registro", () => {
  it("diz a mudança em português", () => {
    expect(mudancaLegivel("access_type", ["all", "specific_users"])).toBe("quem pode usar: de todos para pessoas escolhidas");
    expect(mudancaLegivel("agents_using", [["nina"], ["nina", "midas"]])).toBe("agentes: de nina para nina, midas");
    expect(mudancaLegivel("agents_using", [null, ["nina"]])).toBe("agentes: nina");
    expect(mudancaLegivel("credentials", "alterado")).toBe("credenciais: alterado");
  });

  it("mostra quem, o quê e em quem", async () => {
    api.mockResolvedValue({ ativo: true, itens: [{ id: 1, quando: "2026-12-22T12:00:00Z", quem: "Ada Admin", assunto: "conectores",
      acao: "editou o conector", alvo: "Banco Y", detalhes: { agents_using: [["nina"], ["nina", "midas"]] } }] });
    render(<Registro desde="2026-12-01" ate="2026-12-22" />);
    expect(await screen.findByText("Ada Admin")).toBeInTheDocument();
    expect(screen.getByText("Banco Y")).toBeInTheDocument();
    expect(screen.getByText("agentes: de nina para nina, midas")).toBeInTheDocument();
  });

  it("sem a tabela, diz que não está ligado", async () => {
    api.mockResolvedValue({ ativo: false, itens: [] });
    render(<Registro desde="2026-12-01" ate="2026-12-22" />);
    expect(await screen.findByText(/ainda não está ligado/)).toBeInTheDocument();
  });
});
