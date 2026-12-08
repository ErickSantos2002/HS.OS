/**
 * Foto do agente (PK-27, item 3.4). O que custaria: uma falha de rede vetar a
 * foto boa pela sessão inteira — o agente aparecia com a foto de outro até o
 * F5. O veto agora vence em 5 minutos, e ninguém sonda a foto com `new Image`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
  lerToken: () => null,
  api: vi.fn(async (url: string) => (url.startsWith("/agents")
    ? { agents: [{ id: "midas", openclawId: null, avatarUrl: "https://hsosapi.healthsafetytech.com/storage/agent-files/avatars/midas.png?t=1" }] }
    : { arquivos: [] })),
}));

import { getAgentAvatar, markAgentAvatarBroken, refreshAgentAvatar } from "@/hooks/use-agent-avatar";

describe("avatar do agente", () => {
  it("não sonda: a URL do banco vale direto", async () => {
    const espiao = vi.spyOn(window, "Image");
    expect(await refreshAgentAvatar("midas")).toContain("midas.png");
    expect(espiao).not.toHaveBeenCalled();
  });

  it("veto de foto quebrada vence com o tempo", async () => {
    vi.useFakeTimers();
    const url = getAgentAvatar("midas")!;
    markAgentAvatarBroken("midas", url);
    expect(await refreshAgentAvatar("midas")).toBeNull();
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(await refreshAgentAvatar("midas")).toContain("midas.png");
    vi.useRealTimers();
  });
});

import { ladoReduzido } from "@/lib/reduzir-foto";

describe("foto reduzida no envio", () => {
  it("reduz para 256 mantendo a proporção e nunca amplia", () => {
    expect(ladoReduzido(512, 512)).toEqual({ w: 256, h: 256 });
    expect(ladoReduzido(1254, 627)).toEqual({ w: 256, h: 128 });
    expect(ladoReduzido(100, 80)).toEqual({ w: 100, h: 80 });
  });
});
