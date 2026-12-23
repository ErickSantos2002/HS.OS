/**
 * O motor veio da dn.ia e trazia a marca deles ligada por padrão: o vídeo da H&S sairia com o logo de outra empresa
 * no canto, sem ninguém ter pedido (achado da revisão de 23/12/2026, #2801).
 */
import { describe, expect, it } from "vitest";
import { ORDEM_DOS_LOOKS } from "@/lib/video/cor";
import { ORDEM_DAS_RECEITAS, RECEITAS } from "@/lib/video/efeitos";
import { ORDEM_DOS_ESTILOS_DE_VIDEO } from "@/lib/video/estilos-de-video";
import { MODELOS_DE_MOTION } from "@/lib/video/motion";
import { montarLetreiroDeProduto, montarTelaDeProduto } from "@/lib/video/tela-de-produto";

const DE_FORA = /dn[\s.]*ia\b|dn\.os|dnia\.ai/i;

describe("nada da dn.ia aparece sozinho no vídeo", () => {
  it("o catálogo não oferece a identidade deles", () => {
    for (const id of [...ORDEM_DAS_RECEITAS, ...ORDEM_DOS_LOOKS, ...ORDEM_DOS_ESTILOS_DE_VIDEO]) expect(id).not.toMatch(/dnia/);
  });

  it("nenhum texto que já vem preenchido cita a marca deles", () => {
    const achados: string[] = [];
    for (const id of ORDEM_DAS_RECEITAS) {
      for (const [k, v] of Object.entries(RECEITAS[id].padrao ?? {})) if (typeof v === "string" && DE_FORA.test(v)) achados.push(`${id}.${k}: ${v}`);
    }
    for (const [id, m] of Object.entries(MODELOS_DE_MOTION)) {
      for (const c of m.campos) if (DE_FORA.test(String(c.valor))) achados.push(`${id}.${c.chave}: ${c.valor}`);
    }
    expect(achados).toEqual([]);
  });

  it("tela e letreiro de produto saem sem logo embutido, mesmo com logo: sim", () => {
    for (const logo of [undefined, true, "sim"]) {
      for (const montar of [montarTelaDeProduto, montarLetreiroDeProduto]) {
        const raiz = document.createElement("div");
        montar(raiz, { titulo: "Teste", logo } as never, { midias: {} } as never);
        expect(raiz.querySelector('img[src^="data:"]')).toBeNull();
      }
    }
  });
});
