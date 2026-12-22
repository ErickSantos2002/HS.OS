/**
 * Situação do agente na tela de Agentes (#2981). O selo dizia "ACTIVE" para
 * todo agente que existe no gateway, e quem não tinha atividade registrada
 * aparecia como "agora".
 */
import { describe, expect, it } from "vitest";
import { haQuantoTempo, ordenarPorSituacao, situacaoDe, textoDaSituacao } from "@/lib/situacao-do-agente";

const AGORA = Date.parse("2026-12-22T15:00:00Z");
const ag = (id: string, extra: object = {}) =>
  ({ id, name: id, status: "active", lastActive: "", trabalhandoDesde: null, ...extra }) as never;

describe("situação do agente", () => {
  it("separa trabalhando, parado e fora do ar", () => {
    expect(situacaoDe(ag("a", { trabalhandoDesde: "2026-12-22T14:57:00Z" }))).toBe("trabalhando");
    expect(situacaoDe(ag("a"))).toBe("parado");
    expect(situacaoDe(ag("a", { status: "inactive", trabalhandoDesde: "2026-12-22T14:57:00Z" }))).toBe("fora");
  });

  it("diz há quanto tempo, e não inventa atividade", () => {
    expect(textoDaSituacao(ag("a", { trabalhandoDesde: "2026-12-22T14:57:00Z" }), AGORA)).toBe("Trabalhando há 3 min");
    expect(textoDaSituacao(ag("a", { lastActive: "2026-12-15T01:30:00Z" }), AGORA)).toBe("Última atividade há 7 dias");
    expect(textoDaSituacao(ag("a"), AGORA)).toBe("Sem atividade registrada");
  });

  it("escreve o tempo em português", () => {
    expect(haQuantoTempo("2026-12-22T14:59:40Z", AGORA)).toBe("agora");
    expect(haQuantoTempo("2026-12-22T12:00:00Z", AGORA)).toBe("há 3 h");
    expect(haQuantoTempo("2026-12-21T12:00:00Z", AGORA)).toBe("há 1 dia");
    expect(haQuantoTempo("isto não é data", AGORA)).toBeNull();
  });

  it("ordena: quem trabalha primeiro, depois do mais recente ao mais antigo", () => {
    const lista = [ag("velho", { lastActive: "2026-11-27T10:00:00Z" }), ag("nunca"),
      ag("recente", { lastActive: "2026-12-22T11:00:00Z" }), ag("fora", { status: "inactive", lastActive: "2026-12-22T14:00:00Z" }),
      ag("ocupado", { trabalhandoDesde: "2026-12-22T14:57:00Z" })];
    expect(ordenarPorSituacao(lista).map((a: { id: string }) => a.id)).toEqual(["ocupado", "recente", "velho", "nunca", "fora"]);
  });
});
