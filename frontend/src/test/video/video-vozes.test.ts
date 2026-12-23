import { describe, expect, it } from "vitest";
import { aplicar } from "@/lib/video/operacoes";
import { lerProjeto } from "@/lib/video/projeto";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { coresDasPessoas, montarBlocos } from "@/lib/video/legenda";
import { AGORA, rockV2 } from "./fixtures/video-rock";

// 17/10: quem fala (vozes cadastradas no dn.estudio)
describe("quem fala", () => {
  it("o serviço grava quem fala na mídia; cada palavra e cada frase da legenda sabem de quem são", () => {
    const { p } = rockV2();
    const linha0 = linhaDoTempo(p);
    const mid = linha0.pedacos[0].midia;
    const ws = linha0.legenda.filter((w) => w.midia === mid);
    const meio = ws[Math.floor(ws.length / 2)].de_midia;
    const r = aplicar(p, { tipo: "falantes_da_midia", midia: mid, falantes: [{ de: 0, ate: meio, pessoa: "Rodrigo" }, { de: meio, ate: 9999, pessoa: "Kaw" }] }, "estudio", AGORA);
    expect(r.passo.resumo).toContain("Rodrigo, Kaw");
    expect(lerProjeto(JSON.parse(JSON.stringify(r.projeto))).midias.find((x) => x.id === mid)?.falantes).toHaveLength(2);
    const linha = linhaDoTempo(r.projeto);
    const daMidia = linha.legenda.filter((w) => w.midia === mid);
    expect(daMidia[0].pessoa).toBe("Rodrigo");
    expect(daMidia[daMidia.length - 1].pessoa).toBe("Kaw");
    // a troca de pessoa quebra o bloco: nenhuma frase mistura as duas
    const blocos = montarBlocos(linha.legenda, 8);
    for (const b of blocos) expect(new Set(b.palavras.map((w) => w.pessoa ?? "")).size).toBe(1);
    expect(blocos.some((b) => b.pessoa === "Kaw")).toBe(true);
    // 1ª pessoa que fala fica com a cor do estilo; a 2ª, com a primeira cor da lista
    const cores = coresDasPessoas(blocos, "#FFFFFF");
    expect(cores.get("Rodrigo")).toBe("#FFFFFF");
    expect(cores.get("Kaw")).toBe("#FFD43B");
  });

  it("corrigir quem fala num trecho mantém o resto de quem estava", () => {
    const { p } = rockV2();
    const mid = p.midias[0].id;
    let x = aplicar(p, { tipo: "falantes_da_midia", midia: mid, falantes: [{ de: 0, ate: 30, pessoa: "voz 1" }] }, "estudio", AGORA).projeto;
    const r = aplicar(x, { tipo: "corrigir_falante", midia: mid, de: 10, ate: 20, pessoa: "Carlos" }, "rodrigo", AGORA);
    x = r.projeto;
    expect(x.midias[0].falantes).toEqual([{ de: 0, ate: 10, pessoa: "voz 1" }, { de: 10, ate: 20, pessoa: "Carlos" }, { de: 20, ate: 30, pessoa: "voz 1" }]);
    expect(r.passo.resumo).toContain("Carlos");
  });
});
