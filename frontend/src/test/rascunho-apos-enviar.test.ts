/**
 * Texto enviado não volta ao campo (PK-27, item 3.4; portado do DN.OS). O que
 * custaria: a pessoa apaga e reenvia achando que não foi — mensagem dobrada.
 */
import { describe, expect, it } from "vitest";
import { marcarRascunhoLimpo, textoJaEnviado } from "@/hooks/use-persistent-draft";

describe("texto enviado não volta para o campo", () => {
  it("eco do servidor logo depois do envio é ignorado", () => {
    marcarRascunhoLimpo("u:a", 1_000);
    expect(textoJaEnviado("u:a", "1 - ok", 3_000)).toBe(true);
  });
  it("passada a janela, texto de outro aparelho volta a valer", () => {
    marcarRascunhoLimpo("u:b", 1_000);
    expect(textoJaEnviado("u:b", "novo", 17_000)).toBe(false);
  });
  it("não se aplica a conversa sem envio recente nem a texto vazio", () => {
    expect(textoJaEnviado("u:c", "digitando", 5_000)).toBe(false);
    marcarRascunhoLimpo("u:d", 1_000);
    expect(textoJaEnviado("u:d", "", 2_000)).toBe(false);
  });
});
