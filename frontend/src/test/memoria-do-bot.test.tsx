/**
 * Memória do Guardi (#2683): a pessoa só descobria que encheu quando o Guardi
 * parava de aprender, e para corrigir uma anotação tinha que apagá-la.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import MemoriaDoBot from "@/components/settings/MemoriaDoBot";
import * as acoes from "@/lib/acoes";
import { ErroApi } from "@/lib/api";

vi.mock("@/lib/acoes");
const erro = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: erro, success: vi.fn() } }));

const LINHAS = ["05/11/2026: prefere sexta", "06/11/2026: assina TI"];
const ver = (usado: number) =>
  vi.mocked(acoes.verMemoria).mockResolvedValue({ bot: "b", bot_nome: "pip", linhas: LINHAS, usado, teto: 10000 });

describe("MemoriaDoBot", () => {
  beforeEach(() => { vi.clearAllMocks(); ver(1000); });

  it("mostra o uso e só avisa quando está perto de encher", async () => {
    render(<MemoriaDoBot />);
    expect(await screen.findByText("10% usada")).toBeInTheDocument();
    expect(screen.queryByText(/quase cheia/)).toBeNull();
  });

  it("avisa a partir de 80%", async () => {
    ver(8500);
    render(<MemoriaDoBot />);
    expect(await screen.findByText(/85% usada.*quase cheia/)).toBeInTheDocument();
  });

  it("edita sem mostrar a data e manda a linha que a pessoa viu", async () => {
    vi.mocked(acoes.editarLinhaMemoria).mockResolvedValue({ linhas: ["05/11/2026: prefere quinta"], usado: 1, teto: 10000 });
    render(<MemoriaDoBot />);
    fireEvent.click((await screen.findAllByLabelText("Editar"))[0]);
    const caixa = screen.getByLabelText("Texto da anotação");
    expect(caixa).toHaveValue("prefere sexta");
    fireEvent.change(caixa, { target: { value: "prefere quinta" } });
    fireEvent.click(screen.getByText("Salvar"));
    expect(await screen.findByText("05/11/2026: prefere quinta")).toBeInTheDocument();
    expect(acoes.editarLinhaMemoria).toHaveBeenCalledWith(0, LINHAS[0], "prefere quinta");
  });

  it("quando a memória mudou no meio, diz e mostra a lista de agora", async () => {
    vi.mocked(acoes.apagarLinhaMemoria).mockRejectedValue(new ErroApi(409, "A memória mudou."));
    render(<MemoriaDoBot />);
    fireEvent.click((await screen.findAllByLabelText("Apagar"))[1]);
    await waitFor(() => expect(erro).toHaveBeenCalledWith("A memória mudou."));
    expect(acoes.verMemoria).toHaveBeenCalledTimes(2);
  });

  it("restaura o arquivo escolhido", async () => {
    vi.mocked(acoes.restaurarMemoria).mockResolvedValue({ linhas: LINHAS, usado: 1, teto: 10000, entraram: 0 });
    render(<MemoriaDoBot />);
    const f = new File(["- x\n"], "m.md");
    f.text = async () => "- x\n";
    fireEvent.change(await screen.findByLabelText("Cópia da memória"), { target: { files: [f] } });
    await waitFor(() => expect(acoes.restaurarMemoria).toHaveBeenCalledWith("- x\n"));
  });
});
