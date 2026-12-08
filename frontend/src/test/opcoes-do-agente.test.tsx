/**
 * Pergunta do agente com botões (item 2.6, PK-31). O que custaria: tocar duas
 * vezes e mandar a resposta dobrada, ou o toque enviar enquanto o agente ainda
 * trabalha — o que interrompe o turno.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";

import { OpcoesDoAgente } from "@/components/chat/OpcoesDoAgente";
import { lerOpcoes, responderOpcao, useRespostaPorOpcao } from "@/lib/opcoes-do-agente";

describe("opções do agente", () => {
  it("lê JSON e lista por linha", () => {
    expect(lerOpcoes('{"pergunta":"Qual?","opcoes":["A","B"]}')).toEqual({ pergunta: "Qual?", opcoes: ["A", "B"] });
    expect(lerOpcoes("- Acme\n- Beta\n")).toEqual({ opcoes: ["Acme", "Beta"] });
    expect(lerOpcoes('{"opcoes":[]}')).toBeNull();
  });

  it("um toque só: a escolhida fica marcada e as outras travam", () => {
    const enviar = vi.fn();
    renderHook(() => useRespostaPorOpcao(enviar, true));
    render(<OpcoesDoAgente pergunta="Qual?" opcoes={["Acme", "Beta"]} />);
    fireEvent.click(screen.getByText("Acme"));
    fireEvent.click(screen.getByText("Beta"));
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledWith("Acme");
  });

  it("com o agente trabalhando, o toque não envia", () => {
    const enviar = vi.fn();
    renderHook(() => useRespostaPorOpcao(enviar, false));
    responderOpcao("Acme");
    expect(enviar).not.toHaveBeenCalled();
  });
});
