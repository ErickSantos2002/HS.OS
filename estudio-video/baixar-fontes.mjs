#!/usr/bin/env node
/** Baixa as fontes livres (Google Fonts, OFL) que os vídeos usam: commit travado e soma conferida, em `fontes.json`.
 *  Uso: node baixar-fontes.mjs [pasta]. Só baixa o que falta ou não confere. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
export const LISTA = JSON.parse(readFileSync(join(AQUI, "fontes.json"), "utf8"));
const soma = (b) => createHash("sha256").update(b).digest("hex");

export async function baixarFontes(pasta, { lista = LISTA, buscar = fetch } = {}) {
  mkdirSync(pasta, { recursive: true });
  await Promise.all(lista.fontes.map(async ({ arquivo, caminho, sha256 }) => {
    const destino = join(pasta, arquivo);
    if (existsSync(destino) && soma(readFileSync(destino)) === sha256) return;
    const r = await buscar(`https://raw.githubusercontent.com/google/fonts/${lista.commit}/ofl/${caminho.split("/").map(encodeURIComponent).join("/")}`);
    if (!r.ok) throw Error(`fonte ${arquivo}: o site respondeu ${r.status}`);
    const dados = Buffer.from(await r.arrayBuffer());
    if (soma(dados) !== sha256) throw Error(`fonte ${arquivo}: a soma não confere; nada foi gravado`);
    writeFileSync(`${destino}.parcial`, dados); renameSync(`${destino}.parcial`, destino);
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const pasta = resolve(process.argv[2] ?? join(AQUI, "fontes"));
  await baixarFontes(pasta);
  console.log(`${LISTA.fontes.length} fontes em ${pasta}`);
}
