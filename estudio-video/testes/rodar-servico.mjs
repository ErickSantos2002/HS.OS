// Sobe o serviço numa porta livre com uma pasta de dados só do teste, e limpa no fim.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHROME, RAIZ } from "./rodar-motor.mjs";

const TOKEN = "so-para-teste-".repeat(3);

export async function comServico(fazer) {
  const dados = mkdtempSync(join(tmpdir(), "servico-"));
  const porta = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const url = `http://127.0.0.1:${porta}`;
  let processo;
  const subir = async () => {
    processo = spawn(process.execPath, [join(RAIZ, "servico.mjs"), "--porta", String(porta), "--dados", dados],
      { env: { ...process.env, ESTUDIO_TOKEN: TOKEN, DNOS_CHROMIUM: CHROME ?? "" }, stdio: "ignore" });
    let de_pe = false;
    for (let i = 0; i < 100 && !de_pe; i++) { de_pe = await fetch(`${url}/saude`).then((r) => r.ok, () => false); if (!de_pe) await new Promise((ok) => setTimeout(ok, 100)); }
    if (!de_pe) throw Error("o serviço não subiu");
  };
  const derrubar = async () => { const fim = new Promise((ok) => processo.once("exit", ok)); processo.kill(); await fim; };
  const api = async (corpo) => (await fetch(`${url}/api`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(corpo) })).json();
  try {
    await subir();
    await fazer({ url, dados, api, reiniciar: async () => { await derrubar(); await subir(); } });
  } finally {
    await derrubar();
    rmSync(dados, { recursive: true, force: true, maxRetries: 5 });
  }
}
