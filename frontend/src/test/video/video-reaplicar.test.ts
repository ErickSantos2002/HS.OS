import { describe, expect, it } from "vitest";
import { aplicar, type Operacao } from "@/lib/video/operacoes";
import { reaplicar, type Pendente } from "@/lib/video/reaplicar";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { AGORA, rockV2 } from "./fixtures/video-rock";

// a pessoa mexe numa cópia; a Cora mexe na versão do serviço ao mesmo tempo
function editar(p: ReturnType<typeof rockV2>["p"], ops: Operacao[]) {
  const pend: Pendente[] = [];
  let atual = p;
  for (const op of ops) {
    const r = aplicar(atual, op, "rodrigo", AGORA);
    pend.push({ op, passo: r.passo.id, ...(r.criado ? { criado: r.criado } : {}) });
    atual = r.projeto;
  }
  return { local: atual, pend };
}

describe("reaplicar por cima da versão nova", () => {
  it("refaz os ajustes da pessoa, com os ids novos, depois do que a Cora fez", () => {
    const { p } = rockV2();
    const t = linhaDoTempo(p);
    const [p0, p1] = [t.pedacos[0].id, t.pedacos[1].id];
    // pessoa: põe uma tela de apoio, move ela e desfaz o movimento
    const { pend } = editar(p, [
      { tipo: "por_apoio", ancora: p0, deslocamento: 0.5, midia: "rock", de: 30, ate: 32 },
    ]);
    const criado = pend[0].criado!;
    const r1 = aplicar(aplicar(p, pend[0].op, "rodrigo", AGORA).projeto, { tipo: "mover", id: criado, ancora: p1, deslocamento: 0 }, "rodrigo", AGORA);
    pend.push({ op: { tipo: "mover", id: criado, ancora: p1, deslocamento: 0 }, passo: r1.passo.id });
    pend.push({ op: { tipo: "desfazer", passo: r1.passo.id }, passo: "hX" });
    // Cora, no serviço: deixa uma nota e cria outra tela de apoio (os ids que a pessoa usou já existem lá)
    let remoto = aplicar(p, { tipo: "nota", ancora: p0, deslocamento: 1, texto: "gancho" }, "cora", AGORA).projeto;
    remoto = aplicar(remoto, { tipo: "por_apoio", ancora: p1, deslocamento: 0, midia: "rock", de: 40, ate: 41 }, "cora", AGORA).projeto;

    const r = reaplicar(remoto, pend, "rodrigo", AGORA);
    expect(r.perdidas).toEqual([]);
    const ultimos = r.projeto.historico.slice(-5).map((h) => `${h.autor}:${h.operacao}`);
    expect(ultimos).toEqual(["cora:nota", "cora:por_apoio", "rodrigo:por_apoio", "rodrigo:mover", "rodrigo:desfazer"]);
    const novoApoio = r.pendentes[0].criado!;
    expect(novoApoio).not.toBe(criado); // o id antigo já era da tela da Cora
    expect(r.pendentes[1].op).toMatchObject({ id: novoApoio });
    expect(r.pendentes[2].op).toMatchObject({ passo: r.pendentes[1].passo });
    // o desfazer valeu: a tela da pessoa voltou para onde estava, a da Cora continua
    const linha = linhaDoTempo(r.projeto);
    expect(linha.apoios.find((a) => a.id === novoApoio)?.inicio).toBeCloseTo(t.pedacos[0].inicio + 0.5, 3);
    expect(linha.apoios.some((a) => a.criado_por === "cora")).toBe(true);
  });

  it("o ajuste que não cabe mais fica de fora, e quem depende dele também", () => {
    const { p } = rockV2();
    const alvo = linhaDoTempo(p).pedacos[2].id;
    const { pend } = editar(p, [
      { tipo: "aparar", pedaco: alvo, ate: p.conteudo.pedacos.find((x) => x.id === alvo)!.ate - 0.2 },
    ]);
    pend.push({ op: { tipo: "desfazer", passo: pend[0].passo }, passo: "hY" });
    pend.push({ op: { tipo: "trocar_preset", preset: "impacto" }, passo: "hZ" });
    const remoto = aplicar(p, { tipo: "remover", id: alvo }, "cora", AGORA).projeto; // a Cora tirou o pedaço
    const r = reaplicar(remoto, pend, "rodrigo", AGORA);
    expect(r.perdidas).toHaveLength(2);
    expect(r.perdidas[1].erro).toMatch(/não coube/);
    expect(r.projeto.conteudo.estilo.preset).toBe("impacto");
    expect(r.pendentes).toHaveLength(1);
  });
});
