/**
 * Ordem do "@" (PK-27, achado 03-22). O que custaria: "@Ma" + Enter mencionava
 * a Sigma — o primeiro da lista é o que o Enter escolhe.
 */
import { describe, expect, it } from "vitest";

import { filtrarMencoes } from "@/lib/ordem-da-mencao";

describe("filtrarMencoes", () => {
  const ops = [{ name: "Sigma" }, { name: "Ana Malu" }, { name: "Malu" }, { name: "Márcio" }];
  it("quem começa com o digitado vem primeiro; acento não conta", () => {
    expect(filtrarMencoes(ops, "ma").map((o) => o.name)).toEqual(["Malu", "Márcio", "Ana Malu", "Sigma"]);
  });
  it("sem consulta, a ordem original", () => {
    expect(filtrarMencoes(ops, "")).toEqual(ops);
  });
});
