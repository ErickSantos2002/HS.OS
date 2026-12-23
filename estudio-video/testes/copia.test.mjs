/** Cópia de segurança e restauração (#2801), com um R2 de mentira por HTTP. O que custaria: a VPS de vídeo é uma só; sem
 *  isto, perder a máquina leva todo projeto e todo vídeo aprovado. E cópia que diz "ok" sem ter subido é pior que nenhuma. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { projetoSimples } from "./projeto-de-teste.mjs";
import { RAIZ } from "./rodar-motor.mjs";
import { comServico } from "./rodar-servico.mjs";

const soma = (tipo, d, f = "hex") => createHash(tipo).update(d).digest(f);
const r2 = new Map(); let chamadas = [], puts = [], defeito = null, listas = [], aoPedir = null;
const corpoDe = (req) => new Promise((ok) => { const p = []; req.on("data", (d) => p.push(d)).on("end", () => ok(Buffer.concat(p))); });
const servidor = createServer(async (req, res) => {
  const dados = await corpoDe(req), url = `http://127.0.0.1:${servidor.address().port}`;
  const dizer = (s, j, cab = {}) => { res.writeHead(s, cab); res.end(typeof j === "string" || Buffer.isBuffer(j) ? j : JSON.stringify(j)); };
  if (req.url.startsWith("/r2/")) {
    const sha = req.url.slice(4);
    if (req.method === "GET") return r2.has(sha) ? dizer(200, r2.get(sha)) : dizer(404, "");
    puts.push(sha);
    if (defeito === "fora") return dizer(503, "SlowDown");
    // o R2 de verdade: tamanho e MD5 assinados
    if (req.headers["transfer-encoding"] || Number(req.headers["content-length"]) !== dados.length) return dizer(411, "MissingContentLength");
    if (soma("md5", dados, "base64") !== req.headers["content-md5"]) return dizer(400, "BadDigest");
    if (defeito === "troca") return dizer(200, "", { etag: '"00000000000000000000000000000000"' });
    r2.set(sha, dados);
    return dizer(200, "", { etag: `"${soma("md5", dados)}"` });
  }
  assert.equal(req.headers["x-webhook-secret"], "s");
  const acao = req.url.replace("/ponte/copia/", ""), c = JSON.parse(dados);
  chamadas.push([acao, c]);
  if (acao === "enviar" && aoPedir) { const f = aoPedir; aoPedir = null; f(); }
  if (acao === "enviar") return dizer(200, { objetos: c.objetos.map((o) => ({ sha256: o.sha256, url: r2.has(o.sha256) ? null : `${url}/r2/${o.sha256}` })) });
  if (acao === "fechar") {
    const faltam = c.arquivos.filter((a) => r2.get(a.sha256)?.length !== a.tamanho).map((a) => a.sha256);
    if (faltam.length) return dizer(409, { detail: { erro: "não chegaram", faltam } });
    listas.push({ quando: "2026-12-23T06:00:00Z", banco: { pastas: [{ nome: "EPIs" }] }, arquivos: c.arquivos });
    return dizer(200, { arquivos: c.arquivos.length });
  }
  if (acao === "lista") return dizer(200, listas.at(-1));
  if (acao === "baixar") return dizer(200, { urls: Object.fromEntries(c.objetos.map((s) => [s, `${url}/r2/${s}`])) });
  return dizer(200, {});
});
await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
const pastas = [];
after(() => { servidor.close(); for (const p of pastas) rmSync(p, { recursive: true, force: true, maxRetries: 5 }); });
beforeEach(() => { r2.clear(); listas = []; chamadas = []; puts = []; defeito = null; aoPedir = null; });

const rodar = (script, ...args) => rodarCom({}, script, ...args);
const rodarCom = (env, script, ...args) => new Promise((ok) => {
  const p = spawn(process.execPath, [join(RAIZ, script), ...args], { env: { ...process.env, ESTUDIO_COPIA_ESPERA_MS: "10", ...env, AGENT_REPLY_WEBHOOK_SECRET: "s", HSOS_PONTE_URL: `http://127.0.0.1:${servidor.address().port}/ponte` } });
  let texto = ""; p.stdout.on("data", (d) => { texto += d; }); p.stderr.on("data", (d) => { texto += d; });
  p.on("close", (codigo) => ok({ codigo, texto }));
});
const nova = () => { const p = mkdtempSync(join(tmpdir(), "copia-")); pastas.push(p); return p; };
const por = (dados, caminho, v) => { const a = join(dados, caminho); mkdirSync(dirname(a), { recursive: true }); writeFileSync(a, typeof v === "string" || Buffer.isBuffer(v) ? v : JSON.stringify(v)); return a; };
const FINAL = randomBytes(300_000);
function projeto(dados, id, { final = FINAL, raiz = "projetos" } = {}) {
  por(dados, `${raiz}/${id}/projeto.json`, { ...projetoSimples({ arquivo: "m1.mp4", duracao: 4 }), id });
  por(dados, `${raiz}/${id}/midias/m1.mp4`, "original de 8 GB");
  if (!final) return;
  por(dados, `${raiz}/${id}/saidas/final-1.mp4`, final);
  por(dados, `${raiz}/${id}/saidas/previa-1.mp4`, "prévia");
  por(dados, `${raiz}/${id}/estado-saidas.json`, { final: { arquivo: "saidas/final-1.mp4", quando: "2026-12-01T10:00:00.000Z" } });
}
function cheia() {
  const dados = nova();
  projeto(dados, "capacete-1a2b3c");
  projeto(dados, "apagado-1a2b3c--1766500000000", { raiz: "lixeira", final: null });
  por(dados, "biblioteca/musicas/calma.mp3", "música"); por(dados, "biblioteca/biblioteca.json", []);
  por(dados, "gosto.json", { regras: ["sem gíria"] }); por(dados, "projetos/capacete-1a2b3c/vazio.txt", "");
  por(dados, "oauth.json", { tokens: "segredo" }); por(dados, "casa/.cache/x", "x"); por(dados, "projetos/capacete-1a2b3c/tmp-1.json", "x");
  return dados;
}
const nomes = () => listas.at(-1).arquivos.map((a) => a.caminho).sort();
const arvore = (dir, de = "") => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arvore(join(dir, e.name), `${de}${e.name}/`) : [`${de}${e.name}`]));

test("sobe receitas, bibliotecas e finais; original, chave e temporário ficam; de novo, nada sobe", async () => {
  const dados = cheia();
  const r = await rodar("copia-de-seguranca.mjs", "--dados", dados);
  assert.equal(r.codigo, 0, r.texto);
  assert.deepEqual(nomes(), ["biblioteca/biblioteca.json", "biblioteca/musicas/calma.mp3", "gosto.json", "lixeira/apagado-1a2b3c--1766500000000/projeto.json",
    "projetos/capacete-1a2b3c/estado-saidas.json", "projetos/capacete-1a2b3c/projeto.json", "projetos/capacete-1a2b3c/saidas/final-1.mp4", "projetos/capacete-1a2b3c/vazio.txt"]);
  assert.ok(r2.get(soma("sha256", FINAL)).equals(FINAL));
  assert.equal(existsSync(join(dados, "projetos/capacete-1a2b3c/final-copia.json")), true);

  puts = [];
  assert.equal((await rodar("copia-de-seguranca.mjs", "--dados", dados)).codigo, 0);
  assert.deepEqual([puts.length, listas.length], [0, 2]);
  por(dados, "gosto.json", { regras: ["sem gíria", "frase curta"] });
  assert.equal((await rodar("copia-de-seguranca.mjs", "--dados", dados)).codigo, 0);
  assert.equal(puts.length, 1);
});

for (const [qual, motivo] of [["fora", /503/], ["troca", /conteúdo diferente/]]) test(`R2 com defeito (${qual}): não marca, não fecha e avisa com o motivo`, async () => {
  const dados = cheia(); defeito = qual;
  const r = await rodar("copia-de-seguranca.mjs", "--dados", dados);
  assert.equal(r.codigo, 1);
  assert.equal(listas.length, 0);
  assert.equal(existsSync(join(dados, "projetos/capacete-1a2b3c/final-copia.json")), false);
  assert.deepEqual(chamadas.map(([a]) => a).filter((a) => a !== "enviar"), ["falhou"]);
  assert.match(chamadas.at(-1)[1].motivo, motivo);
});

test("o final sobe sozinho quando fica pronto; final novo derruba a marca do antigo", async () => {
  const dados = cheia(), dir = "projetos/capacete-1a2b3c", { finalGuardado } = await import("../copia-de-seguranca.mjs");
  assert.equal((await rodar("copia-de-seguranca.mjs", "--dados", dados, "--final", "capacete-1a2b3c")).codigo, 0);
  assert.deepEqual([r2.size, listas.length], [1, 0]);
  assert.equal(finalGuardado(join(dados, dir)).sha256, soma("sha256", FINAL));
  por(dados, `${dir}/estado-saidas.json`, { final: { arquivo: "saidas/final-2.mp4", quando: "2026-12-02T10:00:00.000Z" } });
  assert.equal(finalGuardado(join(dados, dir)), null);
});

test("limpeza de 14 dias: final sem cópia fica, com cópia sai, e a tela continua sabendo dele", async () => {
  await comServico(async ({ dados, api, reiniciar }) => {
    for (const id of ["sem-copia-1a2b3c", "com-copia-1a2b3c"]) projeto(dados, id);
    assert.equal((await rodar("copia-de-seguranca.mjs", "--dados", dados, "--final", "com-copia-1a2b3c")).codigo, 0);
    const velho = new Date(Date.now() - 20 * 86400_000);
    for (const id of ["sem-copia-1a2b3c", "com-copia-1a2b3c"]) utimesSync(join(dados, "projetos", id, "projeto.json"), velho, velho);
    await reiniciar(); // a limpeza roda ao subir
    const tem = (id, f) => existsSync(join(dados, "projetos", id, f));
    assert.deepEqual(["midias", "saidas/previa-1.mp4", "saidas/final-1.mp4"].map((f) => tem("sem-copia-1a2b3c", f)), [false, false, true]);
    assert.deepEqual(["midias", "saidas"].map((f) => tem("com-copia-1a2b3c", f)), [false, false]);
    const lista = await api({ acao: "listar" });
    assert.deepEqual(lista.projetos.map((p) => p.final), [true, true]);
    const f = await api({ acao: "final", projeto: "com-copia-1a2b3c" });
    assert.deepEqual([f.url, f.copia], [null, { sha256: soma("sha256", FINAL), tamanho: FINAL.length }]);
    assert.match((await api({ acao: "final", projeto: "sem-copia-1a2b3c" })).url, /saidas\/final-1\.mp4$/);

    // a cópia da noite seguinte ainda cita o final que só existe no R2
    assert.equal((await rodar("copia-de-seguranca.mjs", "--dados", dados)).codigo, 0);
    assert.ok(nomes().includes("projetos/com-copia-1a2b3c/saidas/final-1.mp4"));
  });
});

test("final que sumiu dos dois lados: avisa uma vez e não promete mais", async () => {
  const dados = cheia(), dir = join(dados, "projetos/capacete-1a2b3c");
  await rodar("copia-de-seguranca.mjs", "--dados", dados);
  rmSync(join(dir, "saidas"), { recursive: true }); r2.delete(soma("sha256", FINAL));
  const r = await rodar("copia-de-seguranca.mjs", "--dados", dados);
  assert.equal(r.codigo, 1); assert.match(chamadas.at(-1)[1].motivo, /capacete-1a2b3c\/saidas\/final-1\.mp4/);
  assert.equal(existsSync(join(dir, "final-copia.json")), false);
  assert.equal((await rodar("copia-de-seguranca.mjs", "--dados", dados)).codigo, 0);
});

test("arquivo acima do teto do R2 fica de fora, o resto é copiado, e a noite não conta como boa", async () => {
  const dados = cheia();
  const r = await rodarCom({ ESTUDIO_COPIA_TETO: "200000" }, "copia-de-seguranca.mjs", "--dados", dados);
  assert.equal(r.codigo, 1);
  assert.equal(nomes().length, 7); assert.ok(!nomes().some((n) => n.includes("final-1")));
  assert.equal(chamadas.at(-1)[0], "falhou"); assert.match(chamadas.at(-1)[1].motivo, /capacete-1a2b3c\/saidas\/final-1\.mp4/);
  assert.equal(existsSync(join(dados, "projetos/capacete-1a2b3c/final-copia.json")), false);
});

test("alguém edita um projeto e apaga outro no meio da cópia: ela termina com o que vale agora", async () => {
  const dados = cheia(); projeto(dados, "vai-sair-1a2b3c", { final: null });
  aoPedir = () => { por(dados, "gosto.json", { regras: ["mudou no meio da cópia"] }); rmSync(join(dados, "projetos/vai-sair-1a2b3c"), { recursive: true }); };
  const r = await rodar("copia-de-seguranca.mjs", "--dados", dados);
  assert.equal(r.codigo, 0, r.texto);
  assert.ok(!nomes().some((n) => n.includes("vai-sair")));
  assert.equal(listas.at(-1).arquivos.find((a) => a.caminho === "gosto.json").sha256, soma("sha256", readFileSync(join(dados, "gosto.json"))));
});

test("restaurar numa pasta vazia devolve tudo igual, byte a byte e com a data; pasta com conteúdo é recusada", async () => {
  const dados = cheia(), destino = join(nova(), "restaurado");
  const velho = new Date("2026-12-10T12:00:00Z"); utimesSync(join(dados, "projetos/capacete-1a2b3c/projeto.json"), velho, velho);
  await rodar("copia-de-seguranca.mjs", "--dados", dados);
  rmSync(join(dados, "projetos/capacete-1a2b3c/saidas"), { recursive: true }); // já limpo: só o R2 tem
  const r = await rodar("restaurar.mjs", "--dados", destino);
  assert.equal(r.codigo, 0, r.texto); assert.match(r.texto, /1 projetos, 8 arquivos conferidos/);
  assert.deepEqual(arvore(destino).filter((f) => f !== "banco.json").sort(), nomes());
  for (const a of listas.at(-1).arquivos) assert.equal(soma("sha256", readFileSync(join(destino, a.caminho))), a.sha256, a.caminho);
  assert.equal(statSync(join(destino, "projetos/capacete-1a2b3c/projeto.json")).mtimeMs, velho.getTime());
  assert.equal(JSON.parse(readFileSync(join(destino, "banco.json"), "utf8")).pastas[0].nome, "EPIs");
  assert.match((await rodar("restaurar.mjs", "--dados", destino)).texto, /não está vazia/);

  r2.set(soma("sha256", FINAL), Buffer.from("estragado"));
  const outra = join(nova(), "x"), ruim = await rodar("restaurar.mjs", "--dados", outra);
  assert.equal(ruim.codigo, 1); assert.match(ruim.texto, /final-1\.mp4: o conteúdo não confere/);
  assert.equal(existsSync(join(outra, "projetos/capacete-1a2b3c/saidas/final-1.mp4")), false);
});
