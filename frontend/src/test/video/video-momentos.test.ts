import { describe, expect, it } from "vitest";
import { frasesDaFala, momentosDaFala } from "@/lib/video/momentos";
import type { LinhaDoTempo, PalavraNoTempo } from "@/lib/video/linha-do-tempo";

// fala de teste: cada palavra 0,3 s, pausa de 1 s entre as frases
function linha(frases: string[]): LinhaDoTempo {
  const legenda: PalavraNoTempo[] = [];
  let t = 0;
  for (const f of frases) {
    for (const w of f.split(" ")) { legenda.push({ midia: "m1", de_midia: t, ate_midia: t + 0.3, inicio: t, fim: t + 0.3, texto: w, pedaco: "p1", corrigida: false, destaque: false }); t += 0.3; }
    t += 1;
  }
  return { duracao: t, cenas: [{ id: "c1", nome: "Gancho", estado: "ok", inicio: 0, fim: t }], pedacos: [], apoios: [], efeitos: [], notas: [], sons: [], legenda } as LinhaDoTempo;
}

describe("momentos fortes da fala", () => {
  const l = linha([
    "87% dos projetos de IA fracassam.",
    "Eu sou o Rodrigo, fundador da dn.ia.",
    "Todo mundo começa comprando ferramenta.",
    "Mas o problema não é a IA, é o processo.",
    "São três erros que eu vejo sempre.",
    "Primeiro: automatizar sem dono.",
    "Você já pensou quanto tempo perde nisso?",
    "Comenta IA aqui que eu te mando o guia.",
  ]);
  const m = momentosDaFala(l, ["dn.ia"]);
  const tipos = m.map((x) => x.tipo);

  it("frases quebram na pontuação", () => {
    expect(frasesDaFala(l.legenda)).toHaveLength(8);
  });
  it("acha gancho, número, apresentação, virada, lista, pergunta e chamada, em ordem de tempo", () => {
    for (const t of ["gancho", "numero", "apresentacao", "virada", "lista", "pergunta", "chamada"]) expect(tipos).toContain(t);
    expect(m.map((x) => x.de)).toEqual([...m.map((x) => x.de)].sort((a, b) => a - b));
    expect(m.find((x) => x.tipo === "numero")?.gatilho).toBe("87%");
    expect(m.find((x) => x.tipo === "virada")?.funcao).toBe("virada");
    expect(m.find((x) => x.tipo === "chamada")?.recursos[0]).toMatch(/comente/);
  });
  it("a mesma frase pode servir a mais de uma função (a Cora escolhe uma)", () => {
    expect(m.filter((x) => x.de === 0).map((x) => x.tipo).sort()).toEqual(["erro", "gancho", "numero"]); // "fracassam" também é alerta
  });
  it("o mesmo tipo não se repete em menos de 4 s", () => {
    const dois = momentosDaFala(linha(["Foram 10 vídeos.", "E 20 horas."]));
    expect(dois.filter((x) => x.tipo === "numero")).toHaveLength(1);
  });
});
