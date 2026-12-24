/**
 * O Estúdio fica fora do pacote inicial (#2801): só quem abre a tela baixa. Um
 * `import` direto de um arquivo que todo mundo carrega traria a tela (e, na
 * entrega 3, o editor) para o primeiro acesso de quem nem usa vídeo.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, it } from "vitest";

const SRC = resolve(__dirname, "..");
const achar = (base: string) => ["", ".tsx", ".ts", "/index.ts", "/index.tsx"].map((x) => base + x).find((p) => existsSync(p) && statSync(p).isFile());

/** Tudo o que se chega por `import … from` a partir da entrada, sem seguir `import()` nem `import type`. */
function pacoteInicial(entrada: string): Set<string> {
  const vistos = new Set<string>(), fila = [entrada];
  while (fila.length) {
    const arq = fila.pop()!;
    if (vistos.has(arq)) continue;
    vistos.add(arq);
    if (!/\.tsx?$/.test(arq)) continue;
    for (const [, de] of readFileSync(arq, "utf8").matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)) {
      const alvo = de.startsWith("@/") ? achar(resolve(SRC, de.slice(2))) : de.startsWith(".") ? achar(resolve(dirname(arq), de)) : undefined;
      if (alvo) fila.push(alvo);
    }
  }
  return vistos;
}

it("a tela do Estúdio e o editor não entram no pacote inicial", () => {
  const nomes = [...pacoteInicial(resolve(SRC, "main.tsx"))].map((p) => p.slice(SRC.length + 1).replaceAll("\\", "/"));
  expect(nomes).toContain("pages/ChatPage.tsx"); // a varredura chega às telas de verdade
  expect(nomes.filter((n) => /^(pages\/(EstudioPage|EditorDeVideoPage)|components\/estudio\/|hooks\/use-(estudio\.|projeto-)|lib\/video\/(projeto|operacoes|efeitos|presets|novo-video|envio|exportar|aviso-de|vigia-de))/.test(n))).toEqual([]);
});

it("quem só abre a lista não baixa o editor", () => {
  const nomes = [...pacoteInicial(resolve(SRC, "pages/EstudioPage.tsx"))].map((p) => p.slice(SRC.length + 1).replaceAll("\\", "/"));
  expect(nomes).toContain("components/estudio/VideosDoEstudio.tsx");
  expect(nomes.filter((n) => /^(components\/estudio\/editor\/|lib\/video\/(projeto|operacoes|efeitos|presets|motion)\.)/.test(n))).toEqual([]);
});
