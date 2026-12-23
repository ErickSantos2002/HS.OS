import { describe, expect, it } from "vitest";
import { aplicar } from "@/lib/video/operacoes";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { expressaoDeZoom, parametrosEfetivos, zoomDosEfeitos } from "@/lib/video/efeitos";
import { planoDeRender } from "@/lib/video/plano-de-render";
import { AGORA, rockV2 } from "./fixtures/video-rock";

describe("efeitos de motion", () => {
  it("cena animada: trocar um campo não apaga os outros (29/10); substituir a lista só quando pedido", () => {
    const { p } = rockV2();
    const p0 = linhaDoTempo(p).pedacos[1];
    const campos = [{ chave: "foto", tipo: "midia", valor: "m5" }, { chave: "voce", tipo: "texto", valor: "Você decide." }, { chave: "ela", tipo: "texto", valor: "Ela faz." }];
    const r = aplicar(p, { tipo: "efeito", ancora: p0.id, deslocamento: 0, duracao: 2, receita: "motion", parametros: { codigo: "<p>x</p>", campos_motion: campos } }, "cora", AGORA);
    const id = r.criado!;
    const r2 = aplicar(r.projeto, { tipo: "ajustar_efeito", id, parametros: { campos_motion: [{ chave: "foto", valor: "m3" }, { chave: "ela", valor: null }, { chave: "nova", tipo: "texto", valor: "x" }] } }, "cora", AGORA);
    const cm = r2.projeto.conteudo.efeitos.find((x) => x.id === id)!.parametros.campos_motion as { chave: string; valor: string; tipo?: string }[];
    expect(cm.map((c) => c.chave)).toEqual(["foto", "voce", "nova"]);
    expect(cm[0]).toMatchObject({ chave: "foto", tipo: "midia", valor: "m3" });
    expect(cm[1].valor).toBe("Você decide.");
    const r3 = aplicar(r2.projeto, { tipo: "ajustar_efeito", id, parametros: { campos_motion: [{ chave: "so", valor: "1" }], campos_motion_substituir: true } }, "cora", AGORA);
    const e3 = r3.projeto.conteudo.efeitos.find((x) => x.id === id)!;
    expect((e3.parametros.campos_motion as { chave: string }[]).map((c) => c.chave)).toEqual(["so"]);
    expect("campos_motion_substituir" in e3.parametros).toBe(false);
  });

  it("põe, ajusta e tira um efeito; receita desconhecida é recusada com a lista", () => {
    const { p } = rockV2();
    const p0 = linhaDoTempo(p).pedacos[1];
    const r = aplicar(p, { tipo: "efeito", ancora: p0.id, deslocamento: 0.5, duracao: 3, receita: "numero", parametros: { valor: 1240 } }, "cora", AGORA);
    const id = r.criado!;
    const r2 = aplicar(r.projeto, { tipo: "ajustar_efeito", id, duracao: 2.2, parametros: { rotulo: "VENDAS", valor: null } }, "rodrigo", AGORA);
    const e = r2.projeto.conteudo.efeitos.find((x) => x.id === id)!;
    expect(e.duracao).toBe(2.2);
    expect(e.parametros).toEqual({ rotulo: "VENDAS" });
    expect(parametrosEfetivos("numero", e.parametros).valor).toBe(1240); // tirado = volta ao padrão
    expect(() => aplicar(p, { tipo: "efeito", ancora: p0.id, deslocamento: 0, duracao: 1, receita: "explosao" }, "cora", AGORA)).toThrow(/titulo-abertura/);
  });

  it("barra de progresso vale o vídeo inteiro; zoom de impacto é igual na prévia e no motor", () => {
    const { p } = rockV2();
    const t = linhaDoTempo(p);
    let q = aplicar(p, { tipo: "efeito", ancora: t.pedacos[3].id, deslocamento: 0, duracao: 1, receita: "progresso" }, "cora", AGORA).projeto;
    q = aplicar(q, { tipo: "efeito", ancora: t.pedacos[0].id, deslocamento: 1, duracao: 0.8, receita: "zoom-impacto", parametros: { forca: 0.2 } }, "cora", AGORA).projeto;
    const linha = linhaDoTempo(q);
    const barra = linha.efeitos.find((e) => e.receita === "progresso")!;
    expect([barra.inicio, barra.fim]).toEqual([0, linha.duracao]);
    const zoom = linha.efeitos.filter((e) => e.receita === "zoom-impacto");
    expect(zoomDosEfeitos(zoom, zoom[0].inicio + 0.4)).toBeCloseTo(1.2, 3); // pico no meio
    expect(zoomDosEfeitos(zoom, zoom[0].fim + 0.1)).toBe(1);
    expect(expressaoDeZoom(zoom)).toMatch(/^\(\(1\+if\(between\(t,/);
    expect(planoDeRender(q, "final").linha.efeitos).toHaveLength(2);
  });

  it("zoom seco pula de uma vez, fica e volta seco (05/10)", () => {
    const { p } = rockV2();
    const t = linhaDoTempo(p);
    const q = aplicar(p, { tipo: "efeito", ancora: t.pedacos[0].id, deslocamento: 1, duracao: 2, receita: "zoom-seco", parametros: { forca: 0.3 } }, "cora", AGORA).projeto;
    const zoom = linhaDoTempo(q).efeitos.filter((e) => e.receita === "zoom-seco");
    const a = zoom[0].inicio;
    expect(zoomDosEfeitos(zoom, a - 0.01)).toBe(1);
    expect(zoomDosEfeitos(zoom, a + 0.01)).toBeCloseTo(1.3, 5); // já entra inteiro, sem subir
    expect(zoomDosEfeitos(zoom, a + 1.9)).toBeCloseTo(1.3, 5);
    expect(zoomDosEfeitos(zoom, zoom[0].fim)).toBe(1);
    expect(expressaoDeZoom(zoom)).toBe(`((1+0.300*gte(t,${a.toFixed(3)})*lt(t,${zoom[0].fim.toFixed(3)})))`);
  });
});

describe("transições", () => {
  it("valida o tipo, 'corte' tira a transição, e o plano marca a entrada no corte", () => {
    const { p } = rockV2();
    const ps = linhaDoTempo(p).pedacos;
    const q = aplicar(p, { tipo: "transicao", pedaco: ps[2].id, transicao: { tipo: "esmaecer", duracao: 0 } }, "cora", AGORA).projeto;
    expect(q.conteudo.pedacos.find((x) => x.id === ps[2].id)?.transicao).toEqual({ tipo: "esmaecer", duracao: 0.4 });
    const ent = planoDeRender(q, "final").imagem.find((t) => t.entrada);
    expect(ent?.entrada).toMatchObject({ tipo: "esmaecer", xfade: "fade" });
    expect(ent!.inicio).toBeCloseTo(ps[2].inicio, 3);
    const sem = aplicar(q, { tipo: "transicao", pedaco: ps[2].id, transicao: { tipo: "corte", duracao: 0 } }, "cora", AGORA).projeto;
    expect(sem.conteudo.pedacos.find((x) => x.id === ps[2].id)?.transicao).toBeUndefined();
    expect(() => aplicar(p, { tipo: "transicao", pedaco: ps[2].id, transicao: { tipo: "explodir", duracao: 1 } }, "cora", AGORA)).toThrow(/esmaecer/);
  });
});

describe("fonte escolhida à mão (05/10)", () => {
  it("legenda aceita a fonte pelo nome e efeitos com texto ganham o campo Fonte", async () => {
    const { presetEfetivo, FONTES_LIVRES } = await import("@/lib/video/presets");
    const { estiloDoPedaco } = await import("@/lib/video/linha-do-tempo");
    const { RECEITAS } = await import("@/lib/video/efeitos");
    const { p } = rockV2();
    let q = aplicar(p, { tipo: "trocar_preset", preset: "editorial" }, "cora", AGORA).projeto;
    q = aplicar(q, { tipo: "aplicar_estilo", alcance: { tipo: "projeto" }, propriedades: { legenda: { fonte: "playfair" } } } as never, "cora", AGORA).projeto;
    const e = estiloDoPedaco(q, q.conteudo.pedacos[0].id);
    const leg = presetEfetivo(e.preset, e.propriedades).legenda;
    expect(leg.fonte.familia).toBe("Playfair Display");
    expect(leg.fonte_destaque?.italico).toBe(true); // o editorial usa itálico na palavra-chave
    expect(() => aplicar(p, { tipo: "aplicar_estilo", alcance: { tipo: "projeto" }, propriedades: { legenda: { fonte: "comic" } } } as never, "cora", AGORA)).toThrow(/Não conheço a fonte/);
    expect(RECEITAS["titulo-abertura"].campos.some((c) => c.chave === "fonte")).toBe(true);
    expect(RECEITAS["zoom-seco"].campos.some((c) => c.chave === "fonte")).toBe(false);
    expect(FONTES_LIVRES.find((f) => f.id === "playfair")?.italico?.arquivo).toBe("PlayfairDisplay-Italic.ttf");
  });
});

describe("chamada final com logo (06/10)", () => {
  it("tem logo em imagem, cor de cada parte, tamanho do botão e vários destaques", async () => {
    const { RECEITAS } = await import("@/lib/video/efeitos");
    const r = RECEITAS.cta;
    const chaves = r.campos.map((c) => c.chave);
    for (const k of ["midia", "tamanho_logo", "cor", "cor_destaque", "cor_botao", "cor_texto_botao", "tamanho_botao", "fonte"]) expect(chaves).toContain(k);
    const raiz = document.createElement("div");
    r.montar!(raiz, { ...r.padrao, titulo: "Implemente IA na sua operação hoje", destaque: "IA, hoje", cor_botao: "#E41A11", tamanho_botao: 1.4 }, 1, { duracaoVideo: 10 } as never);
    const spans = [...raiz.querySelectorAll("span")].map((x) => x.textContent);
    expect(spans).toEqual(["IA", "hoje"]);
    const botao = [...raiz.querySelectorAll("div")].find((d) => d.textContent === r.padrao.subtitulo)!;
    expect(botao.style.background).toMatch(/228, 26, 17|e41a11/i);
    expect(botao.style.fontSize).toBe("75.6px");
  });
});
