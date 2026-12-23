import { describe, expect, it, vi } from "vitest";
import { criarCamadaDeEfeitos, RECEITAS } from "@/lib/video/efeitos";

describe("efeito que vai entrar (prévia firme)", () => {
  it("é montado antes, escondido, e fica escondido até a hora dele", () => {
    vi.useFakeTimers();
    const id = Object.keys(RECEITAS).find((k) => RECEITAS[k].camada === "sobre" && RECEITAS[k].montar && !RECEITAS[k].inteira)!;
    const raiz = document.createElement("div");
    document.body.appendChild(raiz);
    const montar = vi.spyOn(RECEITAS[id], "montar");
    const camada = criarCamadaDeEfeitos(raiz, [{ id: "e1", receita: id, inicio: 1, fim: 3, parametros: {} }, { id: "e2", receita: id, inicio: 6, fim: 8, parametros: {} }], 1, { duracaoVideo: 10, inicioJanela: 0 });
    camada.desenhar(0); // parado no começo: os dois ainda vão entrar
    expect(montar).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(montar).toHaveBeenCalledTimes(2); // um por vez, os dois montados antes da hora
    expect(camada.visiveis()).toEqual([]);
    camada.desenhar(1.5); // na hora: aparece sem montar de novo
    expect(montar).toHaveBeenCalledTimes(2);
    expect(camada.visiveis().map((x) => x.id)).toEqual(["e1"]);
    camada.destruir(); montar.mockRestore(); vi.useRealTimers();
  });
});
