import { describe, expect, it } from "vitest";
import { LOOKS, gradeDoEstilo, grafoFfmpeg, filtroCss } from "@/lib/video/cor";

describe("looks de cor", () => {
  it("look por baixo, ajustes por cima; formato antigo continua valendo", () => {
    const g = gradeDoEstilo({ look: "dnia", saturacao: 1.2, sombras: { cor: "#112233", forca: 0.5 } });
    expect(g.contraste).toBe(LOOKS.dnia.grade.contraste);
    expect(g.saturacao).toBe(1.2);
    expect(g.sombras).toEqual({ cor: "#112233", forca: 0.5 });
    expect(gradeDoEstilo({ contraste: 1.05, saturacao: 0.86, vinheta: true }).vinheta).toBe(0.35);
    expect(gradeDoEstilo({ look: "inexistente", contraste: 9 }).contraste).toBe(1.5); // limita
    expect(filtroCss(gradeDoEstilo({}))).toBe("none");
  });

  it("o ffmpeg recebe a mesma ordem de camadas, e natural não mexe em nada", () => {
    expect(grafoFfmpeg(gradeDoEstilo({ look: "natural" }), "[b]", 1080, 1920, 30, "g")).toEqual({ filtros: [], saida: "[b]" });
    const { filtros, saida } = grafoFfmpeg(LOOKS["teal-laranja"].grade, "[b]", 1080, 1920, 30, "g");
    const txt = filtros.join(";");
    expect(txt.indexOf("eq=")).toBeLessThan(txt.indexOf("all_mode=softlight"));
    expect(txt.indexOf("all_mode=lighten")).toBeLessThan(txt.indexOf("all_mode=darken"));
    expect(txt).toContain("color=c=0x0F4C5C:s=1080x1920:r=30");
    expect(txt).toContain("vignette=");
    expect(saida).toMatch(/^\[g\d+\]$/);
  });
});
