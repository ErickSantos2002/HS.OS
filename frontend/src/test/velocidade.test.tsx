/* Aba Velocidade (#2811): vazio, desligado e erro não podem parecer "tudo rápido". */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api }));
import Velocidade, { segundos } from "@/components/analytics/Velocidade";

const ZERO = { respostas: 0, mediana_ms: null, p90_ms: null, fases: null };
afterEach(() => { cleanup(); api.mockReset(); });

describe("Velocidade", () => {
  it("mostra mediana, os 10% mais lentos e a divisão do tempo", async () => {
    const medida = { respostas: 12, mediana_ms: 22_400, p90_ms: 95_000, fases: { modelo: 60, ferramentas: 30, preparo: 10 } };
    api.mockResolvedValue({ ativo: true, geral: medida, modelos: [],
      agentes: [{ ...medida, chave: "midas", nome: "Midas", tokens_lidos: 35000, tokens_escritos: 450 }] });
    render(<Velocidade desde="2026-12-22" ate="2026-12-22" />);
    await screen.findByText("Midas");
    expect(screen.getAllByText("22 s")).toHaveLength(2);
    expect(screen.getAllByText("1 min 35 s")).toHaveLength(2);
    expect(screen.getByText("modelo 60% · ferramentas 30% · preparo 10%")).toBeTruthy();
  });

  it("diz quando não está ativa, quando não há medida e quando falhou", async () => {
    api.mockResolvedValueOnce({ ativo: false, geral: ZERO, agentes: [], modelos: [] });
    const { rerender } = render(<Velocidade desde="a" ate="b" />);
    await screen.findByText(/ainda não foi ativada/);
    api.mockResolvedValueOnce({ ativo: true, geral: ZERO, agentes: [], modelos: [] });
    rerender(<Velocidade desde="a" ate="c" />);
    await screen.findByText(/Nenhuma resposta medida/);
    api.mockRejectedValueOnce(new Error("fora do ar"));
    rerender(<Velocidade desde="a" ate="d" />);
    await screen.findByText("fora do ar");
  });

  it("escreve o tempo como gente", () => {
    expect([segundos(1940), segundos(59_400), segundos(119_700)]).toEqual(["1,9 s", "59 s", "2 min 0 s"]);
  });
});
