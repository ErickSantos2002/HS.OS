// Legenda da identidade (29/11): a B e a D só pintam a palavra-chave; trocar para elas marca uma por frase.
import { describe, expect, it } from "vitest";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { aplicar } from "@/lib/video/operacoes";
import { conferenciaAutomatica } from "@/lib/video/roteiro-visual";
import type { Projeto } from "@/lib/video/projeto";
import { AGORA, rockV2 } from "./fixtures/video-rock";

const op = (p: Projeto, o: Parameters<typeof aplicar>[1]) => aplicar(p, o, "rodrigo", AGORA);
const chaves = (p: Projeto) => linhaDoTempo(p).legenda.filter((w) => w.destaque).length;

describe("legenda da identidade da dn.ia e a palavra-chave", () => {
  it("trocar para a B num vídeo sem palavra-chave marca uma por frase; a troca seguinte não marca de novo", () => {
    const p = rockV2().p;
    expect(chaves(p)).toBe(0);
    const r = op(p, { tipo: "trocar_preset", preset: "dnia-b" });
    const n = chaves(r.projeto);
    expect(n).toBeGreaterThan(0);
    expect(r.projeto.historico.at(-1)?.resumo).toMatch(/marcou \d+ palavras?-chave/);
    const r2 = op(r.projeto, { tipo: "trocar_preset", preset: "dnia-d" });
    expect(chaves(r2.projeto)).toBe(n);
    expect(r2.projeto.historico.at(-1)?.resumo).not.toMatch(/marcou/);
  });

  it("outra legenda não marca nada; com palavra já marcada, a B respeita a escolha", () => {
    expect(chaves(op(rockV2().p, { tipo: "trocar_preset", preset: "limpa" }).projeto)).toBe(0);
    const p = rockV2().p;
    const w = linhaDoTempo(p).legenda[3];
    const marcado = op(p, { tipo: "corrigir_legenda", midia: w.midia, de: w.de_midia, destaque: true }).projeto;
    expect(chaves(op(marcado, { tipo: "trocar_preset", preset: "dnia-b" }).projeto)).toBe(1);
  });

  it("a conferência avisa a legenda da identidade sem palavra-chave", () => {
    const p = rockV2().p;
    const aviso = (pr: Projeto, preset: string) => conferenciaAutomatica(linhaDoTempo(pr), null, null, { legenda: { preset } }).avisos.some((a) => a.includes("sem palavra-chave"));
    expect(aviso(p, "dnia-b")).toBe(true);
    expect(aviso(p, "limpa")).toBe(false);
    expect(aviso(op(p, { tipo: "trocar_preset", preset: "dnia-b" }).projeto, "dnia-b")).toBe(false);
  });
});

describe("efeito sem deslocamento (30/11, a Abertura dn.ia DAY sumiu da lista)", () => {
  it("começa no início do trecho e o projeto continua abrindo", async () => {
    const { lerProjeto } = await import("@/lib/video/projeto");
    const p = rockV2().p;
    const ancora = linhaDoTempo(p).pedacos[0].id;
    const r = aplicar(p, { tipo: "efeito", ancora, duracao: 3, receita: "motion", parametros: {} } as unknown as Parameters<typeof aplicar>[1], "agente", AGORA);
    const e = r.projeto.conteudo.efeitos.at(-1)!;
    expect(e.deslocamento).toBe(0);
    expect(() => lerProjeto(JSON.parse(JSON.stringify(r.projeto)))).not.toThrow();
  });
});
