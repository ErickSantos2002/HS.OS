/**
 * Os tokens do Design System da H&S são cópia fiel do oficial (09/12/2026).
 *
 * Editar um token aqui foi como a casa chegou a quatro azuis diferentes: cada
 * sistema "ajustou um pouquinho". Mudança de token acontece no design system
 * oficial e desce por nova cópia, com o SHA-256 novo no ORIGEM.md.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = resolve(__dirname, "../design-system");
const origem = readFileSync(resolve(DIR, "ORIGEM.md"), "utf8");
const linhas = [...origem.matchAll(/^\| `([^`]+)` \| `([0-9a-f]{64})` \|$/gm)];

describe("design system", () => {
  it("o ORIGEM.md registra os sete arquivos", () => {
    expect(linhas.map((l) => l[1]).sort()).toEqual([
      "styles.css", "tokens/base.css", "tokens/colors.css", "tokens/motion.css",
      "tokens/shape.css", "tokens/spacing.css", "tokens/typography.css",
    ]);
  });

  it("os arquivos do design system batem com o ORIGEM.md", () => {
    for (const [, arquivo, registrado] of linhas) {
      const calculado = createHash("sha256").update(readFileSync(resolve(DIR, arquivo))).digest("hex");
      expect(calculado, arquivo).toBe(registrado);
    }
  });
});
