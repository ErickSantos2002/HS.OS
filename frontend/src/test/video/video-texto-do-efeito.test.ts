import { describe, expect, it } from "vitest";
import { campoDaParteDaCena, campoDoTextoClicado } from "@/lib/video/texto-do-efeito";

describe("texto do efeito editado no próprio vídeo", () => {
  const campos = [
    { chave: "titulo", tipo: "texto" as const, valor: "Sem" },
    { chave: "destaque", tipo: "texto" as const, valor: "processo" },
    { chave: "itens", tipo: "lista" as const, valor: ["Grave o vídeo", "Mande pra Cora"] },
  ];
  it("acha o campo pelo texto do elemento, em maiúsculas e sem acento", () => {
    expect(campoDoTextoClicado(campos, ["SEM", "SEM PROCESSO"])).toBe("titulo");
    expect(campoDoTextoClicado(campos, ["PROCESSO"])).toBe("destaque");
  });
  it("letra por letra: sobe até o elemento com a palavra inteira", () => {
    expect(campoDoTextoClicado(campos, ["P", "PROCESSO", "SEM PROCESSO"])).toBe("destaque");
  });
  it("item de lista e pedaço de um campo só", () => {
    expect(campoDoTextoClicado(campos, ["Mande pra Cora"])).toBe("itens");
    expect(campoDoTextoClicado(campos, ["Grave"])).toBe("itens");
  });
  it("texto que não é de campo nenhum (número animado, rótulo fixo) não abre nada", () => {
    expect(campoDoTextoClicado(campos, ["42%"])).toBeNull();
    expect(campoDoTextoClicado([{ chave: "a", tipo: "texto", valor: "-" }], ["-"])).toBeNull();
  });
  it("cena animada: parte com o nome do campo, ou o único campo de texto", () => {
    const cena = [{ chave: "nome", tipo: "texto" }, { chave: "frase", tipo: "texto" }, { chave: "cor", tipo: "cor" }];
    expect(campoDaParteDaCena(cena, "frase")).toBe("frase");
    expect(campoDaParteDaCena(cena, "logo")).toBeNull();
    expect(campoDaParteDaCena([{ chave: "titulo", tipo: "texto" }, { chave: "cor", tipo: "cor" }], null)).toBe("titulo");
  });
});
