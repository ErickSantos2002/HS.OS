/**
 * O motor inteiro, com ffmpeg e Chrome de verdade (#2801).
 *
 *   node --test testes/ponta-a-ponta.test.mjs
 *
 * ESTUDIO_AMOSTRAS   pasta dos vídeos de teste (padrão: temporária; gera o que faltar)
 * ESTUDIO_PYTHON     Python com faster-whisper; sem ele, os testes de análise são pulados
 * ESTUDIO_MODELO     modelo de fala dos testes de análise (padrão: small)
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { gerar, MARCAS } from "./gerar-amostras.mjs";
import { projetoCheio, projetoSimples } from "./projeto-de-teste.mjs";
import { ffprobe, motor, RAIZ, rodar } from "./rodar-motor.mjs";

const AMOSTRAS = process.env.ESTUDIO_AMOSTRAS ?? join(tmpdir(), "hs-estudio-amostras");
const PYTHON = process.env.ESTUDIO_PYTHON;
const obra = mkdtempSync(join(tmpdir(), "ponta-a-ponta-"));
before(() => gerar(AMOSTRAS, ["fala-1min.mp4", "rotacionado.mov", "fps-variavel.mp4", "sem-fala.mp4", "sem-som.mp4"]));
after(() => rmSync(obra, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }));

async function gerarVideo(nome, projeto, opcoes = {}) {
  const arquivo = join(obra, `${nome}.json`), saida = join(obra, `${nome}.mp4`);
  writeFileSync(arquivo, JSON.stringify(projeto));
  await motor({ projeto: arquivo, midias: AMOSTRAS, saida, trabalho: join(obra, nome), ...opcoes });
  return saida;
}

/** Cor média (r, g, b) de uma faixa horizontal do quadro no segundo `t`; `topo` e `altura` em fração. */
async function cor(video, t, topo, altura) {
  const { stdout } = await rodar("ffmpeg", ["-v", "error", "-ss", String(t), "-i", video, "-frames:v", "1",
    "-vf", `crop=iw:ih*${altura}:0:ih*${topo},scale=1:1:flags=area,format=rgb24`, "-f", "rawvideo", "-"], { encoding: "buffer" });
  return [...stdout];
}

/** Segundos em que a tela pisca e em que o bipe começa. */
async function marcas(video) {
  const { stdout: luz } = await rodar("ffmpeg", ["-v", "error", "-i", video, "-vf", "fps=60,scale=1:1:flags=area,format=gray", "-f", "rawvideo", "-"], { encoding: "buffer" });
  const { stdout: som } = await rodar("ffmpeg", ["-v", "error", "-i", video, "-ac", "1", "-ar", "8000", "-af", "bandpass=f=1000:w=200", "-f", "s16le", "-"], { encoding: "buffer", maxBuffer: 1e8 });
  const inicios = (n, seg, ligado) => { const r = []; for (let i = 1; i < n; i++) if (ligado(i) && !ligado(i - 1)) r.push(i * seg); return r; };
  const energia = (i) => { let e = 0; for (let k = 0; k < 80; k++) e += Math.abs(som.readInt16LE((i * 80 + k) * 2)); return e / 80; };
  const picos = Array.from({ length: Math.floor(som.length / 160) }, (_, i) => energia(i)), corte = Math.max(...picos) / 3;
  return { imagem: inicios(luz.length, 1 / 60, (i) => luz[i] > 225), som: inicios(picos.length, 0.01, (i) => picos[i] > corte) };
}

const seisSegundos = (arquivo, resto = {}) => projetoSimples({ arquivo, duracao: 10, comFala: false, trechos: [[0, 8]], ...resto });

describe("o motor entrega um vídeo que abre", { concurrency: 2 }, () => {
  for (const [modo, opcoes, duracao] of [["previa", {}, 10], ["final", {}, 10], ["amostra", { de: 2, ate: 5 }, 3]]) {
    test(modo, async () => {
      const v = await ffprobe(await gerarVideo(`fala-${modo}`, projetoCheio("fala-1min.mp4"), { modo, ...opcoes }));
      assert.equal(v.video.codec_name, "h264"); assert.equal(v.audio.codec_name, "aac");
      assert.ok(Math.abs(v.duracao - duracao) <= 0.1, `duração ${v.duracao}, esperada ${duracao}`);
      assert.ok(v.video.height > v.video.width);
      if (modo !== "previa") assert.deepEqual([v.video.width, v.video.height], [1080, 1920]);
    });
  }
});

describe("vídeo de celular", { concurrency: 2 }, () => {
  test("gravado deitado com marca de girar sai em pé", async () => {
    const v = await gerarVideo("rotacionado", seisSegundos("rotacionado.mov"), { modo: "previa" });
    const [r, , b] = await cor(v, 1, 0, 0.1), [r2, , b2] = await cor(v, 1, 0.9, 0.1);
    assert.ok(r > 180 && b < 80, `o topo deveria ser vermelho, veio ${r},${b}`);
    assert.ok(b2 > 180 && r2 < 80, `a base deveria ser azul, veio ${r2},${b2}`);
  });
  test("com quadros por segundo variáveis, som e imagem seguem juntos", async () => {
    const video = await gerarVideo("fps", seisSegundos("fps-variavel.mp4"), { modo: "final" });
    const m = await marcas(video);
    assert.equal(m.imagem.length, MARCAS.length, `piscadas em ${m.imagem}`); assert.equal(m.som.length, MARCAS.length, `bipes em ${m.som}`);
    MARCAS.forEach((t, i) => {
      assert.ok(Math.abs(m.imagem[i] - m.som[i]) <= 0.1, `marca ${t}: imagem ${m.imagem[i]}, som ${m.som[i]}`);
      assert.ok(Math.abs(m.imagem[i] - t) <= 0.1, `marca ${t} apareceu em ${m.imagem[i]}`);
    });
    const v = await ffprobe(video);
    assert.ok(Math.abs(Number(v.video.duration) - Number(v.audio.duration)) <= 0.1);
  });
  test("sem trilha de som gera o vídeo", async () => {
    const v = await ffprobe(await gerarVideo("mudo", seisSegundos("sem-som.mp4"), { modo: "previa" }));
    assert.ok(Math.abs(v.duracao - 8) <= 0.1, `duração ${v.duracao}`);
  });
});

describe("análise", { skip: PYTHON ? false : "defina ESTUDIO_PYTHON (com faster-whisper) para rodar" }, () => {
  const analisar = async (nome, pasta = AMOSTRAS) => {
    const saida = join(obra, `${nome}.analise.json`);
    await rodar(PYTHON, [join(RAIZ, "analise/analisar.py"), "--midia", join(pasta, nome), "--id", "m1", "--saida", saida,
      "--modelo", process.env.ESTUDIO_MODELO ?? "small", "--threads", "4"], { maxBuffer: 1e8, env: { ...process.env, PYTHONUTF8: "1" } });
    return JSON.parse(readFileSync(saida, "utf8"));
  };
  // sem-fala: o bipe basta para o Whisper inventar frase com as palavras de `--termos`
  test("retranscrever um trecho sem voz não inventa palavra", async () => {
    const { stdout } = await rodar(PYTHON, [join(RAIZ, "analise/retranscrever.py"), "--midia", join(AMOSTRAS, "sem-fala.mp4"), "--de", "0", "--ate", "10", "--modelo", process.env.ESTUDIO_MODELO ?? "small", "--threads", "4"], { env: { ...process.env, PYTHONUTF8: "1" } });
    assert.deepEqual(JSON.parse(stdout.trim().split("\n").at(-1)).palavras, []);
  });
  test("examinar um trecho sem voz não inventa palavra", async () => {
    const janelas = join(obra, "janelas.json"); writeFileSync(janelas, JSON.stringify([{ id: "a", de: 0, ate: 10 }]));
    const { stdout } = await rodar(PYTHON, [join(RAIZ, "analise/examinar.py"), "--midia", join(AMOSTRAS, "sem-fala.mp4"), "--janelas", janelas, "--retranscrever", "--modelo", process.env.ESTUDIO_MODELO ?? "small", "--threads", "4"], { maxBuffer: 1e8, env: { ...process.env, PYTHONUTF8: "1" } });
    assert.deepEqual(JSON.parse(stdout.trim().split("\n").at(-1))[0].palavras, []);
  });
  test("transcreve a fala em português", async () => {
    // 25 s bastam para provar o caminho; o vídeo inteiro é medido na VPS (medir.mjs)
    await rodar("ffmpeg", ["-v", "error", "-y", "-i", join(AMOSTRAS, "fala-1min.mp4"), "-t", "25", "-c", "copy", join(obra, "fala.mp4")]);
    const a = await analisar("fala.mp4", obra);
    const texto = a.frases.map((f) => f.texto).join(" ").toLowerCase();
    for (const palavra of ["detector", "calibração", "supervisor"]) assert.ok(texto.includes(palavra), `faltou "${palavra}" em: ${texto}`);
  });
  for (const nome of ["sem-fala.mp4", "sem-som.mp4"]) {
    test(`${nome}: termina sem inventar frase`, async () => assert.deepEqual((await analisar(nome)).frases, []));
  }
});
