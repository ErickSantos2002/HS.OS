/**
 * Aba Erros (item 4.7 do cartão 2880). O que se tranca: o filtro por agente e
 * recurso vale para os grupos e para a lista ao mesmo tempo, a taxa sem pedidos
 * não vira "Infinity%", e o filtro de agentes soma as vezes de todos os grupos.
 */
import { describe, expect, it } from "vitest";
import {
  agentesComErro, filtrarErros, nomeDoRecurso, quandoCurto, taxaCurta, taxaDeErro,
  type RelatorioDeErros,
} from "@/lib/erros";

const g = (agente: string, recurso: string, vezes: number) => ({
  motivo: "sem_texto", rotulo: "Agente terminou sem escrever resposta", agente, nome: agente.toUpperCase(),
  recurso, vezes, pessoas: 1, ultima: "2026-12-09T12:00:00Z",
});
const e = (id: string, agente: string, recurso: string) => ({
  id, quando: "2026-12-09T12:00:00Z", agente, nome: null, recurso, motivo: "sem_texto",
  rotulo: "x", detalhe: null, referencia: null, pessoa: null,
});
const R: RelatorioDeErros = {
  resumo: { erros: 4, pedidos: 100, pessoas: 2 },
  anterior: { erros: 1, pedidos: 0 },
  grupos: [g("nina", "chat", 2), g("iris", "chat", 1), g("nina", "canal", 1)],
  lista: [e("1", "nina", "chat"), e("2", "nina", "chat"), e("3", "iris", "chat"), e("4", "nina", "canal")],
};

describe("aba Erros", () => {
  it("filtra grupos e lista juntos", () => {
    const v = filtrarErros(R, { agente: "nina", recurso: "chat" });
    expect(v.grupos).toHaveLength(1);
    expect(v.lista.map((x) => x.id)).toEqual(["1", "2"]);
    expect(filtrarErros(R, {}).lista).toHaveLength(4);
  });

  it("soma as vezes do agente em todos os recursos", () => {
    expect(agentesComErro(R)).toEqual([
      { id: "nina", nome: "NINA", vezes: 3 },
      { id: "iris", nome: "IRIS", vezes: 1 },
    ]);
  });

  it("taxa sem pedidos é traço, não Infinity", () => {
    expect(taxaDeErro(1, 0)).toBeNull();
    expect(taxaCurta(taxaDeErro(1, 0))).toBe("—");
    expect(taxaCurta(taxaDeErro(3, 200))).toBe("1,5%");
  });

  it("nome do recurso e data curta", () => {
    expect(nomeDoRecurso("acao")).toBe("Ação aprovada");
    expect(nomeDoRecurso("novo")).toBe("novo");
    expect(quandoCurto("2026-12-09T15:05:00", new Date("2026-12-10"))).toBe("09/12 15:05");
    expect(quandoCurto("lixo")).toBe("—");
  });
});
