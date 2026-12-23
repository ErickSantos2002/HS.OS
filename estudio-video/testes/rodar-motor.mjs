/** Chama o motor nos testes, no Windows ou no Linux. */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

export const RAIZ = resolve(fileURLToPath(import.meta.url), "../..");
export const rodar = promisify(execFile);
export const CHROME = [process.env.DNOS_CHROMIUM, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((x) => x && existsSync(x));

/** Devolve o JSON que o motor imprime no fim (tempos e memória). */
export async function motor(opcoes, casa = RAIZ) {
  if (!CHROME) throw Error("Chrome não encontrado: defina DNOS_CHROMIUM");
  const args = Object.entries({ threads: 4, abas: 2, nice: process.platform === "win32" ? 0 : 10, chromium: CHROME, fontes: join(RAIZ, "fontes"), ...opcoes })
    .flatMap(([k, v]) => (v === true ? [`--${k}`] : [`--${k}`, String(v)]));
  const { stdout } = await rodar(process.execPath, [join(casa, "motor.mjs"), ...args], { maxBuffer: 1e8 });
  return JSON.parse(stdout.trim().split("\n").at(-1));
}

export async function ffprobe(arquivo) {
  const { stdout } = await rodar("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", arquivo]);
  const d = JSON.parse(stdout);
  return { duracao: Number(d.format.duration), video: d.streams.find((s) => s.codec_type === "video"), audio: d.streams.find((s) => s.codec_type === "audio") };
}
