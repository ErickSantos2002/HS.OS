import { describe, expect, it } from "vitest";

import { acharCitada, idDaCitada, montarResposta, separarCitacao, textoDaCitacao, trechoParaCitar } from "@/lib/citacao";

describe("responder citando", () => {
  it("ida e volta: o que se manda é o que se reconhece", () => {
    const enviado = montarResposta({ autor: "Rafael Lima", texto: "o laudo da Sabesp saiu" }, "Valeu!\nVou conferir.");
    expect(enviado).toBe("> **Rafael Lima:** o laudo da Sabesp saiu\n\nValeu!\nVou conferir.");
    expect(separarCitacao(enviado)).toEqual({
      citacao: { autor: "Rafael Lima", texto: "o laudo da Sabesp saiu" },
      resto: "Valeu!\nVou conferir.",
    });
  });

  it("sem citação, o texto passa intacto", () => {
    expect(montarResposta(null, "oi")).toBe("oi");
    expect(separarCitacao("> só uma citação solta\n\noi")).toEqual({ citacao: null, resto: "> só uma citação solta\n\noi" });
  });

  it("o trecho é uma linha, sem a citação anterior, e corta em 140", () => {
    expect(trechoParaCitar("> **Ana:** antes\n\nlinha 1\nlinha 2")).toBe("linha 1 linha 2");
    expect(trechoParaCitar("x".repeat(200))).toBe("x".repeat(140) + "…");
  });
});

/**
 * Clicar na citação leva à mensagem citada (10/11/2026). Não há id no banco —
 * a citação é texto —, então a busca é pelo trecho, de trás para a frente a
 * partir da resposta: com a mesma frase dita duas vezes, a citada é a mais
 * recente ANTES da resposta, nunca uma que veio depois.
 */
describe("acharCitada", () => {
  const msgs = [
    { id: "a", content: "bom dia" },
    { id: "b", content: "pode revisar o contrato?" },
    { id: "c", content: "bom dia" },
    { id: "r", content: "> **Ana:** bom dia\n\nbom dia!" },
    { id: "d", content: "bom dia" },
  ];

  it("acha a mais recente antes da resposta", () => {
    expect(acharCitada(msgs, "r", { autor: "Ana", texto: "bom dia" })).toBe("c");
  });

  it("acha trecho cortado de mensagem longa", () => {
    const longa = "x".repeat(200);
    const lista = [{ id: "l", content: longa }, { id: "r", content: "" }];
    expect(acharCitada(lista, "r", { autor: "Ana", texto: trechoParaCitar(longa) })).toBe("l");
  });

  // 30/11/2026: o Erick citou a própria imagem (sem texto), clicou na citação
  // e ouviu "a mensagem citada não está mais na conversa" com ela logo acima.
  // A citação grava "📎 anexo"; a busca comparava com o texto vazio.
  it("acha mensagem que é só anexo", () => {
    const lista = [{ id: "t", content: "foi aqui" }, { id: "img", content: "" }, { id: "r", content: "> **Erick:** 📎 anexo\n\n." }];
    const citacao = { autor: "Erick", texto: textoDaCitacao("") };
    expect(citacao.texto).toBe("📎 anexo");
    expect(acharCitada(lista, "r", citacao)).toBe("img");
    expect(acharCitada([{ id: "img", content: null }, { id: "r", content: "" }], "r", citacao)).toBe("img");
  });

  // 30/11/2026, segunda volta: com "📎 anexo" toda mensagem só de anexo é
  // igual, e a busca levou o Erick à captura do cmd da Lidisay (a mais
  // recente) em vez do cartão de voo dele de 24/11. O autor desempata — vale
  // também para as citações antigas, que só têm "📎 anexo".
  it("anexo: o autor desempata, inclusive na citação antiga", () => {
    const lista = [
      { id: "voo", content: "", autor: "Erick Santos" },
      { id: "txt", content: "obrigado", autor: "Erick Santos" },
      { id: "cmd", content: "", autor: "Lidisay Sena Vieira" },
      { id: "r", content: "", autor: "Erick Santos" },
    ];
    expect(acharCitada(lista, "r", { autor: "Erick Santos", texto: "📎 anexo" })).toBe("voo");
    expect(acharCitada(lista, "r", { autor: "Lidisay Sena Vieira", texto: "📎 anexo" })).toBe("cmd");
  });

  it("citação nova de anexo leva o nome do arquivo e acha pelo nome", () => {
    const voo = { id: "voo", content: "", autor: "Erick Santos", anexos: [{ name: "voo-recife.png" }] };
    const outra = { id: "img", content: "", autor: "Erick Santos", anexos: [{ name: "image.png" }] };
    const texto = textoDaCitacao("", voo.anexos);
    expect(texto).toBe("📎 voo-recife.png");
    expect(acharCitada([voo, outra, { id: "r", content: "" }], "r", { autor: "Erick Santos", texto })).toBe("voo");
  });

  // 30/11/2026, terceira volta: o voo de 24/11 e outra mensagem de 25/11 são,
  // as duas, do Erick, sem texto e com duas "image.png". Nada no texto as
  // separa — só o id. A citação nova grava o começo do id da citada.
  it("com o id na citação, acha a mensagem exata mesmo entre anexos iguais", () => {
    const voo = { id: "4f2a9c1e-aaaa-bbbb-cccc-000000000001", content: "", autor: "Erick Santos", anexos: [{ name: "image.png" }] };
    const outra = { id: "7d00e5b2-aaaa-bbbb-cccc-000000000002", content: "", autor: "Erick Santos", anexos: [{ name: "image.png" }] };
    const citacao = { autor: "Erick Santos", texto: "📎 image.png", id: idDaCitada(voo.id) };
    const conteudo = montarResposta(citacao, ".");
    expect(conteudo).toBe("> **Erick Santos:** 📎 image.png {#4f2a9c1e}\n\n.");
    const lida = separarCitacao(conteudo);
    expect(lida.citacao).toEqual(citacao);
    expect(lida.resto).toBe(".");
    expect(acharCitada([voo, outra, { id: "r", content: conteudo }], "r", lida.citacao!)).toBe(voo.id);
  });

  it("com o id e a citada fora da página, não chuta outra parecida", () => {
    const outra = { id: "7d00e5b2-aaaa", content: "", autor: "Erick Santos", anexos: [{ name: "image.png" }] };
    expect(acharCitada([outra, { id: "r", content: "" }], "r",
      { autor: "Erick Santos", texto: "📎 image.png", id: "4f2a9c1e" })).toBeNull();
  });

  it("não acha nada quando a citada sumiu (apagada ou fora da página)", () => {
    expect(acharCitada(msgs, "r", { autor: "Ana", texto: "outra coisa" })).toBeNull();
  });
});
