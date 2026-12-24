// A API pede o link de um projeto depois de conferir quem vê; o motor assina só para leitura.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { comServico } from "./rodar-servico.mjs";

test("abrir_edicao assina escrita; projeto que não existe é recusado; o agente não tem essa ação", async () => {
  await comServico(async ({ url, dados, api }) => {
    mkdirSync(join(dados, "projetos", "um-video"), { recursive: true });
    const gravar = async (acao) => (await fetch(`${url}${new URL((await api({ acao, projeto: "um-video" })).base).pathname}/projeto.json`, { method: "PUT", body: "{}" })).status;
    assert.equal(await gravar("link"), 403);
    assert.notEqual(await gravar("abrir_edicao"), 403);
    assert.equal((await api({ acao: "abrir_edicao", projeto: "nao-existe" })).ok, false);
  });
  assert.match(readFileSync(new URL("../servico.mjs", import.meta.url), "utf8").split("\n").find((l) => l.includes("const fazer = [\"apagar\"")), /"abrir_edicao"/);
});

test("link assina só leitura, com validade, e recusa projeto que não existe", async () => {
  await comServico(async ({ url, dados, api }) => {
    mkdirSync(join(dados, "projetos", "um-video"), { recursive: true });
    const r = await api({ acao: "link", projeto: "um-video" });
    assert.equal(r.ok, true);
    assert.match(r.base, /\/a\/\d+\.l\.[^/]+\/um-video$/);
    const dias = (Date.parse(r.expira_em) - Date.now()) / 86_400_000;
    assert.ok(dias > 6.9 && dias <= 7, `vale ${dias} dias`);
    assert.equal((await fetch(`${url}${new URL(r.base, url).pathname}/andamento.json`)).status, 200);
    assert.equal((await api({ acao: "link", projeto: "nao-existe" })).ok, false);
    assert.equal((await api({ acao: "link", projeto: "../fora" })).ok, false);
  });
});
