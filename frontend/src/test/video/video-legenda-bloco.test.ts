import { describe, expect, it } from "vitest";
import { distribuirTextoNoBloco } from "@/lib/video/legenda";

const pos = (...t: string[]) => t.map((texto, i) => ({ midia: "m1", de: i, texto }));

describe("texto novo do bloco da legenda", () => {
  it("mesmo número de palavras: troca só as que mudaram", () => {
    expect(distribuirTextoNoBloco(pos("O", "ChatGPT,", "mudou", "a"), "O ChatGPT mudou a")).toEqual([{ midia: "m1", de: 1, texto: "ChatGPT" }]);
  });
  it("mais palavras que posições: a sobra vai junto, na ordem", () => {
    const r = distribuirTextoNoBloco(pos("mudou", "rotina"), "mudou a sua rotina");
    expect(r.map((x) => x.texto)).toEqual(["mudou a", "sua rotina"]);
  });
  it("menos palavras: sobram posições vazias, nada se perde do texto", () => {
    const r = distribuirTextoNoBloco(pos("a", "rot", "a", "sua"), "a sua");
    const todos = pos("a", "rot", "a", "sua").map((p) => r.find((x) => x.de === p.de)?.texto ?? p.texto);
    expect(todos.filter(Boolean).join(" ")).toBe("a sua");
  });
  it("texto igual: nada muda", () => {
    expect(distribuirTextoNoBloco(pos("tudo", "igual"), "  tudo   igual ")).toEqual([]);
  });
  it("texto vazio: esconde o bloco todo", () => {
    expect(distribuirTextoNoBloco(pos("a", "b"), "").map((x) => x.texto)).toEqual(["", ""]);
  });
});
