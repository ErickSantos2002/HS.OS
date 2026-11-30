import { beforeEach, describe, expect, it } from "vitest";
import { definirMeuNome, definirSilenciados, deveCalar, estaSilenciado, naoLidasQueContam } from "./canais-silenciados";

// Silenciar corta som, notificação local e toast do canal — e só isso
// (esclarecimento 5 da spec 2026-11-03). Menção a mim e @todos furam, como no
// push: silenciar não pode virar jeito de não ser encontrado.

describe("canais silenciados", () => {
  beforeEach(() => {
    definirSilenciados(["c1"]);
    definirMeuNome("José Silva");
  });

  it("cala o canal silenciado", () => {
    expect(estaSilenciado("c1")).toBe(true);
    expect(deveCalar("c1", "bom dia")).toBe(true);
  });

  it("não cala canal que não foi silenciado nem notificação sem canal", () => {
    expect(deveCalar("c2", "bom dia")).toBe(false);
    expect(deveCalar(null, "bom dia")).toBe(false);
  });

  it("@todos e menção a mim furam o silenciar", () => {
    expect(deveCalar("c1", "@todos reunião")).toBe(false);
    expect(deveCalar("c1", "@jose silva olha isso")).toBe(false);
    expect(deveCalar("c1", "@José Silvana olha isso")).toBe(true);
  });

  // 30/11/2026: com dois grupos silenciados, a aba seguia em "(12)" — onze e
  // uma mensagens dos silenciados. O total não pode acusar o que a pessoa
  // pediu para não ser avisada; a menção a ela, sim.
  it("o silenciado não soma no total, salvo menção e @todos", () => {
    const n = (channel_id: string, content_preview: string, read = false) =>
      ({ channel_id, content_preview, read });
    expect(
      naoLidasQueContam([
        n("c1", "bom dia"),
        n("c1", "segue o relatório"),
        n("c1", "@José Silva confere?"),
        n("c1", "@todos reunião"),
        n("c2", "oi"),
        n("c2", "lida", true),
      ]),
    ).toEqual({ c1: 2, c2: 1 });
  });
});
