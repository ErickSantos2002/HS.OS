/**
 * O motor de vídeo veio de um pacote de fora (#2801), e o recorte feito à mão saiu
 * com 26 arquivos a menos. Aqui, toda importação de `src/lib/video` tem de achar
 * um arquivo, e pacote de fora tem de estar no package.json.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "..");
const RAIZ = join(SRC, "lib/video");
const arquivos = existsSync(RAIZ)
  ? (readdirSync(RAIZ, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => join(RAIZ, f))
  : [];
/** Lido pela árvore do TypeScript: o catálogo tem exemplos de código em texto, e importação só de tipo some no build. */
function importacoes(arq: string): string[] {
  const fonte = ts.createSourceFile(arq, readFileSync(arq, "utf8"), ts.ScriptTarget.Latest, false);
  const de: string[] = [];
  const ver = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) && !n.importClause?.isTypeOnly) de.push((n.moduleSpecifier as ts.StringLiteral).text);
    else if (ts.isExportDeclaration(n) && n.moduleSpecifier && !n.isTypeOnly) de.push((n.moduleSpecifier as ts.StringLiteral).text);
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(n.arguments[0])) de.push(n.arguments[0].text);
    ts.forEachChild(n, ver);
  };
  ver(fonte);
  return de;
}
const acha = (alvo: string) =>
  ["", ".ts", ".tsx", ".json", "/index.ts", "/index.tsx"].some((f) => existsSync(alvo + f) && statSync(alvo + f).isFile());

describe("importações do motor de vídeo", () => {
  it("há motor para conferir", () => expect(arquivos.length).toBeGreaterThan(500));

  it("todas levam a algum lugar", () => {
    const pkg = JSON.parse(readFileSync(resolve(SRC, "../package.json"), "utf8"));
    const pacotes = new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }));
    const perdidas: string[] = [];
    for (const arq of arquivos) {
      for (const de of importacoes(arq)) {
        const ok = de.startsWith(".") ? acha(resolve(dirname(arq), de))
          : de.startsWith("@/") ? acha(join(SRC, de.slice(2)))
          : pacotes.has(de.startsWith("@") ? de.split("/").slice(0, 2).join("/") : de.split("/")[0]);
        if (!ok) perdidas.push(`${arq.slice(SRC.length + 1)} → ${de}`);
      }
    }
    expect(perdidas).toEqual([]);
  }, 60_000); // lê ~600 arquivos: com a suíte inteira ao lado, passa dos 20 s
});
