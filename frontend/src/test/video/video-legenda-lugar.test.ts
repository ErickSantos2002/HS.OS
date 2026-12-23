import { describe, expect, it } from "vitest";
import { novoProjeto } from "@/lib/video/projeto";
import { aplicarVarias } from "@/lib/video/operacoes";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { blocosMovidos, montarBlocos, palavraDoLugar } from "@/lib/video/legenda";

const palavras = ["um", "dois", "tres", "quatro", "cinco", "seis"].map((texto, i) => ({ texto, de: i * 0.5, ate: i * 0.5 + 0.4 }));
function projeto() {
  let p = novoProjeto({ id: "x", nome: "Teste", midias: [{ id: "m1", arquivo: "a.mp4", tipo: "video", duracao: 4, largura: 1080, altura: 1920, transcricao: palavras }] });
  p = aplicarVarias(p, [{ tipo: "montar", cenas: [{ nome: "c", pedacos: [{ midia: "m1", de: 0, ate: 3.2 }] }] }], "t").at(-1)!.projeto;
  return p;
}

describe("lugar de blocos da legenda", () => {
  it("um bloco ganha lugar próprio e o resto fica no lugar da legenda toda", () => {
    const p = aplicarVarias(projeto(), [{ tipo: "posicao_da_legenda", blocos: [{ midia: "m1", de: 1.5, x: 0.5, y: 0.2 }] }], "rodrigo").at(-1)!.projeto;
    const leg = linhaDoTempo(p).legenda;
    expect(leg.find((w) => w.texto === "quatro")?.pos).toEqual({ x: 0.5, y: 0.2 });
    expect(leg.filter((w) => w.pos)).toHaveLength(1);
    expect(p.historico.at(-1)?.resumo).toContain("um bloco");
  });
  it("sem x/y volta ao lugar da legenda toda, e desfazer funciona", () => {
    const p1 = aplicarVarias(projeto(), [{ tipo: "posicao_da_legenda", blocos: [{ midia: "m1", de: 0, x: 0.4, y: 0.3 }] }], "r").at(-1)!.projeto;
    const p2 = aplicarVarias(p1, [{ tipo: "posicao_da_legenda", blocos: [{ midia: "m1", de: 0 }] }], "r").at(-1)!.projeto;
    expect(p2.conteudo.correcoes).toHaveLength(0);
    const p3 = aplicarVarias(p1, [{ tipo: "desfazer", passo: p1.historico.at(-1)!.id }], "r").at(-1)!.projeto;
    expect(linhaDoTempo(p3).legenda.some((w) => w.pos)).toBe(false);
  });
  it("vários blocos arrastados juntos andam o mesmo tanto, cada um do seu lugar", () => {
    const p = aplicarVarias(projeto(), [{ tipo: "posicao_da_legenda", blocos: [{ midia: "m1", de: 0, x: 0.5, y: 0.3 }] }], "r").at(-1)!.projeto;
    const blocos = montarBlocos(linhaDoTempo(p).legenda, 2);
    const movidos = blocosMovidos(blocos.slice(0, 2), { x: 0.5, y: 0.69 }, 0, -0.1);
    expect(movidos.map((b) => b.y)).toEqual([0.2, 0.59]);
    expect(palavraDoLugar(blocos[0]).texto).toBe("um");
  });
});
