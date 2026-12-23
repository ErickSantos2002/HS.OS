import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { connect, createServer } from "node:net";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { RAIZ } from "./rodar-motor.mjs";

const dados = mkdtempSync(join(tmpdir(), "servico-"));
let porta, processo;
const abre = (host) => new Promise((ok) => {
  const s = connect({ host, port: porta, timeout: 1500 }, () => { s.destroy(); ok(true); });
  s.on("error", () => ok(false)); s.on("timeout", () => { s.destroy(); ok(false); });
});

before(async () => {
  porta = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
  processo = spawn(process.execPath, [join(RAIZ, "servico.mjs"), "--porta", String(porta), "--dados", dados],
    { env: { ...process.env, ESTUDIO_TOKEN: "so-para-teste-".repeat(3) }, stdio: "ignore" });
  for (let i = 0; i < 100 && !(await abre("127.0.0.1")); i++) await new Promise((ok) => setTimeout(ok, 100));
});
after(async () => { const fim = new Promise((ok) => processo.once("exit", ok)); processo.kill(); await fim; rmSync(dados, { recursive: true, force: true, maxRetries: 5 }); });

test("responde na própria máquina", async () => {
  assert.equal((await (await fetch(`http://127.0.0.1:${porta}/saude`)).json()).ok, true);
});

test("não atende pela rede: quem atende o mundo é o Caddy, com HTTPS", async () => {
  const ips = Object.values(networkInterfaces()).flat().filter((x) => x.family === "IPv4" && !x.internal).map((x) => x.address);
  for (const ip of ips) assert.equal(await abre(ip), false, "a porta do serviço está aberta na rede");
});
