/**
 * Gera `estudio-video/lib/` a partir de `frontend/src/lib/video` (#2801).
 *
 * O motor da VPS e a tela usam o mesmo código. O script original da dn.ia
 * (`build-video-lib.mjs`) não veio no pacote; este foi refeito a partir do que os
 * arquivos gerados mostram, e conferido por `comparar-motores.mjs`.
 *
 * Rodar em `frontend/`: `npm run motor:empacotar`, e commitar `estudio-video/lib/`.
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const FRENTE = resolve(AQUI, "../../frontend");
const LIB = resolve(AQUI, "../lib");
// O esbuild e as bibliotecas do motor são as do front: uma versão só para os dois.
const { build } = await import(pathToFileURL(createRequire(join(FRENTE, "package.json")).resolve("esbuild")).href)
  .then((m) => m.default ?? m);

const AVISO = "// GERADO por estudio-video/scripts/empacotar-motor.mjs a partir de frontend/src/lib/video — não editar à mão.";
const COMUM = {
  absWorkingDir: FRENTE, // os comentários de origem saem relativos, iguais em qualquer máquina
  bundle: true, write: false, logLevel: "warning", legalComments: "inline",
  jsx: "automatic", tsconfig: join(FRENTE, "tsconfig.app.json"),
  define: { "process.env.NODE_ENV": '"production"' },
  banner: { js: AVISO },
};

/** O motor em Node só planeja; quem desenha as cenas prontas é a página das camadas. O original faz o
 *  mesmo (deixou a marca `vazio:carregadores` no arquivo); sem isto o `video.mjs` vai de 3 para 10 MB. */
const semCarregadores = { name: "sem-carregadores", setup(b) {
  b.onResolve({ filter: /^\.\/carregadores$/ }, () => ({ path: "carregadores", namespace: "vazio" }));
  b.onLoad({ filter: /.*/, namespace: "vazio" }, () => ({ contents: "export const CARREGADORES = {};" }));
} };

/** O esquema da ferramenta, para a API montar o da Cora (`backend/app/routers/mcp_estudio.py`) sem Node. */
export async function esquemaDaFerramenta() {
  const { DESCRICAO, parametros } = await import("../ferramenta.mjs");
  return `${JSON.stringify({ descricao: DESCRICAO, parametros }, null, 1)}\n`;
}
export const ESQUEMA = resolve(AQUI, "../../backend/app/estudio/ferramenta.json");

/** Devolve o texto dos dois arquivos, sem gravar. */
export async function empacotar() {
  const [video, camadas] = await Promise.all([
    build({ ...COMUM, entryPoints: ["src/lib/video/motor-entrada.ts"], format: "esm", platform: "node", target: "node20",
      plugins: [semCarregadores] }),
    build({ ...COMUM, entryPoints: ["src/lib/video/camadas-entrada.ts"], format: "iife", globalName: "DnosVideo",
      platform: "browser", target: "es2022", minifyWhitespace: true }),
  ]);
  return { "video.mjs": video.outputFiles[0].text, "camadas.js": camadas.outputFiles[0].text };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const [nome, texto] of Object.entries(await empacotar())) {
    writeFileSync(join(LIB, nome), texto);
    console.log(`${nome}: ${(Buffer.byteLength(texto) / 1e6).toFixed(1)} MB`);
  }
  writeFileSync(ESQUEMA, await esquemaDaFerramenta());
  console.log("ferramenta.json");
}
