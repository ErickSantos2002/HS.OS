/**
 * O motor veio da dn.ia com a marca deles por dentro: cor, letra, logo, nomes dos agentes e exemplos de venda. O que
 * chega à pessoa, ao vídeo ou à Cora tem de ser da H&S (entrega 4, #2801). Ids internos que ficaram estão em
 * docs/claude/rebrand.md; nome antigo de item abre projeto antigo, mas não aparece em lista nenhuma.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { comMarca } from "@/lib/video/cenas-prontas";
import { LOOKS, ORDEM_DOS_LOOKS } from "@/lib/video/cor";
import { ORDEM_DAS_RECEITAS, RECEITAS } from "@/lib/video/efeitos";
import { catalogoParaAgentes, ESTILOS_DE_VIDEO, ORDEM_DOS_ESTILOS_DE_VIDEO } from "@/lib/video/estilos-de-video";
import { AGENTES, montarMarcaHs, montarOrganograma } from "@/lib/video/identidade-hs";
import { AZUL, LOGO_BRANCO, LOGO_COR } from "@/lib/video/marca-hs";
import { montarMotion } from "@/lib/video/motion";
import { aplicar } from "@/lib/video/operacoes";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { ORDEM_DOS_PRESETS, PRESETS, presetEfetivo } from "@/lib/video/presets";
import { rockV2 } from "./video/fixtures/video-rock";

const DE_FORA = /dn[\s.]*ia\b|dn\.(os|estudio|docs|slides)|dnia|\bminds?\b|(?<!\p{L})(Lia|Rock|Milo|Kira|Sigma|Malu|Tuca|Rodrigo|Maya|ID360)(?!\p{L})|#3D61FF|#8FA6FF/iu;
/** Id que ficou de propósito (rebrand.md): trocar quebraria projeto salvo, e a pessoa não vê. */
const IDS = /"(dnos-escuro|dnos-claro|chat_dnos|apresentacao_mind|entregas-minds|mind[12]?)"|entregas-minds|chat_dnos|apresentacao_mind|dnos-(escuro|claro|\*)/g;
const limpo = (s: string) => s.replace(IDS, "");

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? arquivos(join(dir, f)) : [join(dir, f)]));
}

describe("marca da H&S no Estúdio", () => {
  it("o catálogo inteiro que a Cora recebe não fala da dn.ia nem dos agentes deles", () => {
    const linhas = JSON.stringify(catalogoParaAgentes(), null, 1).split("\n");
    expect(linhas.length).toBeGreaterThan(500);
    expect(linhas.filter((l) => DE_FORA.test(limpo(l)))).toEqual([]);
  });

  it("os valores que já vêm preenchidos num efeito também não", () => {
    expect(Object.entries(RECEITAS).filter(([, r]) => DE_FORA.test(limpo(JSON.stringify([r.nome, r.padrao, r.campos])))).map(([id]) => id)).toEqual([]);
  });

  it("nenhum arquivo do vídeo guarda o azul deles, com cor escrita de qualquer jeito", () => {
    const achados = arquivos(join(__dirname, "../lib/video")).filter((f) => !f.includes("catalogo") && /#3D61FF|#8FA6FF|61, ?97, ?255/i.test(readFileSync(f, "utf8")));
    expect(achados).toEqual([]);
  });

  it("os itens da H&S vêm primeiro, e o nome antigo abre o mesmo item sem aparecer", () => {
    expect([ORDEM_DOS_PRESETS[0], ORDEM_DAS_RECEITAS[0], ORDEM_DOS_ESTILOS_DE_VIDEO[0], ORDEM_DOS_LOOKS[1]]).toEqual(["hs-b", "fundo-hs", "hs-reels", "hs"]);
    for (const [itens, antigo, novo] of [[PRESETS, "dnia-b", "hs-b"], [RECEITAS, "marca-dnia", "marca-hs"], [ESTILOS_DE_VIDEO, "dnia-reels", "hs-reels"], [LOOKS, "dnia", "hs"]] as [Record<string, unknown>, string, string][]) {
      expect(itens[antigo]).toBe(itens[novo]);
      expect(Object.keys(itens)).not.toContain(antigo);
    }
  });

  it("projeto salvo com a legenda de nome antigo abre e desenha com a letra nova", () => {
    const { p } = rockV2();
    const antigo = aplicar(p, { tipo: "trocar_preset", preset: "dnia-b" } as never, "eu").projeto;
    expect(presetEfetivo("dnia-b", {}).legenda.fonte.familia).toBe("Plus Jakarta Sans");
    expect(linhaDoTempo(antigo).duracao).toBe(linhaDoTempo(p).duracao);
  });

  it("o logo é o branco no escuro e o colorido no claro", () => {
    for (const [versao, logo] of [["escura", LOGO_BRANCO], ["light", LOGO_COR]]) {
      const raiz = document.createElement("div");
      montarMarcaHs(raiz, { versao });
      expect(raiz.querySelector("img")?.src).toBe(logo);
    }
  });

  it("o agente aparece pela inicial, na cor dele, sem imagem de ninguém", () => {
    const raiz = document.createElement("div");
    montarOrganograma(raiz, { time: "Ana > Nina, Bruno | Nina > Cora" }, { midias: {} });
    expect(raiz.querySelector("img")).toBeNull();
    for (const t of ["NNina", "CCora", AGENTES.cora.funcao]) expect(raiz.textContent).toContain(t); // a inicial e, embaixo, o nome
  });

  it("animação sem kit sai com a letra e a cor da casa", () => {
    expect(comMarca({ accent: "#000000", fontFamily: "x" }, {}, {})).toEqual({ accent: AZUL, fontFamily: "Plus Jakarta Sans" });
    const raiz = document.createElement("div");
    document.body.appendChild(raiz);
    montarMotion(raiz, { modelo: "numero" }, 1);
    expect(raiz.querySelector("iframe")?.srcdoc).toContain('window.KIT={"fonte":"Plus Jakarta Sans","cor":""}');
    raiz.remove();
  });
});
