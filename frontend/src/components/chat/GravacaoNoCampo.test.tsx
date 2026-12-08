/**
 * Gravação no campo (spec 2026-12-08-campo-de-mensagem). O que não pode
 * escapar: o ■ aparecer no canal (lá não há texto para revisar — o áudio vai
 * como áudio) e o "enviando" sumir, deixando a pessoa achar que o ↑ não pegou.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { GravacaoNoCampo } from "./GravacaoNoCampo";
import { tempoDaGravacao } from "@/lib/gravacao";

const base = { bars: [0.2, 0.4], duration: 75, isProcessing: false };

describe("GravacaoNoCampo", () => {
  it("no agente: descartar, parar e revisar, enviar — cada um chama o seu", () => {
    const onCancel = vi.fn(), onStop = vi.fn(), onSend = vi.fn();
    render(<GravacaoNoCampo {...base} onCancel={onCancel} onStop={onStop} onSend={onSend} />);
    fireEvent.click(screen.getByRole("button", { name: "Descartar gravação" }));
    fireEvent.click(screen.getByRole("button", { name: "Parar e revisar o texto" }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar agora" }));
    expect([onCancel, onStop, onSend].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
    expect(screen.getByText("1:15")).toBeTruthy();
  });

  it("no canal (sem onStop) não há o ■", () => {
    render(<GravacaoNoCampo {...base} onCancel={vi.fn()} onSend={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Parar e revisar o texto" })).toBeNull();
    expect(screen.getByRole("button", { name: "Enviar agora" })).toBeTruthy();
  });

  it("processando diz se está só transcrevendo ou já enviando", () => {
    const { rerender } = render(<GravacaoNoCampo {...base} isProcessing onCancel={vi.fn()} onSend={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toBe("Transcrevendo…");
    rerender(<GravacaoNoCampo {...base} isProcessing enviando onCancel={vi.fn()} onSend={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toBe("Transcrevendo e enviando…");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("tempo em m:ss", () => {
    expect(tempoDaGravacao(0)).toBe("0:00");
    expect(tempoDaGravacao(600)).toBe("10:00");
  });
});
