// O projeto que a tela abre (#2801). Quem escolhe o endereço é a API do HS.OS, que grava o dono antes: pelo link "novo"
// do original o projeto nascia sem dono, e vídeo sem dono só o administrador via.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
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

const enviar = async (base, q, corpo) => { const r = await fetch(`${base}/upload?${q}`, { method: "POST", body: corpo }); return [r.status, await r.json()]; };
const abrir = async (api, url, id) => url + new URL((await api({ acao: "rascunho", projeto: id, nome: "V", autor: "ana" })).base).pathname;

test("fechou a aba: o endereço de `retomar` escreve, o de `link` não; depois de começar não há mais chave", async () => {
  await comServico(async ({ dados, url, api }) => {
    const id = "da-ana-1a2b3c", base = await abrir(api, url, id);
    assert.equal((await enviar(base, "n=0&nome=a.mp4&offset=0&total=6", "abc"))[1].recebido, 3);
    const leitura = url + new URL((await api({ acao: "link", projeto: id })).base).pathname;
    assert.equal((await enviar(leitura, "n=0&nome=a.mp4&offset=3&total=6", "def"))[0], 403);
    const r = await api({ acao: "retomar", projeto: id });
    assert.equal(r.comecou, false);
    assert.equal((await enviar(url + new URL(r.base).pathname, "n=0&nome=a.mp4&offset=3&total=6", "def"))[1].arquivo, "a.mp4");
    assert.equal(readFileSync(join(dados, "projetos", id, "midias", "a.mp4"), "utf8"), "abcdef");

    writeFileSync(join(dados, "projetos", id, "pedido.json"), JSON.stringify({ nome: "V" })); // como a análise deixa
    const depois = await api({ acao: "retomar", projeto: id });
    assert.deepEqual([depois.base, depois.comecou], [null, true]);
    assert.match((await api({ acao: "apagar", projeto: id, pela_tela: true, so_rascunho: true, autor: "ana" })).erro, /já começou/);
    assert.equal(existsSync(join(dados, "projetos", id)), true);
  });
});

test("resposta perdida no fim do arquivo: o reenvio não duplica; dois arquivos de mesmo nome continuam dois", async () => {
  await comServico(async ({ dados, url, api }) => {
    const id = "da-ana-1a2b3c", base = await abrir(api, url, id), nomes = () => readdirSync(join(dados, "projetos", id, "midias")).sort();
    await enviar(base, "n=0&nome=a.mp4&offset=0&total=6", "abc");
    for (let i = 0; i < 2; i++) assert.deepEqual(await enviar(base, "n=0&nome=a.mp4&offset=3&total=6", "def"), [200, { ok: true, arquivo: "a.mp4" }]);
    assert.deepEqual(nomes(), ["a.mp4"]);
    for (let i = 0; i < 2; i++) assert.equal((await enviar(base, "n=1&nome=a.mp4", "ghijkl"))[1].arquivo, "a-1.mp4"); // envio de uma vez só
    assert.deepEqual(nomes(), ["a-1.mp4", "a.mp4"]);
    assert.equal(readFileSync(join(dados, "projetos", id, "midias", "a.mp4"), "utf8"), "abcdef");
  });
});

test("envio abandonado com vídeo já completo vai para a lixeira em 1 dia; o que ainda anda fica", async () => {
  await comServico(async ({ dados, url, api, reiniciar }) => {
    const velho = new Date(Date.now() - 2 * 86400_000);
    for (const id of ["parado-1a2b3c", "andando-1a2b3c"]) {
      const base = await abrir(api, url, id), dir = join(dados, "projetos", id);
      await enviar(base, "n=0&nome=a.mp4", "abc");
      await enviar(base, "n=1&nome=b.mp4&offset=0&total=6", "abc");
      for (const f of ["pedido.json", "midias/a.mp4", ...(id.startsWith("parado") ? ["midias/b.mp4.parcial"] : [])]) utimesSync(join(dir, f), velho, velho);
    }
    await reiniciar(); // a limpeza roda ao subir
    assert.deepEqual(readdirSync(join(dados, "projetos")), ["andando-1a2b3c"]);
    assert.deepEqual((await api({ acao: "lixeira", pela_tela: true })).itens.map((i) => [i.projeto, i.motivo]), [["parado-1a2b3c", "envio abandonado"]]);
  });
});

test("a chave de edição não sai enquanto o vídeo está sendo enviado", async () => {
  await comServico(async ({ api }) => {
    await api({ acao: "rascunho", projeto: "da-ana-1a2b3c", nome: "V", autor: "ana" });
    const r = await api({ acao: "abrir_edicao", projeto: "da-ana-1a2b3c" });
    assert.deepEqual([r.base, r.enviando], [null, true]);
  });
});

test("o agente não abre rascunho: pelo MCP a ação não existe", () => {
  const fonte = readFileSync(new URL("../servico.mjs", import.meta.url), "utf8");
  assert.match(fonte.split("\n").find((l) => l.includes("const fazer = [\"apagar\"")), /"rascunho", "retomar"/);
});
