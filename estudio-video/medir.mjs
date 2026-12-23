#!/usr/bin/env node
/**
 * Mede o motor nesta máquina: uma linha JSON por vídeo, com tempo, pico de memória e
 * de swap da análise, da prévia e do final, e o disco usado (#2801).
 *
 *   node medir.mjs --videos a.mp4,b.mp4 --python venv/bin/python [--modelo medium] [--nucleos N]
 *                  [--chromium caminho] [--fontes pasta] [--trabalho pasta]
 *
 * A memória é a da máquina inteira durante a etapa, menos a de antes dela: soma ffmpeg,
 * Chrome e Python. Meça com o serviço parado de trabalhar. Para medir com o mesmo teto do
 * serviço, na VPS:
 *   cd /opt/hs-estudio && systemd-run --pty -p MemoryMax=75% node/bin/node $PWD/medir.mjs \
 *     --videos /caminho/a.mp4 --python $PWD/venv/bin/python --trabalho /var/lib/hs-estudio/medir
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism, freemem, tmpdir, totalmem } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { aplicar, novoProjeto } from "./lib/video.mjs";
import { ambienteDosModelos } from "./modelos.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const op = (n, padrao) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : padrao; };
if (!op("videos") || !op("python")) { console.error("uso: medir.mjs --videos a.mp4,b.mp4 --python <python com faster-whisper>"); process.exit(2); }
const MODELO = op("modelo", "medium"), NUCLEOS = op("nucleos", String(availableParallelism()));
const r1 = (x) => Math.round(x * 10) / 10;

/** MB em uso agora. No Linux, o cache de disco não conta como memória usada. */
function uso() {
  try {
    const m = Object.fromEntries(readFileSync("/proc/meminfo", "utf8").split("\n").map((l) => l.split(/:\s+/)).filter((x) => x[1]).map(([k, v]) => [k, parseInt(v) / 1024]));
    return { memoria: m.MemTotal - m.MemAvailable, swap: m.SwapTotal - m.SwapFree };
  } catch { return { memoria: (totalmem() - freemem()) / 1048576, swap: null }; }
}

async function etapa(cmd, args) {
  const antes = uso(), pico = { ...antes }, inicio = Date.now();
  const olhar = setInterval(() => { const u = uso(); for (const k of ["memoria", "swap"]) if (u[k] > pico[k]) pico[k] = u[k]; }, 200);
  try {
    const erro = await new Promise((ok) => {
      const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, ...ambienteDosModelos(AQUI), PYTHONUTF8: "1" } });
      let fim = ""; p.stderr.on("data", (d) => { fim = (fim + d).slice(-600); });
      p.on("error", (e) => ok(e.message)); p.on("close", (c, sinal) => ok(c === 0 ? null : `parou (${sinal ?? c}): ${fim.trim()}`));
    });
    if (erro) throw Error(erro);
  } finally { clearInterval(olhar); }
  return { segundos: r1((Date.now() - inicio) / 1000), memoria_mb: Math.round(pico.memoria - antes.memoria), swap_mb: pico.swap === null ? null : Math.round(pico.swap - antes.swap) };
}

const tamanho = (pasta) => readdirSync(pasta, { withFileTypes: true, recursive: true }).filter((x) => x.isFile()).reduce((s, x) => s + statSync(join(x.parentPath, x.name)).size, 0);

async function medir(video) {
  const r = { video: basename(video), ok: false, modelo: MODELO, nucleos: Number(NUCLEOS) };
  mkdirSync(resolve(op("trabalho", tmpdir())), { recursive: true });
  const obra = mkdtempSync(join(resolve(op("trabalho", tmpdir())), "medir-"));
  try {
    if (!existsSync(video)) throw Error(`não achei ${video}`);
    const saida = join(obra, "analise.json");
    r.analise = await etapa(op("python"), [join(AQUI, "analise/analisar.py"), "--midia", video, "--id", "m1", "--saida", saida, "--modelo", MODELO, "--threads", NUCLEOS]);
    const a = JSON.parse(readFileSync(saida, "utf8"));
    r.duracao = a.duracao; r.frases = a.frases.length;
    let p = novoProjeto({ id: "medida", nome: "Medida", briefing: { formato: "9:16" },
      midias: [{ id: "m1", arquivo: basename(video), tipo: "video", duracao: a.duracao, largura: a.largura, altura: a.altura, fps: a.fps, transcricao: a.palavras }] });
    p = aplicar(p, { tipo: "montar", cenas: [{ nome: "Tudo", pedacos: [{ midia: "m1", de: 0, ate: a.duracao }] }] }, "medir", new Date().toISOString()).projeto;
    const projeto = join(obra, "projeto.json"); writeFileSync(projeto, JSON.stringify(p));
    for (const modo of ["previa", "final"]) {
      r[modo] = await etapa(process.execPath, [join(AQUI, "motor.mjs"), "--projeto", projeto, "--midias", dirname(video), "--saida", join(obra, `${modo}.mp4`), "--modo", modo,
        "--trabalho", join(obra, modo), "--manter", "--threads", NUCLEOS, "--nice", "0", "--fontes", resolve(op("fontes", join(AQUI, "fontes"))),
        ...(op("chromium") ? ["--chromium", op("chromium")] : [])]);
    }
    r.disco_mb = Math.round(tamanho(obra) / 1048576);
    r.ok = true;
  } catch (e) { r.erro = String(e.message).slice(0, 800); process.exitCode = 1; }
  finally { rmSync(obra, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
  return r;
}

// um de cada vez: juntos, um atrapalharia a medida do outro
for (const v of op("videos").split(",")) console.log(JSON.stringify(await medir(resolve(v))));
