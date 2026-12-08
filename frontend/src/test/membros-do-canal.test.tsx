/**
 * Membros do canal ao trocar de DM (PK-27, achado 01-49). O que custaria: o
 * cabeçalho da DM nova mostrando a pessoa da conversa anterior até a resposta
 * chegar — exatamente o defeito herdado do DN.OS.
 */
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const respostas: Record<string, (v: unknown) => void> = {};
vi.mock("@/lib/api", () => ({
  api: (url: string) => new Promise((res) => { respostas[url] = res; }),
}));

import { useChannelMembers } from "@/hooks/use-channels";

describe("useChannelMembers", () => {
  it("ao trocar de canal, não devolve os membros do anterior", async () => {
    const { result, rerender } = renderHook(({ id }) => useChannelMembers(id), { initialProps: { id: "a" } });
    respostas["/channels/a/members"]([{ user_id: "ana" }]);
    await waitFor(() => expect(result.current).toHaveLength(1));
    rerender({ id: "b" });
    expect(result.current).toEqual([]);
  });
});
