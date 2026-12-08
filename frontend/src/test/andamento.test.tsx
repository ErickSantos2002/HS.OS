/**
 * A faixa do que o agente está fazendo (PK-21, item 2.4). O que custaria: a
 * encenação voltar — "Buscando na web" aos 2,5 s num agente sem busca, que foi
 * exatamente o que o Erick viu em 23/11 — ou cinco chips iguais de DataCore.
 */
import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";

import StreamingActivityIndicator, { emitActivity } from "@/components/chat/StreamingActivityIndicator";
import { acaoParaAtividade, agruparAtividades } from "@/lib/andamento";

const acao = (id: string, fim: number | null = 2) => ({ id, rotulo: "consultando o DataCore", ferramenta: "banco-datacorehs__query", inicio_ms: 1, fim_ms: fim, erro: false });

describe("andamento", () => {
  it("ação vira item com o rótulo real; iguais em sequência se juntam", () => {
    const itens = [acao("a"), acao("b"), acao("c", null)].map(acaoParaAtividade);
    expect(itens[0].description).toBe("Consultando o DataCore");
    const g = agruparAtividades(itens);
    expect(g).toHaveLength(1);
    expect(g[0].vezes).toBe(3);
    expect(g[0].status).toBe("running");
  });

  it("sem ação real, só 'Pensando' — nada encenado com o tempo", () => {
    vi.useFakeTimers();
    render(<StreamingActivityIndicator agentId="midas" isWorking hasStreamingText={false} />);
    act(() => { vi.advanceTimersByTime(12000); });
    expect(screen.getByText("Pensando")).toBeTruthy();
    expect(screen.queryByText(/Buscando na web|Lendo arquivos/)).toBeNull();
    act(() => { emitActivity("midas", acaoParaAtividade(acao("x", null))); });
    expect(screen.queryByText("Pensando")).toBeNull();
    expect(screen.getByText("Consultando o DataCore")).toBeTruthy();
    vi.useRealTimers();
  });
});
