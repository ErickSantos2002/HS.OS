/**
 * PK-14 (08/12/2026): "Padrão do Gateway" não mandava nada e a tela dizia
 * "Agente atualizado" com o agente ainda fixo. Agora desfixar manda `null`;
 * não mexer no modelo continua não mandando — senão salvar só o nome gravaria
 * um modelo concreto em quem herda.
 */
import { describe, expect, it } from "vitest";
import { campoModelo } from "@/lib/modelo-agente";

describe("campoModelo", () => {
  it("desfixar manda null", () => expect(campoModelo("deepseek/deepseek-chat", "")).toEqual({ model: null }));
  it("escolher manda o modelo", () => expect(campoModelo("", "x/y")).toEqual({ model: "x/y" }));
  it("sem mudança não manda nada", () => {
    expect(campoModelo("", "")).toEqual({});
    expect(campoModelo("x/y", "x/y")).toEqual({});
  });
});
