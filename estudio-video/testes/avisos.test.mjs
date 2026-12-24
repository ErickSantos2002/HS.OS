/** O aviso "a análise acabou" não se perde (#2801): no original a fila era um laço em memória, e reiniciar o
 *  serviço (ou a API ficar meia hora fora) deixava a pessoa esperando para sempre. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { projetoSimples } from "./projeto-de-teste.mjs";
import { RAIZ } from "./rodar-motor.mjs";

const TOKEN = "so-para-teste-".repeat(3), TURNO = "0b7c3f7e-1d2a-4c3b-9e8f-1234567890ab";
const dados = mkdtempSync(join(tmpdir(), "avisos-"));
const pedidos = []; let responder = () => [200, { ok: true, novo_turno: true }];
const ponte = createServer((req, res) => {
  let t = ""; req.on("data", (d) => { t += d; }).on("end", () => {
    const c = JSON.parse(t); pedidos.push({ ...c, segredo: req.headers["x-webhook-secret"] });
    const [status, corpo] = responder(c); res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(corpo));
  });
});
await new Promise((ok) => ponte.listen(0, "127.0.0.1", ok));
const livre = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const ate = async (o_que, vale) => { for (let i = 0; i < 450; i++) { if (await vale()) return; await new Promise((ok) => setTimeout(ok, 100)); } assert.fail(`não aconteceu: ${o_que}`); };
const doTipo = (a) => pedidos.filter((p) => p.action === a);
let vivo = null;
async function subir(env = {}) {
  await derrubar();
  const porta = await livre();
  const p = spawn(process.execPath, [join(RAIZ, "servico.mjs"), "--porta", String(porta), "--dados", dados], { stdio: "ignore",
    env: { ...process.env, ESTUDIO_TOKEN: TOKEN, HSOS_PONTE_URL: `http://127.0.0.1:${ponte.address().port}/ponte`, AGENT_REPLY_WEBHOOK_SECRET: "s", ESTUDIO_AVISO_ESPERA_MS: "200", ...env } });
  vivo = p;
  await ate("serviço no ar", () => fetch(`http://127.0.0.1:${porta}/saude`).then((r) => r.ok).catch(() => false));
  const post = (rota, corpo) => fetch(`http://127.0.0.1:${porta}${rota}`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(corpo) }).then((r) => r.json());
  return { api: (acao, c) => post("/api", { acao, ...c }), mcp: async (a) => { const r = (await post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "editar_video", arguments: a } })).result; return { ...JSON.parse(r.content[0].text), isError: r.isError }; } };
}
const derrubar = async () => { if (!vivo) return; const p = vivo; vivo = null; const fim = new Promise((ok) => p.once("exit", ok)); p.kill("SIGKILL"); await fim; };
after(async () => { await derrubar(); ponte.close(); rmSync(dados, { recursive: true, force: true, maxRetries: 5 }); });
const naFila = () => (existsSync(join(dados, "avisos")) ? readdirSync(join(dados, "avisos")).filter((f) => f.endsWith(".json")) : []);

test("ponte fora, serviço reiniciado, ponte volta: um aviso só, com o mesmo horário", async () => {
  responder = (c) => (c.action === "ferramenta_pode" ? [200, { ok: true, pode: true, turno: { origem: "dm", de_mind: false, em: "", sessao: "x" } }] : [503, {}]);
  const s = await subir();
  // mídia que não existe: a análise falha em segundos, e a falha também tem de chegar à pessoa
  const r = await s.mcp({ acao: "novo", id: "video-de-teste", nome: "Teste", autor: "cora", turn_id: TURNO, midias: [{ caminho: join(dados, "nao-existe.mp4") }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.projeto, "video-de-teste");
  await ate("duas tentativas", () => doTipo("estudio_pronto").length >= 2);
  assert.equal(naFila().length, 1);
  await derrubar();
  responder = () => [200, { ok: true, novo_turno: true }];
  const antes = doTipo("estudio_pronto").length;
  await subir();
  await ate("aviso entregue", () => naFila().length === 0);
  await new Promise((ok) => setTimeout(ok, 700));
  assert.equal(doTipo("estudio_pronto").length, antes + 1);
  const todos = doTipo("estudio_pronto");
  assert.equal(new Set(todos.map((p) => p.quando)).size, 1);
  assert.deepEqual([todos[0].projeto, todos[0].agent_id, todos[0].resultado, todos[0].segredo], ["video-de-teste", "cora", "falhou", "s"]);
  await derrubar();
});

test("conversa ocupada espera; recusa definitiva e aviso de mais de 24 h saem da fila", async () => {
  mkdirSync(join(dados, "avisos"), { recursive: true });
  const por = (nome, desde, projeto) => writeFileSync(join(dados, "avisos", nome), JSON.stringify({ desde, corpo: { action: "estudio_pronto", projeto, agent_id: "cora", quando: "2026-12-23T18:00:00.000Z" } }));
  por("a.json", Date.now(), "ocupada"); por("b.json", Date.now() - 25 * 3600_000, "velho"); por("c.json", Date.now(), "recusado");
  writeFileSync(join(dados, "avisos", "d.json"), "{quebrado");
  let vezes = 0; pedidos.length = 0;
  responder = (c) => (c.projeto === "recusado" ? [400, {}] : ++vezes < 3 ? [200, { ok: true, aguarde: true }] : [200, { ok: true, novo_turno: true }]);
  await subir();
  await ate("fila vazia", () => naFila().length === 0);
  assert.equal(doTipo("estudio_pronto").filter((p) => p.projeto === "velho").length, 0);
  assert.equal(doTipo("estudio_pronto").filter((p) => p.projeto === "recusado").length, 1);
  assert.equal(vezes, 3);
  await derrubar();
});

test("sem resposta do HS.OS sobre quem pode, a ferramenta recusa", async () => {
  responder = () => [503, {}];
  const s = await subir();
  const r = await s.mcp({ acao: "estado", projeto: "video-de-teste", autor: "cora", turn_id: TURNO });
  assert.equal(r.isError, true); assert.equal(r.erro, "acesso_nao_confirmado");
  await derrubar();
  const sem = await subir({ HSOS_PONTE_URL: "" });
  assert.equal((await sem.mcp({ acao: "estado", projeto: "video-de-teste", autor: "cora", turn_id: TURNO })).erro, "acesso_nao_confirmado");
  await derrubar();
});

/** 23/12/2026: a Cora encerrou com o final gerando, prometeu avisar, e ninguém a chamou. */
test("final pedido pela Cora avisa no fim; pedido pela tela, não", async () => {
  pedidos.length = 0;
  responder = (c) => (c.action === "ferramenta_pode" ? [200, { ok: true, pode: true, turno: { origem: "dm", de_mind: false, em: "", sessao: "x" } }] : [200, { ok: true, novo_turno: true }]);
  const pasta = join(dados, "projetos", "sem-midia"); mkdirSync(pasta, { recursive: true });
  // a mídia sumiu do disco: o final falha em segundos, e a falha também tem de chegar
  writeFileSync(join(pasta, "projeto.json"), JSON.stringify({ ...projetoSimples({ arquivo: "midias/sumiu.mp4", duracao: 6 }), id: "sem-midia" }));
  writeFileSync(join(pasta, "origem.json"), JSON.stringify({ chat: null, agente: "cora" }));
  const s = await subir();
  const daTela = await s.api("gerar", { projeto: "sem-midia", modo: "final", autor: "ana", da_tela: true });
  assert.ok(daTela.trabalho, JSON.stringify(daTela));
  const parou = (id) => ate("trabalho no fim", () => existsSync(join(pasta, `trabalho-${id}.json`)));
  await parou(daTela.trabalho);
  await new Promise((ok) => setTimeout(ok, 500));
  assert.equal(doTipo("estudio_pronto").length, 0);
  const daCora = await s.api("gerar", { projeto: "sem-midia", modo: "final", confirmar: "sim", autor: "cora" });
  assert.ok(daCora.trabalho, JSON.stringify(daCora));
  await ate("aviso do final", () => doTipo("estudio_pronto").length === 1);
  const [a] = doTipo("estudio_pronto");
  assert.deepEqual([a.projeto, a.agent_id, a.trabalho, a.resultado], ["sem-midia", "cora", "final", "falhou"]);
  await derrubar();
});
