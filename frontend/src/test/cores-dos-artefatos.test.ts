import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateDesignSystemYaml } from "@/lib/design-system-yaml";

const ler = (p: string) => readFileSync(`${process.cwd()}/src/${p}`, "utf8");
const cores = (t: string) => [...new Set(t.match(/#[0-9a-f]{6}\b/gi)?.map((c) => c.toLowerCase()) ?? [])];

/**
 * O visual mudou em 22/12/2026, mas o texto que vai aos agentes seguiu pedindo
 * o azul e o fundo preto do produto de origem: a tela era da H&S e a página que
 * o agente fazia, não. Cor em texto não passa pelo tailwind, então nada acusava.
 */
describe("cores pedidas aos agentes", () => {
  const ds = cores(ler("design-system/tokens/colors.css"));
  const instrucao = /ARTIFACT_SYSTEM_PROMPT = `([\s\S]*?)inline\)`;/.exec(ler("lib/chat-sender.ts"))![1];

  it.each([["instrução de artefato", instrucao], ["YAML exportado", generateDesignSystemYaml()]])(
    "%s só usa cor do Design System", (_nome, texto) => {
      const usadas = cores(texto).filter((c) => c !== "#ffffff");
      expect(usadas.length).toBeGreaterThan(4);
      expect(usadas.filter((c) => !ds.includes(c))).toEqual([]);
    });
});
