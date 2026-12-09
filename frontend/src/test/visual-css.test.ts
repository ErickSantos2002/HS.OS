/**
 * Defeitos achados na revisão final da Fase 0 do visual (09/12/2026).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "..");
const ler = (p: string) => readFileSync(resolve(SRC, p), "utf8");
const css = ler("index.css");

function corpo(seletor: string): string {
  const i = css.indexOf(`${seletor} {`);
  expect(i, seletor).toBeGreaterThanOrEqual(0);
  return css.slice(i, css.indexOf("}", i));
}

describe("visual — revisão da Fase 0", () => {
  // --accent virou superfície clara (DS); degradê primary→accent com texto
  // branco deixava o "Atualizar agora" do toast de versão nova ilegível.
  it("nenhum degradê termina em --accent com texto por cima", () => {
    for (const p of ["components/ui/sonner.tsx", "components/AppSidebar.tsx", "pages/ResultsPage.tsx"]) {
      expect(ler(p), p).not.toMatch(/to-accent|hsl\(var\(--accent\)\)\)/);
    }
  });

  // O base.css do DS (cópia fiel, não se edita) sublinha e pinta todo a:hover,
  // e vence utilitária simples — a sidebar inteira sublinhava no hover.
  it("o app neutraliza o a:hover global do DS", () => {
    expect(css).toMatch(/a:hover\s*\{\s*color:\s*inherit;\s*text-decoration:\s*inherit;/);
  });

  // Única diferença visual entre agente trabalhando e parado na lista.
  it("indicador de agente trabalhando continua animando", () => {
    const c = corpo("  .agent-list-indicator-working");
    const nome = c.match(/animation:\s*([a-z-]+)\s/)?.[1];
    expect(nome).toBeTruthy();
    expect(nome).not.toBe("none");
    expect(css).toContain(`@keyframes ${nome}`);
  });
});
