/**
 * Baú de anotações do Guardi (#2828): o que a pessoa mandou anotar precisa
 * aparecer em algum lugar que não seja só a palavra do Guardi, e sair dali.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import BauDeAnotacoes from "@/components/settings/BauDeAnotacoes";
import * as acoes from "@/lib/acoes";

vi.mock("@/lib/acoes");
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const nota = (id: number, texto: string) => ({ id, texto, criado_em: "2026-12-22T15:00:00+00:00" });
const muitas = Array.from({ length: 7 }, (_, i) => nota(i + 1, `nota ${i + 1}`));

describe("BauDeAnotacoes", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fica fora da tela enquanto o baú não está ligado", async () => {
    vi.mocked(acoes.verNotas).mockResolvedValue({ ativo: false, notas: [], total: 0 });
    const { container } = render(<BauDeAnotacoes />);
    await waitFor(() => expect(acoes.verNotas).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("vazio, ensina o que pedir", async () => {
    vi.mocked(acoes.verNotas).mockResolvedValue({ ativo: true, notas: [], total: 0 });
    render(<BauDeAnotacoes />);
    expect(await screen.findByText(/anota a placa/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Procurar no baú")).toBeNull();
  });

  it("procura no servidor", async () => {
    vi.mocked(acoes.verNotas).mockResolvedValue({ ativo: true, notas: muitas, total: 7 });
    render(<BauDeAnotacoes />);
    const busca = await screen.findByLabelText("Procurar no baú");
    vi.mocked(acoes.verNotas).mockResolvedValue({ ativo: true, notas: [muitas[2]], total: 7 });
    fireEvent.change(busca, { target: { value: "3" } });
    await waitFor(() => expect(acoes.verNotas).toHaveBeenLastCalledWith("3"));
    await waitFor(() => expect(screen.queryByText("nota 1")).toBeNull());
    expect(screen.getByText("nota 3")).toBeInTheDocument();
  });

  it("apaga uma e mantém a procura", async () => {
    vi.mocked(acoes.verNotas).mockResolvedValue({ ativo: true, notas: [nota(1, "placa"), nota(2, "sala")], total: 2 });
    vi.mocked(acoes.apagarNota).mockResolvedValue({ ativo: true, notas: [nota(2, "sala")], total: 1 });
    render(<BauDeAnotacoes />);
    fireEvent.click((await screen.findAllByLabelText("Apagar anotação"))[0]);
    await waitFor(() => expect(screen.queryByText("placa")).toBeNull());
    expect(acoes.apagarNota).toHaveBeenCalledWith(1);
    expect(screen.getByText("sala")).toBeInTheDocument();
  });
});
