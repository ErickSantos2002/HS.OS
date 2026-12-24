/**
 * Nada da dn.ia aparece no editor até a entrega 4 trazer a marca da H&S (#2801). O motor é deles: o risco é a pessoa
 * abrir uma lista e escolher o logo ou a cor de outra empresa sem saber.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOOKS, ORDEM_DOS_LOOKS } from "@/lib/video/cor";
import { ORDEM_DAS_RECEITAS, RECEITAS } from "@/lib/video/efeitos";
import { ESTILOS_DE_EDICAO, ORDEM_DOS_ESTILOS_DE_EDICAO } from "@/lib/video/estilos-de-edicao";
import { ORDEM_DOS_PRESETS, PRESETS } from "@/lib/video/presets";
import { SONS_DE_EFEITO } from "@/lib/video/sons";
import { ORDEM_DAS_TRANSICOES, TRANSICOES } from "@/lib/video/transicoes";

const DE_FORA = /dn[\s.]*ia\b|dn\.(os|estudio|docs|slides)|\bdnia|\bminds?\b/i;
const EDITOR = join(__dirname, "../components/estudio/editor");
/** Os textos de um item, com o caminho até cada um (`campos.2.rotulo`). Função não é texto. */
function textos(v: unknown, onde: string): [string, string][] {
  if (typeof v === "string") return [[onde, v]];
  if (!v || typeof v !== "object") return [];
  return Object.entries(v).flatMap(([k, x]) => textos(x, `${onde}.${k}`));
}

describe("o que o editor oferece", () => {
  it.each([
    ["legendas", ORDEM_DOS_PRESETS, PRESETS], ["efeitos", ORDEM_DAS_RECEITAS, RECEITAS], ["cores", ORDEM_DOS_LOOKS, LOOKS],
    ["edição", ORDEM_DOS_ESTILOS_DE_EDICAO, ESTILOS_DE_EDICAO], ["transições", ORDEM_DAS_TRANSICOES, TRANSICOES], ["sons", Object.keys(SONS_DE_EFEITO), SONS_DE_EFEITO],
  ] as [string, string[], Record<string, unknown>][])("%s: nenhum item fala da marca de outra empresa", (_nome, ordem, itens) => {
    expect(ordem.length).toBeGreaterThan(3);
    const achados = ordem.flatMap((id) => textos(itens[id], id)).filter(([onde, t]) => (onde.endsWith(".id") ? /dnia/ : DE_FORA).test(t));
    expect(achados).toEqual([]);
  });

  it("nem os textos da tela", () => {
    const achados = readdirSync(EDITOR).flatMap((f) => readFileSync(join(EDITOR, f), "utf8")
      .replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "").split("\n").filter((l) => DE_FORA.test(l)).map((l) => `${f}: ${l.trim().slice(0, 90)}`));
    expect(achados).toEqual([]);
  });

  it("o que abre fora do editor (menu, lista, janela) também é escuro", () => {
    const claros = readdirSync(EDITOR).flatMap((f) => [...readFileSync(join(EDITOR, f), "utf8").matchAll(/<(?:Select|Popover|DropdownMenu|Dialog|AlertDialog|Tooltip)Content\b[^\n]*/g)]
      .filter((m) => !m[0].includes("ESCURO")).map((m) => `${f}: ${m[0].slice(0, 80)}`));
    expect(claros).toEqual([]);
  });
});
