import { describe, expect, it } from "vitest";
import { centroForaDoRosto, comRostos, noQuadro, rostoNaMidia } from "@/lib/video/rosto";
import { aplicar } from "@/lib/video/operacoes";
import { lerProjeto } from "@/lib/video/projeto";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { montarBlocos, AREA_SEGURA } from "@/lib/video/legenda";
import { AGORA, rockV2 } from "./fixtures/video-rock";

// 15/10: legenda que não cobre o rosto (ideia do Creator Studio, reescrita)
describe("onde está o rosto", () => {
  const m = { rostos: [[1.25, 0.3, 0.25, 0.4, 0.22], [1.75, 0.32, 0.26, 0.4, 0.22], [5.25, 0.1, 0.1, 0.2, 0.1]] };

  it("pega a amostra mais perto, até 0,6 s", () => {
    expect(rostoNaMidia(m, 1.6)).toEqual({ x: 0.32, y: 0.26, w: 0.4, h: 0.22 });
    expect(rostoNaMidia(m, 3.5)).toBeNull();
    expect(rostoNaMidia({}, 1)).toBeNull();
  });

  it("vídeo em pé no formato em pé, sem zoom: a caixa não muda", () => {
    const c = noQuadro({ x: 0.3, y: 0.25, w: 0.4, h: 0.2 }, { largura: 1080, altura: 1920 }, { largura: 1080, altura: 1920 }, { foco_x: 0.5, foco_y: 0.5 });
    expect(c.x).toBeCloseTo(0.3); expect(c.y).toBeCloseTo(0.25); expect(c.w).toBeCloseTo(0.4); expect(c.h).toBeCloseTo(0.2);
  });

  it("vídeo deitado cortado para em pé: o rosto no centro fica no centro e cresce na largura", () => {
    const c = noQuadro({ x: 0.45, y: 0.3, w: 0.1, h: 0.2 }, { largura: 1920, altura: 1080 }, { largura: 1080, altura: 1920 }, { foco_x: 0.5, foco_y: 0.5 });
    expect(c.x + c.w / 2).toBeCloseTo(0.5); expect(c.w).toBeCloseTo(0.1 * (1920 * 1920 / 1080) / 1080); expect(c.y).toBeCloseTo(0.3);
  });

  it("zoom 2 no centro: a caixa dobra em volta do centro", () => {
    const c = noQuadro({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }, { largura: 1080, altura: 1920 }, { largura: 1080, altura: 1920 }, { foco_x: 0.5, foco_y: 0.5 }, 2);
    expect(c.x).toBeCloseTo(0.3); expect(c.w).toBeCloseTo(0.4);
  });

  it("legenda em cima da boca desce para baixo do queixo", () => {
    const rosto = { x: 0.25, y: 0.3, w: 0.5, h: 0.3 }; // olhos ao queixo: 0,366 a 0,618
    const c = centroForaDoRosto({ topo: 0.5, altura: 0.08, esquerda: 0.1, direita: 0.9 }, rosto, AREA_SEGURA)!;
    expect(c - 0.04).toBeGreaterThanOrEqual(0.618);
    expect(c + 0.04).toBeLessThanOrEqual(AREA_SEGURA.baixo);
  });

  it("rosto embaixo (sem espaço abaixo): a legenda sobe para cima da cabeça", () => {
    const rosto = { x: 0.25, y: 0.45, w: 0.5, h: 0.28 };
    const c = centroForaDoRosto({ topo: 0.6, altura: 0.08, esquerda: 0.1, direita: 0.9 }, rosto, AREA_SEGURA)!;
    expect(c + 0.04).toBeLessThanOrEqual(0.45 - 0.28 * 0.3);
    expect(c - 0.04).toBeGreaterThanOrEqual(AREA_SEGURA.topo);
  });

  it("legenda que já está livre (ou do lado) não se mexe", () => {
    const rosto = { x: 0.3, y: 0.2, w: 0.4, h: 0.2 };
    expect(centroForaDoRosto({ topo: 0.65, altura: 0.08, esquerda: 0.1, direita: 0.9 }, rosto, AREA_SEGURA)).toBeNull();
    expect(centroForaDoRosto({ topo: 0.3, altura: 0.08, esquerda: 0.75, direita: 0.95 }, rosto, AREA_SEGURA)).toBeNull();
  });

  it("celular girado 90°: a medição corrige largura e altura da mídia antiga", () => {
    const { p } = rockV2();
    const mid = p.midias[0].id;
    const r = aplicar(p, { tipo: "rostos_da_midia", midia: mid, rostos: [], largura: 2160, altura: 3840 }, "estudio", AGORA);
    expect(r.projeto.midias[0]).toMatchObject({ largura: 2160, altura: 3840, rostos: [] });
    expect(r.passo.resumo).toContain("não achou rosto");
  });

  it("o serviço grava a trilha na mídia e cada bloco da legenda leva o rosto do tempo dele", () => {
    const { p } = rockV2();
    const mid = linhaDoTempo(p).pedacos[0].midia;
    const trilha = Array.from({ length: 400 }, (_, i) => [i * 0.5 + 0.25, 0.3, 0.2, 0.4, 0.22]);
    const r = aplicar(p, { tipo: "rostos_da_midia", midia: mid, rostos: trilha }, "estudio", AGORA);
    expect(r.passo.resumo).toContain("rosto");
    expect(lerProjeto(JSON.parse(JSON.stringify(r.projeto))).midias.find((x) => x.id === mid)?.rostos).toHaveLength(400);
    const linha = linhaDoTempo(r.projeto);
    const blocos = comRostos(montarBlocos(linha.legenda, 4), r.projeto, linha);
    const doVideo = blocos.filter((b) => b.palavras[0].midia === mid);
    expect(doVideo.length).toBeGreaterThan(0);
    expect(doVideo.every((b) => b.rosto && b.rosto.h > 0)).toBe(true);
  });

  it("holofote e apagão: a linha do tempo diz onde está o rosto quando o efeito começa (15/10)", () => {
    const { p } = rockV2();
    const ped = linhaDoTempo(p).pedacos[0];
    const trilha = Array.from({ length: 400 }, (_, i) => [i * 0.5 + 0.25, 0.3, 0.2, 0.4, 0.22]);
    const r1 = aplicar(p, { tipo: "rostos_da_midia", midia: ped.midia, rostos: trilha }, "estudio", AGORA);
    const r2 = aplicar(r1.projeto, { tipo: "efeito", ancora: ped.id, deslocamento: 0.5, duracao: 2, receita: "holofote", parametros: { titulo: "FOCO" } }, "cora", AGORA);
    const e = linhaDoTempo(r2.projeto).efeitos.find((x) => x.receita === "holofote")!;
    const rosto = (e.parametros as { rosto?: { y: number; h: number } }).rosto;
    expect(rosto).toBeTruthy();
    expect(rosto!.h).toBeGreaterThan(0);
    // o que a pessoa (ou o agente) gravou continua sem o rosto: ele é calculado na hora
    expect((r2.projeto.conteudo.efeitos.find((x) => x.receita === "holofote")!.parametros as Record<string, unknown>).rosto).toBeUndefined();
  });

  it("congelar e antes e depois pedem o quadro parado ao motor (15/10)", async () => {
    const { RECEITAS, ORDEM_DAS_RECEITAS } = await import("@/lib/video/efeitos");
    expect(RECEITAS.congelar.quadroParado).toBe("editado");
    expect(RECEITAS["antes-depois"].quadroParado).toBe("bruto");
    expect(RECEITAS.congelar.fixo && RECEITAS["antes-depois"].fixo).toBe(true);
    for (const id of ["holofote", "apagao", "congelar", "antes-depois"]) expect(ORDEM_DAS_RECEITAS).toContain(id);
  });

  it("efeitos de texto e cartão recebem o rosto para desviar; seta e círculo não (15/10)", async () => {
    const { precisaDoRosto } = await import("@/lib/video/efeitos");
    for (const id of ["checklist", "numero", "titulo-abertura", "caixa-pergunta", "holofote"]) expect(precisaDoRosto(id)).toBe(true);
    for (const id of ["seta", "circulo", "flash", "moldura", "progresso"]) expect(precisaDoRosto(id)).toBe(false);
  });

  it("parede de palavras, tela de fundo e parede de capas nascem atrás da pessoa (15/10)", async () => {
    const { vaiAtras } = await import("@/lib/video/efeitos");
    for (const receita of ["parede-palavras", "tela-de-fundo", "parede-capas"]) {
      expect(vaiAtras({ receita, parametros: {} })).toBe(true);
      expect(vaiAtras({ receita, parametros: { atras_da_pessoa: "nao" } })).toBe(false);
    }
    expect(vaiAtras({ receita: "checklist", parametros: {} })).toBe(false);
  });

  it("órbita vai nas duas camadas, cada uma com a sua metade; sem recorte, tudo na frente (15/10)", async () => {
    const { dividirPorCamada, usaPessoaRecortada } = await import("@/lib/video/efeitos");
    const efs = [{ id: "o", receita: "orbita", parametros: {} }, { id: "p", receita: "parede-palavras", parametros: {} }, { id: "c", receita: "checklist", parametros: {} }];
    const com = dividirPorCamada(efs, true);
    expect(com.atras.map((x) => `${x.id}:${(x.parametros as Record<string, unknown>)._camada ?? "-"}`)).toEqual(["o:atras", "p:-"]);
    expect(com.frente.map((x) => `${x.id}:${(x.parametros as Record<string, unknown>)._camada ?? "-"}`)).toEqual(["o:frente", "c:-"]);
    expect(dividirPorCamada(efs, false)).toEqual({ atras: [], frente: efs });
    expect(usaPessoaRecortada({ receita: "adesivo-congelado", parametros: {} })).toBe(true);
    expect(usaPessoaRecortada({ receita: "clone", parametros: {} })).toBe(true);
    expect(usaPessoaRecortada({ receita: "celular-3d", parametros: {} })).toBe(false);
  });
});
