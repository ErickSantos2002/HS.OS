/**
 * "em 36 s" na resposta (item 2.5). O que custaria: número inventado em
 * mensagem do agente que não responde a nada (briefing da manhã contado desde
 * a pergunta de ontem), ou repetido em cada bolha de uma resposta longa.
 */
import { describe, expect, it } from "vitest";

import { formatarDuracao, tempoDeResposta } from "@/lib/tempo-de-resposta";

const m = (role: "user" | "agent", t: string) => ({ id: t, role, content: "x", timestamp: `2026-12-08T${t}Z` }) as never;

describe("tempoDeResposta", () => {
  it("mede da pergunta à primeira bolha, e só nela", () => {
    const msgs = [m("user", "10:00:00"), m("agent", "10:00:36"), m("agent", "10:00:40")];
    expect(tempoDeResposta(msgs, 1)).toBe("em 36 s");
    expect(tempoDeResposta(msgs, 2)).toBeNull();
    expect(tempoDeResposta(msgs, 0)).toBeNull();
  });
  it("mais de uma hora não é tempo de resposta", () => {
    expect(tempoDeResposta([m("user", "08:00:00"), m("agent", "10:00:00")], 1)).toBeNull();
  });
  it("formata minutos", () => {
    expect(formatarDuracao(130_000)).toBe("em 2 min 10 s");
    expect(formatarDuracao(15 * 60_000)).toBe("em 15 min");
  });
});
