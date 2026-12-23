#!/usr/bin/env node
// Traz de volta a cópia de segurança do HS.Estúdio, numa pasta VAZIA (#2801). Nunca escreve por cima de nada.
//
//   set -a; . /etc/hs-estudio.env; set +a
//   node restaurar.mjs --dados /var/lib/hs-estudio-restaurado [--dia 2026-12-30]
//
// Volta: receitas, histórico, bibliotecas e finais, conferidos um a um pelo SHA-256. Não volta: os originais (nunca
// foram copiados). Pastas e donos moram no banco do HS.OS; como estavam naquela noite, ficam em banco.json.
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { pedirApi } from "./copia-de-seguranca.mjs";

async function baixar(url, destino, item) {
  const r = await fetch(url);
  if (!r.ok) throw Error(`o R2 respondeu ${r.status}`);
  const soma = createHash("sha256"), parcial = `${destino}.parcial`;
  mkdirSync(dirname(destino), { recursive: true });
  try {
    await pipeline(r.body ? Readable.fromWeb(r.body) : Readable.from([]), async function* (pedacos) { for await (const p of pedacos) { soma.update(p); yield p; } }, createWriteStream(parcial));
    if (soma.digest("hex") !== item.sha256) throw Error("o conteúdo não confere com a soma");
  } catch (e) { rmSync(parcial, { force: true }); throw e; }
  const quando = new Date(item.mtime || Date.now());
  utimesSync(parcial, quando, quando); // a data diz há quanto tempo o projeto está parado, e em que ordem a lista mostra
  renameSync(parcial, destino);
}

export async function restaurar(dados, dia) {
  if (existsSync(dados) && readdirSync(dados).length) throw Error(`${dados} não está vazia: restaure numa pasta nova`);
  const lista = await pedirApi("lista", dia ? { dia } : {});
  const falhas = [], itens = lista.arquivos;
  for (const i of itens) if (!resolve(dados, i.caminho).startsWith(resolve(dados) + sep)) throw Error(`a lista tem um caminho fora da pasta: ${i.caminho}`);
  mkdirSync(join(dados, "projetos"), { recursive: true });
  for (let n = 0; n < itens.length; n += 100) {
    const lote = itens.slice(n, n + 100), { urls } = await pedirApi("baixar", { objetos: [...new Set(lote.map((i) => i.sha256))] });
    const fila = [...lote];
    await Promise.all([1, 2, 3, 4].map(async () => {
      for (let i = fila.shift(); i; i = fila.shift()) {
        for (let vez = 1; ; vez++) {
          try { await baixar(urls[i.sha256], join(dados, i.caminho), i); break; }
          catch (e) { if (vez === 3) { falhas.push(`${i.caminho}: ${e.message}`); break; } }
        }
      }
    }));
  }
  writeFileSync(join(dados, "banco.json"), JSON.stringify(lista.banco ?? null, null, 2));
  const projetos = new Set(itens.map((i) => i.caminho.split("/")).filter((c) => c[0] === "projetos").map((c) => c[1])).size;
  return { quando: lista.quando, projetos, arquivos: itens.length - falhas.length, falhas };
}

if (process.argv[1] && basename(process.argv[1]) === "restaurar.mjs" && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = {};
  for (let i = 2; i < process.argv.length; i += 2) arg[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
  if (!arg.dados) { console.error("uso: node restaurar.mjs --dados <pasta vazia> [--dia AAAA-MM-DD]"); process.exit(2); }
  try {
    const r = await restaurar(resolve(arg.dados), arg.dia);
    console.log(`restaurado da cópia de ${r.quando}: ${r.projetos} projetos, ${r.arquivos} arquivos conferidos`);
    if (r.falhas.length) { console.error(`${r.falhas.length} não voltaram:\n${r.falhas.join("\n")}`); process.exitCode = 1; }
  } catch (e) { console.error(`erro: ${e.message}`); process.exitCode = 1; }
}
