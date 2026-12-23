#!/usr/bin/env node
// Biblioteca de música CC0 (07/10, pedido do Rodrigo): faixas instrumentais em domínio público (CC0 1.0), uso
// comercial liberado e sem crédito obrigatório. Fontes: Loyalty Freak Music, Komiku e HoliznaCC0, pelo espelho
// do Free Music Archive no Internet Archive (a licença está no registro de cada álbum: `pagina` em
// musicas-cc0.json). Nada de música do CapCut ou de outra biblioteca com licença só de uso no app.
//
// Idempotente: faixa que já está na biblioteca (mesma `fonte`) é pulada. Volume igualado (-18 LUFS) para todas
// entrarem parecidas sob a voz; as longas (meditação) são cortadas com fade. Roda como root na VPS do dn.estudio:
//   node instalar-musicas-cc0.mjs [--dados /var/lib/hs-estudio]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf("--dados");
const DADOS = i > 0 ? process.argv[i + 1] : "/var/lib/hs-estudio";
const PASTA = join(DADOS, "biblioteca", "musicas");
const ARQ = join(DADOS, "biblioteca", "biblioteca.json");
mkdirSync(PASTA, { recursive: true });

const lista = JSON.parse(readFileSync(join(AQUI, "musicas-cc0.json"), "utf8"));
const biblioteca = existsSync(ARQ) ? JSON.parse(readFileSync(ARQ, "utf8")) : [];
const ja = new Set(biblioteca.map((m) => m.fonte).filter(Boolean));
let novas = 0, falhas = 0;

for (const f of lista) {
  if (ja.has(f.fonte)) continue;
  const id = `mu-${randomUUID().slice(0, 8)}`, arquivo = `${id}.mp3`;
  const tmp = join(PASTA, `.${id}.baixando`);
  try {
    execFileSync("curl", ["-sSfL", "--retry", "3", "-o", tmp, f.fonte], { stdio: ["ignore", "ignore", "pipe"], timeout: 180_000 });
    if (createHash("sha256").update(readFileSync(tmp)).digest("hex") !== f.sha256) throw Error("a soma não confere (sha256)"); // HS.OS
    // só o áudio (08/10): a capa do álbum embutida fazia o dn.estudio ler a música como vídeo e travar a prévia
    const filtro = ["loudnorm=I=-18:TP=-1.5:LRA=11"];
    if (f.corte) filtro.unshift(`afade=t=out:st=${f.corte - 4}:d=4`);
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", tmp, ...(f.corte ? ["-t", String(f.corte)] : []),
      "-map", "0:a:0", "-vn", "-af", filtro.join(","), "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "192k", join(PASTA, arquivo)], { timeout: 300_000 });
    const duracao = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(PASTA, arquivo)]).toString().trim());
    biblioteca.push({ id, arquivo, nome: f.nome, artista: f.artista, humor: f.humor.split(","), licenca: `${f.licenca} · ${f.pagina}`,
      duracao: Math.round(duracao * 10) / 10, por: "HS.OS", quando: new Date().toISOString(), fonte: f.fonte });
    writeFileSync(ARQ, JSON.stringify(biblioteca, null, 1)); // a cada faixa: se cair no meio, o que entrou fica
    novas++;
    console.log(`+ ${f.nome} (${f.artista}) ${Math.round(duracao)} s`);
  } catch (e) {
    falhas++;
    console.error(`x ${f.nome}: ${String(e.stderr || e.message).trim().split("\n").pop()}`);
  } finally {
    rmSync(tmp, { force: true });
  }
}
// roda como root, mas quem lê e edita a biblioteca é o serviço (dono da pasta de dados)
const dono = statSync(DADOS);
if (process.getuid?.() === 0) execFileSync("chown", ["-R", `${dono.uid}:${dono.gid}`, join(DADOS, "biblioteca")]);
console.log(`biblioteca: ${biblioteca.length} músicas (${novas} novas${falhas ? `, ${falhas} falharam` : ""})`);
