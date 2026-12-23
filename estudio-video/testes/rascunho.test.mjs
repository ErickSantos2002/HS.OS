// O projeto que a tela abre (#2801). Quem escolhe o endereço é a API do HS.OS, que grava o dono antes: pelo link "novo"
// do original o projeto nascia sem dono, e vídeo sem dono só o administrador via.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { comServico } from "./rodar-servico.mjs";

test("a tela abre o projeto com o endereço escolhido e envia só para ele", async () => {
  await comServico(async ({ dados, url, api }) => {
    const dir = (id) => join(dados, "projetos", id);
    const r = await api({ acao: "rascunho", projeto: "da-ana-1a2b3c", nome: "Vídeo da Ana", autor: "ana", bytes: 5 });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(JSON.parse(readFileSync(join(dir("da-ana-1a2b3c"), "pedido.json"), "utf8")), { nome: "Vídeo da Ana", origem: "estudio", autor: "ana", rascunho: true });
    assert.equal(JSON.parse(readFileSync(join(dir("da-ana-1a2b3c"), "origem.json"), "utf8")).agente, "cora");
    // o endereço público do serviço não existe no teste: o caminho assinado é o que importa
    const base = url + new URL(r.base).pathname;
    const envio = await fetch(`${base}/upload?nome=a.mp4&offset=0&total=5`, { method: "POST", body: "vídeo".slice(0, 4) });
    assert.equal((await envio.json()).ok, true);
    assert.equal((await fetch(`${base.replace("da-ana-1a2b3c", "outro-1a2b3c")}/upload?nome=a.mp4`, { method: "POST", body: "x" })).status, 403);

    assert.match((await api({ acao: "rascunho", projeto: "da-ana-1a2b3c", nome: "Outro", autor: "bia" })).erro, /já existe/);
    assert.equal(JSON.parse(readFileSync(join(dir("da-ana-1a2b3c"), "pedido.json"), "utf8")).autor, "ana");
    assert.match((await api({ acao: "rascunho", projeto: "../fora", nome: "x" })).erro, /inválido/);
    assert.match((await api({ acao: "rascunho", projeto: "enorme-1a2b3c", nome: "x", bytes: 9e15 })).erro, /sem espaço/);
    assert.equal(existsSync(dir("enorme-1a2b3c")), false);
  });
});

test("o agente não abre rascunho: pelo MCP a ação não existe", () => {
  const fonte = readFileSync(new URL("../servico.mjs", import.meta.url), "utf8");
  assert.match(fonte.split("\n").find((l) => l.includes("const fazer = [\"apagar\"")), /"rascunho"/);
});
