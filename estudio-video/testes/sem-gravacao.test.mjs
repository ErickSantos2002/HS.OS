/**
 * Vídeo que não parte de uma pessoa falando (#2801, entrega 4): só de animação, e de produto, com a gravação da tela.
 * O serviço inteiro, com ffmpeg e Chrome de verdade, pela mesma porta que a Cora usa. SAIDA=<pasta> guarda os vídeos.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { ffprobe } from "./rodar-motor.mjs";
import { comServico } from "./rodar-servico.mjs";

let pasta;
before(() => { pasta = mkdtempSync(join(tmpdir(), "sem-gravacao-")); });
after(() => rmSync(pasta, { recursive: true, force: true, maxRetries: 5 }));

const certo = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 800)); return r; };
async function pronto(api, projeto, trabalho) {
  for (let i = 0; i < 240; i++) {
    const r = certo(await api({ acao: "estado", projeto, trabalho }));
    const estado = r.trabalho?.estado ?? r.estado;
    if (estado === "pronto") return r;
    assert.notEqual(estado, "falhou", JSON.stringify(r).slice(0, 800));
    await new Promise((ok) => setTimeout(ok, 500));
  }
  throw Error("não terminou em 2 minutos");
}

/** Cria o vídeo sem gravação, põe os efeitos em sequência e devolve o final. */
async function montar({ api, dados }, nome, so_motion, pecas, midias) {
  const novo = certo(await api({ acao: "novo", nome, so_motion }));
  await pronto(api, novo.projeto, novo.trabalho);
  if (midias) { const a = certo(await api({ acao: "anexar", projeto: novo.projeto, midias })); if (a.trabalho) await pronto(api, novo.projeto, a.trabalho); }
  const lido = certo(await api({ acao: "ler", projeto: novo.projeto }));
  const ancora = lido.cenas[0].pedacos[0].id;
  let t = 0;
  const operacoes = pecas.map(([receita, duracao, parametros]) => { const o = { tipo: "efeito", receita, ancora, deslocamento: t, duracao, parametros }; t += duracao; return o; });
  const feito = certo(await api({ acao: "operar", projeto: novo.projeto, operacoes }));
  const g = certo(await api({ acao: "gerar", projeto: novo.projeto, modo: "final", confirmar: "sim" }));
  await pronto(api, novo.projeto, g.trabalho);
  const saidas = join(dados, "projetos", novo.projeto, "saidas"), arquivo = join(pasta, `${nome}.mp4`);
  copyFileSync(join(saidas, readdirSync(saidas).find((f) => /final.*\.mp4$/.test(f))), arquivo);
  if (process.env.SAIDA) copyFileSync(arquivo, join(process.env.SAIDA, `${nome}.mp4`));
  return { arquivo, feito, lido };
}

/** Quanto o quadro varia (0 = liso). O fundo sozinho dá 0: cena que não desenhou aparece aqui. */
function desenho(arquivo, t) {
  const q = execFileSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", arquivo, "-frames:v", "1", "-vf", "scale=160:-2,format=gray", "-f", "rawvideo", "-"]);
  return Math.max(...q) - Math.min(...q);
}

describe("vídeo sem gravação", { concurrency: 2 }, () => {
  test("só de animação: cenas do catálogo e do Motion, em sequência", async () => {
    await comServico(async (s) => {
      const { arquivo } = await montar(s, "so-animacao", { duracao: 13, fundo: "#0E1B2B", formato: "9:16" }, [
        ["motion", 4, { modelo: "gancho", campos_motion: [] }],
        ["cena-pronta", 5, { cena: "three-steps", props: JSON.stringify({ eyebrow: "Espaço confinado", outcome: "Equipe pronta para entrar",
          steps: [{ title: "Medir", detail: "O ar, antes da entrada" }, { title: "Conferir", detail: "Detector e certificado" }, { title: "Entrar", detail: "Com vigia do lado de fora" }] }) }],
        ["frase-grande", 4, { titulo: "Meça antes de entrar", destaque: "antes" }],
      ]);
      const v = await ffprobe(arquivo);
      assert.deepEqual([v.video.width, v.video.height], [1080, 1920]);
      assert.ok(Math.abs(v.duracao - 13) <= 0.1, `duração ${v.duracao}`);
      for (const t of [2.5, 7, 11.5]) assert.ok(desenho(arquivo, t) > 100, `nada desenhado em ${t} s`);
    });
  });

  test("de produto: a gravação da tela no cartão, com abertura e fecho", async () => {
    const tela = process.env.TELA ?? join(pasta, "tela.mp4");
    if (!process.env.TELA) execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1280x800:d=8:r=30", "-pix_fmt", "yuv420p", tela]);
    await comServico(async (s) => {
      const { arquivo } = await montar(s, "de-produto", { duracao: 12, fundo: "#F1F5F9", formato: "16:9" }, [
        ["letreiro-de-produto", 3, { titulo: "O vídeo da obra, pronto no mesmo dia", destaque: "pronto" }],
        ["tela-de-produto", 6, { midia: "m2", titulo: "Escolha a animação e troque o texto", destaque: "animação", selo: "HS.Estúdio", areas: "0: 0 0 1 1 | 2.5: 0.04 0.1 0.5 0.65" }],
        ["letreiro-de-produto", 3, { titulo: "HS.Estúdio", subtitulo: "Vídeo de segurança, feito por quem é da área" }],
      ], [{ caminho: tela }]);
      const v = await ffprobe(arquivo);
      assert.deepEqual([v.video.width, v.video.height], [1920, 1080]);
      assert.ok(Math.abs(v.duracao - 12) <= 0.1, `duração ${v.duracao}`);
      for (const t of [2, 6, 11]) assert.ok(desenho(arquivo, t) > 100, `nada desenhado em ${t} s`);
    });
  });
});
