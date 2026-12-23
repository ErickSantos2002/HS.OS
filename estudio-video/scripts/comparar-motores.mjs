#!/usr/bin/env node
/**
 * Gera o mesmo vídeo com dois `lib/` e compara quadro a quadro (#2801). Serve para
 * provar um empacotamento novo contra o anterior, ou contra um pacote da dn.ia.
 *
 *   node scripts/comparar-motores.mjs --a <lib antiga> --b lib --midias <pasta> [--projeto p.json] [--minimo 0.99]
 *
 * Sem `--projeto`, usa o projeto de teste com `fala-1min.mp4` (testes/gerar-amostras.mjs).
 */
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { projetoCheio } from "../testes/projeto-de-teste.mjs";
import { RAIZ, motor, rodar } from "../testes/rodar-motor.mjs";

const op = (n, padrao) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : padrao; };
const [a, b, midias] = ["a", "b", "midias"].map((n) => { const v = op(n); if (!v) { console.error(`falta --${n}`); process.exit(2); } return resolve(v); });
const minimo = Number(op("minimo", "0.99"));

// Dentro da pasta do motor, para o Node achar o node_modules subindo.
const obra = mkdtempSync(join(RAIZ, ".obra-"));
try {
  const projeto = join(obra, "projeto.json");
  if (op("projeto")) copyFileSync(resolve(op("projeto")), projeto); else writeFileSync(projeto, JSON.stringify(projetoCheio("fala-1min.mp4")));
  const videos = await Promise.all([a, b].map(async (lib, i) => {
    const casa = join(obra, `motor-${i}`), saida = join(obra, `${i}.mp4`);
    mkdirSync(casa);
    for (const f of ["motor.mjs", "ffmpeg-opcoes.mjs", "package.json"]) copyFileSync(join(RAIZ, f), join(casa, f));
    cpSync(lib, join(casa, "lib"), { recursive: true });
    cpSync(join(RAIZ, "sons"), join(casa, "sons"), { recursive: true });
    await motor({ projeto, midias, saida, trabalho: join(casa, "obra"), fontes: resolve(op("fontes", join(RAIZ, "fontes"))) }, casa);
    return saida;
  }));
  const notas = join(obra, "ssim.txt");
  await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", videos[0], "-i", videos[1], "-lavfi", "ssim=stats_file=ssim.txt", "-f", "null", "-"], { cwd: obra });
  const quadros = readFileSync(notas, "utf8").trim().split("\n").map((l) => Number(/All:([\d.]+)/.exec(l)[1]));
  const pior = Math.min(...quadros), qual = quadros.indexOf(pior);
  const ok = pior >= minimo;
  console.log(JSON.stringify({ ok, quadros: quadros.length, pior, segundo_do_pior: +(qual / 30).toFixed(2), media: +(quadros.reduce((x, y) => x + y, 0) / quadros.length).toFixed(5) }));
  if (op("guardar")) for (const [i, v] of videos.entries()) copyFileSync(v, join(resolve(op("guardar")), `motor-${i ? "b" : "a"}.mp4`));
  process.exitCode = ok ? 0 : 1;
} finally {
  // o Chrome demora a soltar os arquivos no Windows
  try { rmSync(obra, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.error(`apague à mão: ${obra} (${e.code})`); }
}
