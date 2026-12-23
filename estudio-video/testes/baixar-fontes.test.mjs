import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { baixarFontes, LISTA } from "../baixar-fontes.mjs";
import { FONTES_DOS_EFEITOS, PRESETS } from "../lib/video.mjs";

const soma = (b) => createHash("sha256").update(b).digest("hex");
const lista = { commit: "abc", fontes: [{ arquivo: "A.ttf", caminho: "a/A[wght].ttf", sha256: soma("boa") }] };
const comPasta = async (fn) => { const d = mkdtempSync(join(tmpdir(), "fontes-")); try { await fn(d); } finally { rmSync(d, { recursive: true, force: true }); } };

test("baixa do commit travado e confere a soma", () => comPasta(async (d) => {
  const pedidos = [];
  await baixarFontes(d, { lista, buscar: async (u) => { pedidos.push(u); return new Response("boa"); } });
  assert.deepEqual(pedidos, ["https://raw.githubusercontent.com/google/fonts/abc/ofl/a/A%5Bwght%5D.ttf"]);
  assert.equal(readFileSync(join(d, "A.ttf"), "utf8"), "boa");
}));

test("arquivo trocado no caminho não fica na pasta", () => comPasta(async (d) => {
  await assert.rejects(baixarFontes(d, { lista, buscar: async () => new Response("trocada") }), /A\.ttf.*não confere/);
  assert.deepEqual(readdirSync(d), []);
}));

test("a que já está certa não baixa de novo; a estragada, sim", () => comPasta(async (d) => {
  let n = 0; const buscar = async () => { n++; return new Response("boa"); };
  await baixarFontes(d, { lista, buscar }); await baixarFontes(d, { lista, buscar });
  assert.equal(n, 1);
  writeFileSync(join(d, "A.ttf"), "estragada"); await baixarFontes(d, { lista, buscar });
  assert.equal(n, 2); assert.equal(readFileSync(join(d, "A.ttf"), "utf8"), "boa");
}));

test("toda fonte que o motor pede está na lista", () => {
  const daLista = new Set(LISTA.fontes.map((f) => f.arquivo)), pedidas = new Set(FONTES_DOS_EFEITOS.map((f) => f.arquivo));
  JSON.stringify(PRESETS, (k, v) => { if (k === "arquivo" && typeof v === "string") pedidas.add(v); return v; });
  assert.ok(pedidas.size >= 10);
  assert.deepEqual([...pedidas].filter((f) => !daLista.has(f)), []);
});
