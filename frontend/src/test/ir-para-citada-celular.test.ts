import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelMessage } from "@/hooks/use-channels";
import { irParaCitadaNoCelular } from "@/celular/ir-para-citada";
import { idDaCitada } from "@/lib/citacao";

vi.mock("sonner", () => ({ toast: { info: vi.fn() } }));

/**
 * O caso do Erick no #2749 (07/12/2026): duas imagens "image.png" do mesmo
 * autor, ele responde a mais ANTIGA com "olha isso aqui", e o clique tem que
 * levar a ela — não à mais recente. No celular o clique nem existia.
 */

function msg(id: string, extra: Partial<ChannelMessage> = {}): ChannelMessage {
  return {
    id, channel_id: "c", author_id: "lara", author_type: "user", author_name: "Lara",
    content: "", created_at: "2026-12-07T10:00:00Z",
    attachments: [{ name: "image.png", url: "x", mimeType: "image/png" }],
    ...extra,
  } as ChannelMessage;
}

function tela(ids: string[]) {
  const caixa = document.createElement("div");
  for (const id of ids) {
    const linha = document.createElement("div");
    linha.dataset.messageId = id;
    linha.scrollIntoView = vi.fn();
    const bolha = document.createElement("div");
    bolha.className = "cel-bolha";
    linha.appendChild(bolha);
    caixa.appendChild(linha);
  }
  document.body.appendChild(caixa);
  return caixa;
}

describe("clique na citação de anexo, no celular", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("leva à imagem citada, não à mais recente de mesmo nome", () => {
    const antiga = msg("a1b2c3d4-0000-0000-0000-000000000001");
    const recente = msg("ffeeddcc-0000-0000-0000-000000000002");
    const resposta = msg("99990000-0000-0000-0000-000000000003", { author_id: "eu", attachments: [] });
    const caixa = tela([antiga.id, recente.id, resposta.id]);
    const travar = vi.fn();

    irParaCitadaNoCelular({
      caixa, mensagens: [antiga, recente, resposta], resposta,
      citacao: { autor: "Lara", texto: "📎 image.png", id: idDaCitada(antiga.id) },
      autorDe: () => "Lara",
      travar,
    });

    const linhaAntiga = caixa.querySelector<HTMLElement>(`[data-message-id="${antiga.id}"]`)!;
    const linhaRecente = caixa.querySelector<HTMLElement>(`[data-message-id="${recente.id}"]`)!;
    expect(travar).toHaveBeenCalled();
    expect(linhaAntiga.scrollIntoView).toHaveBeenCalled();
    expect(linhaRecente.scrollIntoView).not.toHaveBeenCalled();
    expect(linhaAntiga.querySelector(".cel-bolha")!.classList.contains("destaque")).toBe(true);
  });
});
