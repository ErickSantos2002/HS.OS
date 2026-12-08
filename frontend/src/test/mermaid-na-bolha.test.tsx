/**
 * Diagrama mermaid na bolha (item 2.2 do cartão 2880). O que custaria: sintaxe
 * que não compila virar tela vazia — o conteúdo do agente sumiria. Sem desenho,
 * fica o código cru.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

vi.mock("mermaid", () => ({
  default: { initialize: vi.fn(), parse: vi.fn(async () => { throw new Error("sintaxe"); }), render: vi.fn() },
}));

import { MermaidBlock } from "@/components/chat/MermaidBlock";

describe("MermaidBlock", () => {
  it("sintaxe quebrada mostra o código cru, nunca some", async () => {
    render(<MermaidBlock codigo={"flowchart LR\n  A[incompleto --"} fallback={<pre>codigo-cru</pre>} />);
    await waitFor(() => expect(screen.getByText("codigo-cru")).toBeTruthy());
  });
});
