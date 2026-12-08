/**
 * Organograma (item 4.5). O que custaria: a foto ir pelo 302 do R2 e o
 * "Baixar imagem" sair sem rosto nenhum; ou o nome do setor sair gritado.
 */
import { describe, expect, it } from "vitest";

import { fotoDireta } from "@/lib/foto-direta";
import { nomeDoDepartamento } from "@/components/organograma/Organograma";

describe("organograma", () => {
  it("foto do nosso storage vai pela porta sem redirecionamento", () => {
    expect(fotoDireta("https://hsosapi.healthsafetytech.com/storage/agent-files/avatars/midas.png?t=1"))
      .toBe("https://hsosapi.healthsafetytech.com/storage/foto/agent-files/avatars/midas.png");
    expect(fotoDireta("https://outro.site/x.png")).toBe("https://outro.site/x.png");
    expect(fotoDireta(null)).toBeNull();
  });
  it("nome do departamento legível, siglas preservadas", () => {
    expect(nomeDoDepartamento("COMERCIAL-VENDAS")).toBe("Comercial-Vendas");
    expect(nomeDoDepartamento("TI")).toBe("TI");
    expect(nomeDoDepartamento("SUPORTE TÉCNICO AO CLIENTE")).toBe("Suporte Técnico Ao Cliente");
  });
});
