// @vitest-environment node
/**
 * A tela e o motor da VPS usam o MESMO `src/lib/video`: um pelo Vite, outro pelo
 * pacote em `estudio-video/lib`. Se alguém mexe no fonte e não empacota, a prévia
 * do editor mostra uma coisa e o vídeo final sai outra. `npm run motor:empacotar`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { empacotar, ESQUEMA, esquemaDaFerramenta } from "../../../estudio-video/scripts/empacotar-motor.mjs";

const LIB = resolve(__dirname, "../../../estudio-video/lib");
const versionado = (nome: string) => readFileSync(resolve(LIB, nome), "utf8");
let gerado: { "video.mjs": string; "camadas.js": string };

describe("motor empacotado", () => {
  beforeAll(async () => { gerado = await empacotar(); }, 60_000);

  it("o que está em estudio-video/lib é o que o fonte gera hoje", () => {
    // toBe em arquivo de MBs imprime o arquivo inteiro na falha: compara e diz o que fazer.
    for (const nome of ["video.mjs", "camadas.js"] as const)
      expect(gerado[nome] === versionado(nome), `${nome} está velho: rode "npm run motor:empacotar"`).toBe(true);
  });

  it("o esquema que a API lê é o da ferramenta do motor", async () => {
    expect(readFileSync(ESQUEMA, "utf8") === await esquemaDaFerramenta(), 'ferramenta.json está velho: rode "npm run motor:empacotar"').toBe(true);
  });

  it("video.mjs exporta tudo o que motor-entrada.ts promete", async () => {
    const entrada = readFileSync(resolve(__dirname, "../lib/video/motor-entrada.ts"), "utf8");
    const prometidos = [...entrada.matchAll(/export \{([^}]+)\}/g)].flatMap((m) => m[1].split(",").map((x) => x.trim()));
    const motor = await import(/* @vite-ignore */ `file://${resolve(LIB, "video.mjs").replace(/\\/g, "/").replace(/^(\w:)/, "/$1")}`);
    expect(prometidos.length).toBeGreaterThan(60);
    expect(Object.keys(motor).sort()).toEqual([...new Set(prometidos)].sort());
  });

  it("camadas.js entrega à página as funções que o motor chama", () => {
    const pagina = new Function(`${gerado["camadas.js"]};return DnosVideo;`)();
    for (const f of ["criarCamadaDeLegenda", "criarCamadaDeEfeitos", "escondeLegenda", "esperarMotion", "medirTextoNaTela"])
      expect(typeof pagina[f], f).toBe("function");
  });

  it("não leva caminho da máquina de quem empacotou", () => {
    for (const t of Object.values(gerado)) expect(t).not.toMatch(/[A-Z]:[\\/]Users|\/home\/|\/Users\/|missioncontroldnia/);
  });
});
