/**
 * Feedback obrigatório (08/12/2026). O que não pode escapar: comentário de
 * espaços passar, enviar sem nota, e a janela do bloqueio ter como fechar.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const api = vi.fn();
vi.mock("@/lib/api", () => ({ api: (...a: unknown[]) => api(...a) }));

import { FormularioFeedback, JanelaFeedback } from "@/components/feedback/FormularioFeedback";
import { PERGUNTAS, prazoLegivel, type Pesquisa } from "@/lib/feedback";

/** Marca a nota `n[i]` em cada uma das cinco perguntas (ou só nas primeiras). */
const marcar = (p: Pesquisa, n: number[]) =>
  n.forEach((v, i) => fireEvent.click(screen.getByRole("radio", { name: `${PERGUNTAS[p][i]}: ${v}` })));

const com = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe("FormularioFeedback", () => {
  beforeEach(() => { api.mockReset(); }); // devolver o mock o faria virar teardown

  it("são cinco perguntas por pesquisa, cada uma de 1 a 5", () => {
    expect(PERGUNTAS.hsos).toHaveLength(5);
    expect(PERGUNTAS.guardi).toHaveLength(5);
    com(<FormularioFeedback pesquisa="hsos" />);
    expect(screen.getAllByRole("radio")).toHaveLength(25);
  });

  it("só libera com as cinco notas e 20 caracteres de verdade", () => {
    com(<FormularioFeedback pesquisa="hsos" />);
    const botao = screen.getByRole("button", { name: "Responda as 5 perguntas" });
    const campo = screen.getByLabelText("Comentário");
    fireEvent.change(campo, { target: { value: "a".repeat(25) } });
    expect(botao).toBeDisabled(); // sem nota
    marcar("hsos", [4, 4, 4, 4]);
    expect(botao).toBeDisabled(); // falta a quinta
    marcar("hsos", [4, 4, 4, 4, 2]);
    fireEvent.change(campo, { target: { value: "a".repeat(19) } });
    expect(botao).toBeDisabled();
    fireEvent.change(campo, { target: { value: " ".repeat(30) } });
    expect(botao).toBeDisabled();
    fireEvent.change(campo, { target: { value: "a".repeat(20) } });
    expect(botao).toBeEnabled();
  });

  it("envia nota e comentário aparado", async () => {
    api.mockResolvedValue({ hsos: "ok", guardi: "ok", prazo: null });
    const aoEnviar = vi.fn();
    com(<FormularioFeedback pesquisa="guardi" aoEnviar={aoEnviar} />);
    marcar("guardi", [2, 5, 3, 1, 4]);
    fireEvent.change(screen.getByLabelText("Comentário"), { target: { value: "  Não uso porque não entendi.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar avaliação" }));
    await waitFor(() => expect(aoEnviar).toHaveBeenCalled());
    expect(api).toHaveBeenCalledWith("/feedback", {
      method: "POST",
      body: { pesquisa: "guardi", notas: [2, 5, 3, 1, 4], comentario: "Não uso porque não entendi." },
    });
  });

  it("a janela do bloqueio não tem fechar", () => {
    com(<JanelaFeedback pesquisa="hsos" />);
    expect(screen.queryByRole("button", { name: "Fechar" })).toBeNull();
  });

  it("erro no envio (409: já respondeu em outro aparelho) rele o estado", async () => {
    api.mockRejectedValue(new Error("Você já respondeu esta pesquisa."));
    const qc = new QueryClient();
    const rele = vi.spyOn(qc, "invalidateQueries");
    render(<QueryClientProvider client={qc}><FormularioFeedback pesquisa="hsos" /></QueryClientProvider>);
    marcar("hsos", [5, 5, 5, 5, 5]);
    fireEvent.change(screen.getByLabelText("Comentário"), { target: { value: "b".repeat(20) } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar avaliação" }));
    await waitFor(() => expect(screen.getByText("Você já respondeu esta pesquisa.")).toBeTruthy());
    expect(rele).toHaveBeenCalledWith({ queryKey: ["feedback-estado"] });
  });
});

describe("JanelaFeedback", () => {
  // 09/12/2026: aberta pelo "Responder agora" do Guardi, a janela nascia
  // dentro da caixa de mensagem, que tem backdrop-blur. Ancestral com
  // backdrop-filter/transform vira o "chão" de um position:fixed, e a janela
  // saía cortada no rodapé da tela. Ela tem de morar no <body>.
  it("é desenhada no body, fora de quem a abriu", () => {
    com(
      <div data-testid="caixa" style={{ backdropFilter: "blur(8px)" }}>
        <JanelaFeedback pesquisa="guardi" aoFechar={() => {}} />
      </div>,
    );
    const janela = screen.getByRole("dialog");
    expect(screen.getByTestId("caixa").contains(janela)).toBe(false);
    expect(janela.parentElement).toBe(document.body);
  });
});

describe("prazoLegivel", () => {
  it("diz a hora: o bloqueio entra de manhã, não no fim do dia", () => {
    // A hora esperada sai da própria data, para não depender do fuso da máquina.
    const iso = "2026-12-11T08:00:00-03:00";
    const h = new Date(iso).getHours();
    expect(prazoLegivel(iso)).toMatch(new RegExp(`11/12, às ${h}h$`));
    expect(prazoLegivel(null)).toBe("");
  });
});
