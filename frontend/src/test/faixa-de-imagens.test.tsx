/**
 * Faixa de imagens (item 2.3 do cartão 2880). O que custaria: uma imagem só
 * virar carrossel (pior que antes), ou a imagem privada aparecer sem o link
 * assinado — quadro quebrado na conversa.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/anexos", () => ({ urlDoAnexo: vi.fn(async (id: string) => `https://r2.exemplo/${id}?assinado`) }));

import { FaixaDeImagens, usaFaixa } from "@/components/chat/FaixaDeImagens";
import { fonteSegura } from "@/components/chat/CarrosselDeImagens";

const img = (id: string) => ({ type: "image" as const, id, name: `${id}.png`, url: "", mimeType: "image/png" });

describe("FaixaDeImagens", () => {
  it("só entra com duas ou mais imagens", () => {
    expect(usaFaixa([img("a")] as never)).toBe(false);
    expect(usaFaixa([img("a"), img("b")] as never)).toBe(true);
    expect(usaFaixa([{ type: "file", name: "x.pdf" }] as never)).toBe(false);
  });
  it("imagem privada aparece com o link assinado", async () => {
    render(<FaixaDeImagens media={[img("a"), img("b")] as never} />);
    await waitFor(() => expect(screen.getAllByRole("img").length).toBeGreaterThanOrEqual(2));
    expect((screen.getAllByRole("img")[0] as HTMLImageElement).src).toContain("assinado");
  });
  it("link que não é de imagem não entra nem abre", () => {
    expect(fonteSegura("javascript:alert(1)")).toBe(false);
    expect(fonteSegura("data:text/html,<script>")).toBe(false);
    expect(fonteSegura("https://r2.exemplo/a.png")).toBe(true);
    expect(fonteSegura("data:image/png;base64,AAA")).toBe(true);
  });
});
