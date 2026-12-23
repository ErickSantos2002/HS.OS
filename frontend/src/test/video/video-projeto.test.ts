import { describe, expect, it } from "vitest";
import { lerProjeto } from "@/lib/video/projeto";
import { aplicar, aplicarVarias, filaDeRefazer } from "@/lib/video/operacoes";
import type { Projeto } from "@/lib/video/projeto";
import { estiloDoPedaco, linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { AGORA, MONTAGEM, ids, rockBruto, rockV2 } from "./fixtures/video-rock";

describe("projeto de vídeo — o Rock refeito pelas operações", () => {
  it("chega à V2 aprovada: 42,6 s, 8 cenas, as duas cenas de apoio no lugar", () => {
    const { p } = rockV2();
    const t = linhaDoTempo(p);
    expect(t.duracao).toBeCloseTo(42.58, 2);
    expect(t.cenas.map((c) => c.nome)).toEqual(["Gancho", "Apresenta o Rock", "A pergunta", "Vai até o CRM", "O que achou", "Gaps, roteiro e script", "Sênior 24 por 7", "Convite"]);
    expect(t.apoios.map((a) => [a.inicio, a.de])).toEqual([[2.6, 33.5], [29.81, 36.4]]);
    expect(t.pedacos.find((x) => x.de === 78.25)?.enquadramento.zoom).toBe(1.12);
    expect(lerProjeto(JSON.parse(JSON.stringify(p)))).toEqual(p); // ida e volta pelo banco
  });

  it("apagar a fala divide o pedaço e tira a palavra da legenda", () => {
    const { p } = rockV2();
    expect(p.conteudo.pedacos.filter((x) => x.de >= 40 && x.ate <= 46).map((x) => [x.de, x.ate])).toEqual([[40.05, 41.95], [44.1, 45.8]]);
    const legenda = linhaDoTempo(p).legenda.map((w) => w.texto).join(" ");
    expect(legenda).not.toContain("Fulana");
    expect(legenda.startsWith("A inteligência artificial que eu criei")).toBe(true);
    expect(legenda).toContain("clica aqui embaixo");
    expect(p.historico[1].resumo).toContain("Fulana");
  });

  it("o histórico guarda quem fez o quê", () => {
    const { p, notaId } = rockV2();
    expect(p.historico.map((h) => `${h.autor}:${h.operacao}`)).toEqual([
      "cora:montar", "cora:apagar_fala", "cora:por_apoio", "rodrigo:nota", "cora:por_apoio", "cora:resolver_nota", "cora:enquadrar",
    ]);
    expect(p.conteudo.notas.find((n) => n.id === notaId)).toMatchObject({ autor: "rodrigo", estado: "resolvida", resolvida_por: "cora" });
  });
});

describe("desfazer e refazer", () => {
  it("qualquer um desfaz o passo de outro; desfazer o desfazer refaz", () => {
    const { p, apoioId, passoDoApoio } = rockV2();
    const desfeito = aplicar(p, { tipo: "desfazer", passo: passoDoApoio }, "rodrigo", AGORA);
    expect(desfeito.projeto.conteudo.apoios.some((a) => a.id === apoioId)).toBe(false);
    expect(desfeito.projeto.historico.find((h) => h.id === passoDoApoio)?.desfeito).toBe(true);
    const refeito = aplicar(desfeito.projeto, { tipo: "desfazer", passo: desfeito.passo.id }, "cora", AGORA);
    expect(refeito.projeto.conteudo.apoios.some((a) => a.id === apoioId)).toBe(true);
    expect(refeito.projeto.historico.find((h) => h.id === passoDoApoio)?.desfeito).toBe(false);
    expect(refeito.passo.resumo).toMatch(/^refez/);
  });

  it("refazer volta vários passos, na ordem, e uma mudança nova zera a fila", () => {
    // o mesmo que o botão do editor faz (use-projeto-de-video)
    const desfazer = (x: Projeto) => { const h = [...x.historico].reverse().find((y) => !y.desfeito && y.operacao !== "desfazer")!; return aplicar(x, { tipo: "desfazer", passo: h.id }, "rodrigo", AGORA).projeto; };
    const refazer = (x: Projeto) => { const h = filaDeRefazer(x.historico).at(-1)!; return aplicar(x, { tipo: "desfazer", passo: h.id }, "rodrigo", AGORA).projeto; };
    const { p } = rockV2();
    const foto = JSON.stringify(p.conteudo);
    let x = desfazer(desfazer(desfazer(p)));
    expect(filaDeRefazer(x.historico)).toHaveLength(3);
    x = refazer(x);
    expect(filaDeRefazer(x.historico)).toHaveLength(2);
    x = refazer(refazer(x));
    expect(filaDeRefazer(x.historico)).toHaveLength(0);
    expect(JSON.stringify(x.conteudo)).toBe(foto);
    // desfaz, refaz um, desfaz de novo: a fila continua certa
    x = refazer(desfazer(desfazer(x)));
    expect(filaDeRefazer(x.historico)).toHaveLength(1);
    x = refazer(x);
    expect(JSON.stringify(x.conteudo)).toBe(foto);
    // mudança nova depois de desfazer: não há mais o que refazer
    const novo = aplicar(desfazer(x), { tipo: "remover", id: x.conteudo.apoios[0].id }, "rodrigo", AGORA).projeto;
    expect(filaDeRefazer(novo.historico)).toHaveLength(0);
  });

  it("refazer fora de ordem não apaga o que foi refeito depois (o mesmo item)", () => {
    const { p } = rockV2();
    const estilo = (v: number) => ({ tipo: "aplicar_estilo" as const, alcance: { tipo: "projeto" as const }, propriedades: { legenda: { tamanho: v } } });
    let x = aplicar(p, estilo(50), "rodrigo", AGORA).projeto;
    const pA = x.historico.at(-1)!.id;
    x = aplicar(x, estilo(60), "cora", AGORA).projeto;
    const pB = x.historico.at(-1)!.id;
    x = aplicar(x, { tipo: "desfazer", passo: pB }, "rodrigo", AGORA).projeto; const dB = x.historico.at(-1)!.id;
    x = aplicar(x, { tipo: "desfazer", passo: pA }, "rodrigo", AGORA).projeto; const dA = x.historico.at(-1)!.id;
    // na ordem certa (o último desfeito primeiro) refaz tudo
    const certo = aplicar(aplicar(x, { tipo: "desfazer", passo: dA }, "rodrigo", AGORA).projeto, { tipo: "desfazer", passo: dB }, "rodrigo", AGORA).projeto;
    expect(JSON.stringify(certo.conteudo.estilo.mudancas.map((m) => m.propriedades))).toContain("60");
    // fora de ordem: refazer o B antes do A (e depois o A apagaria o B) — recusa e diz qual passo atrapalha
    expect(() => aplicar(x, { tipo: "desfazer", passo: dB }, "rodrigo", AGORA)).toThrow(/mexeu no mesmo item/);
  });

  it("recusa desfazer quando um passo posterior mexeu no mesmo item, e diz qual", () => {
    const { p, apoioId, passoDoApoio } = rockV2();
    const tirado = aplicar(p, { tipo: "remover", id: apoioId }, "rodrigo", AGORA).projeto;
    expect(() => aplicar(tirado, { tipo: "desfazer", passo: passoDoApoio }, "cora", AGORA)).toThrow(/passo 8/);
  });

  it("o projeto original nunca muda (cada operação devolve um novo)", () => {
    const bruto = rockBruto();
    const antes = JSON.stringify(bruto);
    aplicar(bruto, MONTAGEM, "cora", AGORA);
    expect(JSON.stringify(bruto)).toBe(antes);
  });
});

describe("estilo com alcance", () => {
  it("'aplicar em todas as legendas' passa por cima do ajuste feito num pedaço só", () => {
    const { p } = rockV2();
    const rock = ids(p, "Apresenta o Rock")[0];
    const [r1, r2] = aplicarVarias(p, [
      { tipo: "aplicar_estilo", alcance: { tipo: "pedaco", id: rock }, propriedades: { legenda: { tamanho: 70, cor: "#fff" } } },
      { tipo: "aplicar_estilo", alcance: { tipo: "projeto" }, propriedades: { legenda: { tamanho: 84 } } },
    ], "rodrigo", AGORA);
    expect(estiloDoPedaco(r1.projeto, rock).propriedades.legenda).toEqual({ tamanho: 70, cor: "#fff" });
    expect(estiloDoPedaco(r2.projeto, rock).propriedades.legenda).toEqual({ tamanho: 84, cor: "#fff" });
    expect(estiloDoPedaco(r2.projeto, ids(p, "Convite")[0]).propriedades.legenda).toEqual({ tamanho: 84 });
  });

  it("trocar o preset mantém as mudanças da pessoa", () => {
    const { p } = rockV2();
    const [, r] = aplicarVarias(p, [
      { tipo: "aplicar_estilo", alcance: { tipo: "projeto" }, propriedades: { audio: { ruido: true } } },
      { tipo: "trocar_preset", preset: "editorial" },
    ], "rodrigo", AGORA);
    expect(r.projeto.conteudo.estilo.preset).toBe("editorial");
    expect(estiloDoPedaco(r.projeto, ids(p, "Gancho")[0]).propriedades.audio).toEqual({ ruido: true });
  });
});

describe("montagem", () => {
  it("reordenar a cena leva os pedaços dela junto", () => {
    const { p } = rockV2();
    const convite = p.conteudo.cenas.find((c) => c.nome === "Convite")!;
    const r = aplicar(p, { tipo: "reordenar_cena", cena: convite.id, posicao: 0 }, "rodrigo", AGORA);
    const t = linhaDoTempo(r.projeto);
    expect(t.cenas[0].nome).toBe("Convite");
    expect(t.pedacos.slice(0, 2).map((x) => x.de)).toEqual([62.45, 78.25]);
    expect(t.duracao).toBeCloseTo(42.58, 2);
  });

  it("dividir leva junto o que estava preso depois do corte", () => {
    const { p, apoioId } = rockV2();
    const gancho = ids(p, "Gancho")[0];
    const r = aplicar(p, { tipo: "dividir", pedaco: gancho, em: 2 }, "rodrigo", AGORA);
    const apoio = r.projeto.conteudo.apoios.find((a) => a.id === apoioId)!;
    expect(apoio.ancora).toBe(r.criado);
    expect(apoio.deslocamento).toBeCloseTo(0.6, 3);
    expect(linhaDoTempo(r.projeto).apoios[0].inicio).toBe(2.6); // continua no mesmo instante
  });

  it("corrigir a legenda troca só o texto; texto vazio esconde a palavra", () => {
    const { p } = rockV2();
    const antes = linhaDoTempo(p).legenda;
    const w = antes.find((x) => x.texto === "Rock,")!;
    const [r1, r2] = aplicarVarias(p, [
      { tipo: "corrigir_legenda", midia: "rock", de: w.de_midia, texto: "Rock" },
      { tipo: "corrigir_legenda", midia: "rock", de: antes[0].de_midia, texto: "" },
    ], "rodrigo", AGORA);
    expect(linhaDoTempo(r1.projeto).legenda.find((x) => x.de_midia === w.de_midia)).toMatchObject({ texto: "Rock", corrigida: true, inicio: w.inicio });
    expect(linhaDoTempo(r2.projeto).legenda).toHaveLength(antes.length - 1);
    expect(linhaDoTempo(r2.projeto).duracao).toBe(linhaDoTempo(p).duracao); // o áudio não muda
    const r3 = aplicar(r1.projeto, { tipo: "corrigir_legenda", midia: "rock", de: w.de_midia, destaque: true }, "cora", AGORA);
    expect(linhaDoTempo(r3.projeto).legenda.find((x) => x.de_midia === w.de_midia)).toMatchObject({ texto: "Rock", destaque: true });
  });
});

describe("mover", () => {
  it("arrastar a tela de apoio para outro ponto muda a âncora e o instante", () => {
    const { p, apoioId } = rockV2();
    const destino = ids(p, "Apresenta o Rock")[0];
    const r = aplicar(p, { tipo: "mover", id: apoioId, ancora: destino, deslocamento: 1 }, "rodrigo", AGORA);
    const t = linhaDoTempo(r.projeto);
    expect(t.apoios.find((a) => a.id === apoioId)?.inicio).toBeCloseTo(t.pedacos.find((x) => x.id === destino)!.inicio + 1, 3);
    expect(r.passo.resumo).toContain(apoioId);
  });
});

describe("volume", () => {
  it("silencia a faixa de voz inteira ou um pedaço, chega ao plano de som e desfaz", async () => {
    const { planoDeRender } = await import("@/lib/video/plano-de-render");
    const { p } = rockV2();
    const um = p.conteudo.pedacos[2].id;
    const r1 = aplicar(p, { tipo: "volume", alvo: um, volume: 0 }, "rodrigo", AGORA);
    expect(r1.projeto.conteudo.pedacos[2].volume).toBe(0);
    expect(r1.passo.resumo).toBe(`silenciou o pedaço ${um}`);
    const r2 = aplicar(p, { tipo: "volume", alvo: "voz", volume: 0 }, "rodrigo", AGORA);
    expect(r2.projeto.conteudo.pedacos.every((x) => x.volume === 0)).toBe(true);
    expect(planoDeRender(r2.projeto, "final").som.every((s) => s.volume === 0)).toBe(true);
    const r3 = aplicar(r2.projeto, { tipo: "desfazer", passo: r2.passo.id }, "rodrigo", AGORA);
    expect(r3.projeto.conteudo.pedacos.every((x) => x.volume === undefined)).toBe(true);
    expect(() => aplicar(p, { tipo: "volume", alvo: "musica", volume: 0 }, "rodrigo", AGORA)).toThrow(/não tem música/);
  });
});

describe("leitura e coerência", () => {
  it("recusa projeto com apoio preso a um pedaço que não existe", () => {
    const { p } = rockV2();
    const quebrado = JSON.parse(JSON.stringify(p));
    quebrado.conteudo.apoios[0].ancora = "p999";
    expect(() => lerProjeto(quebrado)).toThrow(/âncora p999/);
  });

  it("recusa trecho que passa do fim da mídia", () => {
    const p = aplicar(rockBruto(), MONTAGEM, "cora", AGORA).projeto;
    expect(() => aplicar(p, { tipo: "aparar", pedaco: p.conteudo.pedacos[0].id, ate: 90 }, "cora", AGORA)).toThrow(/passa do fim/);
  });

  it("toda mudança precisa de autor e de efeito", () => {
    const p = aplicar(rockBruto(), MONTAGEM, "cora", AGORA).projeto;
    expect(() => aplicar(p, { tipo: "trocar_preset", preset: "moderno" }, "", AGORA)).toThrow(/autor/);
    expect(() => aplicar(p, { tipo: "trocar_preset", preset: "moderno" }, "cora", AGORA)).toThrow(/não mudou nada/);
  });
});
