import { describe, expect, it } from "vitest";
import { revisarMontagem, type SinaisDoTrecho } from "@/lib/video/revisao";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { aplicar } from "@/lib/video/operacoes";
import { novoProjeto, type Palavra } from "@/lib/video/projeto";

// casos reais de 05/10, com os sinais medidos no vídeo (simplificados)
const fala: Palavra[] = [
  { de: 510.08, ate: 511.08, texto: "A" }, { de: 511.08, ate: 511.74, texto: "produtividade" }, { de: 511.74, ate: 512.52, texto: "individual," },
  { de: 513.92, ate: 514.62, texto: "produtividade" }, { de: 514.62, ate: 515.18, texto: "individual" }, { de: 515.18, ate: 515.5, texto: "é" },
  { de: 515.5, ate: 515.72, texto: "a" }, { de: 515.72, ate: 516, texto: "pessoa" }, { de: 516, ate: 516.5, texto: "fazendo" },
];
function projeto(pedacos: { de: number; ate: number }[], transcricao = fala) {
  let p = novoProjeto({ id: "r", nome: "r", midias: [{ id: "m1", arquivo: "a.mov", tipo: "video", duracao: 600, transcricao }] });
  p = aplicar(p, { tipo: "montar", cenas: [{ nome: "a", pedacos: pedacos.map((x) => ({ midia: "m1", ...x })) }] }, "t").projeto;
  return p;
}
// som: fala em -28 dB onde há palavra, pigarro (-24) em 513,0–513,3, o resto em -42; rosto de frente com 2 olhos
function sinais(de: number, ate: number, extra: (t: number) => Partial<{ db: number; rosto: boolean; olhos: number }> = () => ({})): SinaisDoTrecho {
  const som = [], rosto = [];
  for (let t = de; t < ate; t = Math.round((t + 0.1) * 100) / 100) {
    const falando = fala.some((w) => t >= w.de && t <= Math.min(w.ate, w.de + 0.4)); // a voz dura o tamanho da palavra, não o esticado do Whisper
    som.push({ t, db: extra(t).db ?? (t >= 513 && t < 513.3 ? -24 : falando ? -28 : -42) });
  }
  for (let t = de; t < ate; t = Math.round((t + 0.2) * 100) / 100) rosto.push({ t, rosto: extra(t).rosto ?? true, olhos: extra(t).olhos ?? 2, perfil: false });
  return { midia: "m1", de, ate, som, rosto };
}

describe("revisor da montagem (05/10)", () => {
  it("aponta o pigarro entre as duas tentativas e não acusa a fala", () => {
    const p = projeto([{ de: 510.08, ate: 516.5 }]);
    const pts = revisarMontagem(linhaDoTempo(p), { m1: fala }, [sinais(510, 516.6)], { m1: -41 });
    const pig = pts.filter((x) => x.tipo === "som_sem_fala");
    expect(pig).toHaveLength(1);
    expect(pig[0].de).toBeLessThanOrEqual(513);
    expect(pig[0].ate).toBeGreaterThanOrEqual(513.3);
    expect(pig[0].sugestao).toMatch(/apagar_fala/);
  });

  it("depois do corte certo (começando na tentativa boa), não sobra nada", () => {
    const p = projeto([{ de: 513.9, ate: 516.5 }]);
    expect(revisarMontagem(linhaDoTempo(p), { m1: fala }, [sinais(513.6, 516.8)], { m1: -41 })).toEqual([]);
  });

  it("rosto que vira e olhos fechados sem fala na ponta do trecho (a careta depois do erro)", () => {
    const p = projeto([{ de: 513.9, ate: 517.8 }]);
    const s = sinais(513.6, 518, (t) => (t >= 517.4 ? { rosto: false } : t >= 516.8 ? { olhos: 0 } : {}));
    const tipos = revisarMontagem(linhaDoTempo(p), { m1: fala }, [s], { m1: -41 }).map((x) => x.tipo);
    expect(tipos).toContain("rosto_virou");
    expect(tipos).toContain("olhos_fechados");
  });

  it("palavra esticada e corte no meio de palavra; pedaços colados do mesmo vídeo não contam como corte", () => {
    const engolida: Palavra[] = [{ de: 510, ate: 510.5, texto: "A" }, { de: 512.46, ate: 515.4, texto: "é" }, { de: 515.5, ate: 516, texto: "pessoa" }, { de: 516, ate: 516.5, texto: "fazendo" }];
    const p = projeto([{ de: 510, ate: 515.8 }, { de: 515.8, ate: 516.6 }], engolida);
    const pts = revisarMontagem(linhaDoTempo(p), { m1: engolida }, [], { m1: -41 });
    expect(pts.map((x) => x.tipo)).toEqual(["palavra_esticada"]);
    const q = projeto([{ de: 510, ate: 515.8 }, { de: 520, ate: 521 }], engolida);
    expect(revisarMontagem(linhaDoTempo(q), { m1: engolida }, [], { m1: -41 }).map((x) => x.tipo)).toContain("corte_no_meio");
  });
});
