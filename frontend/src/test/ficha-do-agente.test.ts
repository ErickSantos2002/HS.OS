/**
 * Ficha do agente (item 4.6). O que custaria: linha em branco virar
 * responsabilidade "" na lista, ou texto apagado ficar gravado como espaço.
 */
import { describe, expect, it } from "vitest";

import { corpoDaFicha } from "@/components/agents/FichaDoAgente";

describe("corpoDaFicha", () => {
  it("tira linha vazia e transforma texto vazio em null", () => {
    expect(corpoDaFicha({ description: null, responsabilidades: [" Caixa ", "", "  "], quando_chamar: "  ", quando_nao_chamar: "Vendas" }))
      .toEqual({ responsabilidades: ["Caixa"], quando_chamar: null, quando_nao_chamar: "Vendas" });
  });
});
