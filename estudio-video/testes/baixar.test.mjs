// O botão "Baixar" do chat: com ?baixar=nome o arquivo desce com nome, em vez de abrir na aba.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { comServico } from "./rodar-servico.mjs";

test("baixar põe o nome no download, sem deixar o nome mexer no cabeçalho", async () => {
  await comServico(async ({ url, dados, api }) => {
    const dir = join(dados, "projetos", "um-video");
    mkdirSync(join(dir, "saidas"), { recursive: true });
    writeFileSync(join(dir, "projeto.json"), "{}");
    writeFileSync(join(dir, "saidas", "final.mp4"), "video");
    const base = `${url}${new URL((await api({ acao: "link", projeto: "um-video" })).base, url).pathname}/saidas/final.mp4`;
    assert.equal((await fetch(base)).headers.get("content-disposition"), null);
    const r = await fetch(`${base}?baixar=${encodeURIComponent('Vídeo "novo"\r\nx: y.mp4')}`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-disposition"), `attachment; filename*=UTF-8''${encodeURIComponent("Vídeo novox y.mp4")}`);
  });
});
