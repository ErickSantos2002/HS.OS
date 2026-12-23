#!/usr/bin/env node
/**
 * Vídeos de teste do estúdio (#2801), feitos só com ffmpeg e voz sintética: ninguém
 * real aparece ou fala. Vídeo não entra no repositório; este script os refaz.
 *
 *   node gerar-amostras.mjs --saida <pasta> [--so fala-1min,rotacionado]
 *
 * Topo vermelho e base azul mostram se saiu em pé. Aos 3 s e aos 6 s a tela pisca
 * branca junto de um bipe: é por aí que se mede se som e imagem andam juntos.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const rodar = promisify(execFile);
export const MARCAS = [3, 6];
const ff = (...args) => rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 1e7 });

const FRASES = [
  "Antes de entrar no espaço confinado, a equipe confere o detector de gases.",
  "O primeiro passo é olhar a data da última calibração.",
  "Depois, ligue o aparelho em local ventilado e espere a leitura estabilizar.",
  "Se o alarme tocar, saia do local e avise o supervisor de entrada.",
  "Nunca desligue o detector para economizar bateria durante o trabalho.",
  "A leitura do oxigênio precisa ficar entre dezenove e meio e vinte e três por cento.",
  "Anote o resultado na permissão de entrada, com a hora e o nome do vigia.",
  "Equipamento com sensor vencido volta para a manutenção no mesmo dia.",
];
const ASSUNTOS = ["na caldeira", "no silo", "na galeria", "no tanque", "na tubulação", "no porão", "na caixa de esgoto", "no reator",
  "na câmara fria", "no poço", "na chaminé", "no duto", "na cisterna"];
/** Texto sem frase repetida: a análise marca repetição como take. */
const texto = (voltas) => Array.from({ length: voltas }, (_, v) =>
  FRASES.map((f) => (v ? `${f.slice(0, -1)} ${ASSUNTOS[(v - 1) % ASSUNTOS.length]}.` : f)).join(" ")).join(" ");

async function voz(pasta, nome, voltas) {
  const wav = join(pasta, `${nome}.wav`), txt = join(pasta, `${nome}.txt`);
  if (existsSync(wav)) return wav;
  writeFileSync(txt, texto(voltas), "utf8");
  if (process.platform === "win32") {
    const q = (s) => `'${s.replace(/'/g, "''")}'`;
    await rodar("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer;
      $v = $s.GetInstalledVoices() | ? { $_.VoiceInfo.Culture.Name -eq 'pt-BR' } | select -First 1; if ($v) { $s.SelectVoice($v.VoiceInfo.Name) };
      $s.SetOutputToWaveFile(${q(wav)}); $s.Speak([IO.File]::ReadAllText(${q(txt)}, [Text.Encoding]::UTF8)); $s.Dispose()`]);
  } else {
    await rodar("espeak-ng", ["-v", "pt-br", "-s", "150", "-w", wav, "-f", txt]);
  }
  return wav;
}

const imagem = (w, h, s) => ["-f", "lavfi", "-i", `testsrc2=s=${w}x${h}:r=30:d=${s}`];
/** Faixas do topo e da base, e o clarão das marcas. `deitado` já vem girado, para o celular "virar" depois. */
const desenho = (deitado) => [
  deitado ? "drawbox=x=0:y=0:w=iw/8:h=ih:c=blue:t=fill,drawbox=x=iw*7/8:y=0:w=iw/8:h=ih:c=red:t=fill"
    : "drawbox=x=0:y=0:w=iw:h=ih/8:c=red:t=fill,drawbox=x=0:y=ih*7/8:w=iw:h=ih/8:c=blue:t=fill",
  `drawbox=x=0:y=0:w=iw:h=ih:c=white:t=fill:enable='${MARCAS.map((m) => `between(t,${m},${m + 0.2})`).join("+")}'`].join(",");
const bipes = `aevalsrc='0.8*sin(2*PI*1000*t)*(${MARCAS.map((m) => `between(t,${m},${m + 0.2})`).join("+")})':s=48000:d=10`;
const X264 = ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "26", "-pix_fmt", "yuv420p"];
const AAC = ["-c:a", "aac", "-ar", "48000", "-ac", "2"];

const FAZER = {
  async "fala-1min.mp4"(d, tmp) {
    const v = await voz(tmp, "voz-1", 1);
    await ff(...imagem(1080, 1920, 60), "-i", v, "-vf", desenho(false), "-af", "apad", "-t", "60", ...X264, ...AAC, d);
  },
  async "fala-12min.mp4"(d, tmp) {
    // a imagem é um minuto repetido sem recomprimir; só a fala é toda diferente
    const minuto = join(tmp, "minuto.mp4");
    const [v] = await Promise.all([voz(tmp, "voz-12", 13), ff(...imagem(1080, 1920, 60), "-vf", desenho(false), ...X264, minuto)]);
    await ff("-stream_loop", "12", "-i", minuto, "-i", v, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", "apad", "-t", "720", ...AAC, d);
  },
  async "rotacionado.mov"(d, tmp) {
    const deitado = join(tmp, "deitado.mov");
    await ff(...imagem(1920, 1080, 10), "-f", "lavfi", "-i", bipes, "-vf", desenho(true), "-t", "10", ...X264, ...AAC, deitado);
    await ff("-display_rotation", "90", "-i", deitado, "-c", "copy", d);
  },
  async "fps-variavel.mp4"(d) {
    // some um em cada três quadros no meio do vídeo, como celular no escuro
    await ff(...imagem(1080, 1920, 10), "-f", "lavfi", "-i", bipes, "-vf", `${desenho(false)},select='not(between(t,1,5)*eq(mod(n,3),1))'`,
      "-fps_mode", "vfr", "-t", "10", ...X264, ...AAC, d);
  },
  "sem-fala.mp4": (d) => ff(...imagem(1080, 1920, 10), "-f", "lavfi", "-i", bipes, "-vf", desenho(false), "-t", "10", ...X264, ...AAC, d),
  "sem-som.mp4": (d) => ff(...imagem(1080, 1920, 10), "-vf", desenho(false), ...X264, "-an", d),
};
export const NOMES = Object.keys(FAZER);

/** Gera o que falta. Refazer um: apague o arquivo. */
export async function gerar(saida, so = NOMES) {
  const tmp = join(saida, "partes"); mkdirSync(tmp, { recursive: true });
  await Promise.all(so.map(async (nome) => {
    const destino = join(saida, nome);
    if (existsSync(destino) && statSync(destino).size) return;
    try { await FAZER[nome](destino, tmp); } catch (e) { rmSync(destino, { force: true }); throw e; }
  }));
  return Object.fromEntries(so.map((n) => [n, join(saida, n)]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const op = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!op("saida")) { console.error("falta --saida <pasta fora do repositório>"); process.exit(2); }
  const so = op("so")?.split(",").map((x) => NOMES.find((n) => n.startsWith(x)) ?? x);
  console.log(await gerar(resolve(op("saida")), so));
}
