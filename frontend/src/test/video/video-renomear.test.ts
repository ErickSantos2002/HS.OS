import { describe, expect, it } from "vitest";
import { novoProjeto } from "@/lib/video/projeto";
import { aplicarVarias } from "@/lib/video/operacoes";

describe("renomear o vídeo", () => {
  const p0 = novoProjeto({ id: "x", nome: "IMG_3075", midias: [{ id: "m1", arquivo: "IMG_3075.MOV", tipo: "video", duracao: 10, largura: 1080, altura: 1920 }] });
  it("troca o nome, limpa espaços e fica no histórico", () => {
    const r = aplicarVarias(p0, [{ tipo: "renomear", nome: "  Erros   com IA " }], "rodrigo").at(-1)!;
    expect(r.projeto.nome).toBe("Erros com IA");
    expect(r.projeto.historico.at(-1)?.resumo).toContain('para "Erros com IA"');
  });
  it("desfazer volta o nome antigo", () => {
    const r = aplicarVarias(p0, [{ tipo: "renomear", nome: "Erros com IA" }], "cora").at(-1)!;
    const passo = r.projeto.historico.at(-1)!.id;
    const d = aplicarVarias(r.projeto, [{ tipo: "desfazer", passo }], "rodrigo").at(-1)!;
    expect(d.projeto.nome).toBe("IMG_3075");
  });
  it("nome vazio não passa", () => {
    expect(() => aplicarVarias(p0, [{ tipo: "renomear", nome: "  " }], "rodrigo")).toThrow();
  });
});
