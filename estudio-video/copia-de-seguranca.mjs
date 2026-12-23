#!/usr/bin/env node
// Cópia de segurança do HS.Estúdio (#2801). Toda noite: as receitas dos projetos (e da lixeira), as bibliotecas e os
// finais. Originais não vão: podem ter 8 GB cada.
//
//   node copia-de-seguranca.mjs --dados /var/lib/hs-estudio            tudo (o timer hs-estudio-copia)
//   node copia-de-seguranca.mjs --dados ... --final <projeto>          só o final, assim que ele fica pronto
//
// ⚠️ Esta máquina não tem credencial do R2: pede à API (HSOS_PONTE_URL + /copia) um endereço assinado por arquivo.
// O nome do objeto é o SHA-256 dele, e a API não assina por cima do que já existe.
import { createHash } from "node:crypto";
import { createReadStream, existsSync, lstatSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { request as http } from "node:http";
import { request as https } from "node:https";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";

const lerJson = (arq, padrao) => { try { return JSON.parse(readFileSync(arq, "utf8")); } catch { return padrao; } };
const gravarJson = (arq, v) => { writeFileSync(`${arq}.tmp`, JSON.stringify(v)); renameSync(`${arq}.tmp`, arq); };
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const MARCA = "final-copia.json";
/** Teto de um envio só do R2 (`TAMANHO_MAXIMO` em `backend/app/estudio/copia.py`). */
const TETO = Number(process.env.ESTUDIO_COPIA_TETO || 5_000_000_000);
const BIBLIOTECAS = ["biblioteca", "gabaritos", "consentimentos"];
const FORA = new Set(["oauth.json", "copia.json", "banco.json"]);

/** A marca "este final já está na cópia", ou null. Sem ela a limpeza de 14 dias não apaga o final. */
export function finalGuardado(dir, final = lerJson(join(dir, "estado-saidas.json"), {}).final) {
  const m = lerJson(join(dir, MARCA), null);
  return final && m && m.arquivo === final.arquivo && m.quando === final.quando ? m : null;
}

function configuracao() {
  const base = String(process.env.HSOS_PONTE_URL || "").trim().replace(/\/$/, ""), segredo = process.env.AGENT_REPLY_WEBHOOK_SECRET;
  if (!base || !segredo) throw Error("faltam HSOS_PONTE_URL e AGENT_REPLY_WEBHOOK_SECRET em /etc/hs-estudio.env");
  return { base, segredo };
}
export async function pedirApi(acao, corpo) {
  const { base, segredo } = configuracao();
  for (let vez = 1; ; vez++) {
    let r;
    try {
      r = await fetch(`${base}/copia/${acao}`, { method: "POST", headers: { "content-type": "application/json", "x-webhook-secret": segredo }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(90_000) });
      const j = await r.json().catch(() => null);
      if (r.ok && j) return j;
      const d = j?.detail;
      throw Object.assign(Error(`a API respondeu ${r.status} em ${acao}: ${d?.erro ?? (typeof d === "string" ? d : "sem motivo")}`), { status: r.status, faltam: d?.faltam });
    } catch (e) {
      // 4xx é resposta: repetir não muda. Rede e 5xx podem voltar.
      if ((r && r.status < 500) || vez === 3) throw e;
      await esperar(vez * Number(process.env.ESTUDIO_COPIA_ESPERA_MS || 5000));
    }
  }
}

async function somas(arq) {
  const s = createHash("sha256"), m = createHash("md5");
  await pipeline(createReadStream(arq), async function* (pedacos) { for await (const p of pedacos) { s.update(p); m.update(p); } });
  return { sha256: s.digest("hex"), md5: m.digest("base64") };
}
/** PUT com o tamanho no cabeçalho: o endereço assinado não aceita envio em pedaços (`chunked`). */
function subir(url, arq, { tamanho, md5 }) {
  return new Promise((ok, falha) => {
    const req = (url.startsWith("https:") ? https : http)(url, { method: "PUT", timeout: 120_000,
      headers: { "content-type": "application/octet-stream", "content-length": tamanho, "content-md5": md5 } }, (res) => {
      let t = ""; res.on("data", (d) => { if (t.length < 500) t += d; }).on("end", () => {
        const etag = String(res.headers.etag ?? "").replace(/"/g, "");
        if (res.statusCode !== 200) falha(Error(`o R2 respondeu ${res.statusCode}: ${t.replace(/\s+/g, " ").slice(0, 200)}`));
        else if (etag !== Buffer.from(md5, "base64").toString("hex")) falha(Error("o R2 guardou um conteúdo diferente do enviado"));
        else ok();
      }).on("error", falha);
    });
    req.on("timeout", () => req.destroy(Error("o R2 parou de responder"))).on("error", falha);
    pipeline(createReadStream(arq, tamanho ? { end: tamanho - 1 } : {}), req).catch(falha);
  });
}

const mtimeDe = (s) => Math.round(s.mtimeMs);
/** O arquivo ainda é o que foi somado? Alguém pode editar ou apagar o projeto no meio da cópia. */
const igual = (i) => { const s = ehArquivo(i.arq); return !!s && s.size === i.tamanho && mtimeDe(s) === i.mtime; };

/** Garante que cada arquivo está no R2. `perdidos`: não estão mais em lugar nenhum (só a marca sobrou). `mudou`: algum
 *  arquivo não é mais o que foi somado, e quem chamou tem de somar de novo. */
async function garantir(itens) {
  const porSoma = new Map();
  for (const i of itens) if (!porSoma.has(i.sha256) || (!porSoma.get(i.sha256).arq && i.arq)) porSoma.set(i.sha256, i);
  const unicos = [...porSoma.values()], perdidos = new Set();
  let enviados = 0, bytes = 0, mudou = false;
  for (let n = 0; n < unicos.length; n += 100) {
    const lote = unicos.slice(n, n + 100);
    const pedir = async (de) => (await pedirApi("enviar", { objetos: de.map((i) => ({ sha256: i.sha256, tamanho: i.tamanho, md5: i.md5 })) })).objetos;
    const urls = new Map((await pedir(lote)).map((o) => [o.sha256, o.url]));
    for (const i of lote) {
      let url = urls.get(i.sha256);
      if (!url) continue;
      if (!i.arq) { perdidos.add(i.sha256); continue; }
      for (let vez = 1; url; vez++) {
        if (!igual(i)) { mudou = true; break; }
        try { await subir(url, i.arq, i); enviados++; bytes += i.tamanho; break; }
        catch (e) {
          if (!igual(i)) { mudou = true; break; }
          if (vez === 3) throw Error(`${i.caminho}: ${e.message}`);
          await esperar(vez * Number(process.env.ESTUDIO_COPIA_ESPERA_MS || 5000));
          url = (await pedir([i]))[0].url; // o envio pode ter chegado e só a resposta se perdido
        }
      }
    }
  }
  return { perdidos, enviados, bytes, mudou };
}

const ehArquivo = (arq) => { try { const s = lstatSync(arq); return s.isFile() ? s : null; } catch { return null; } };
function* andar(dir, caminho) {
  for (const e of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
    if (e.isDirectory()) yield* andar(join(dir, e.name), `${caminho}/${e.name}`);
    else if (e.isFile()) yield `${caminho}/${e.name}`;
  }
}
const descartavel = (nome) => /\.(tmp|parcial)$/.test(nome) || /^(tmp-|\.)/.test(nome);

/** Os caminhos (com "/") do que entra na cópia, e o final de cada projeto. */
export function oQueCopiar(dados) {
  const arquivos = readdirSync(dados).filter((f) => f.endsWith(".json") && !FORA.has(f) && !descartavel(f) && ehArquivo(join(dados, f)));
  for (const b of BIBLIOTECAS) for (const c of andar(join(dados, b), b)) if (!descartavel(c.split("/").pop())) arquivos.push(c);
  const finais = [];
  for (const raiz of ["projetos", "lixeira"]) for (const id of existsSync(join(dados, raiz)) ? readdirSync(join(dados, raiz)) : []) {
    const dir = join(dados, raiz, id);
    if (!lstatSync(dir).isDirectory()) continue;
    for (const f of readdirSync(dir)) if (!descartavel(f) && f !== MARCA && ehArquivo(join(dir, f))) arquivos.push(`${raiz}/${id}/${f}`);
    const final = lerJson(join(dir, "estado-saidas.json"), {}).final;
    if (!final || !/^saidas\/[^/\\]+$/.test(String(final.arquivo))) continue;
    if (final.capa && /^saidas\/[^/\\]+$/.test(final.capa) && ehArquivo(join(dir, final.capa))) arquivos.push(`${raiz}/${id}/${final.capa}`);
    finais.push({ dir, final, caminho: `${raiz}/${id}/${final.arquivo}` });
  }
  return { arquivos, finais };
}

/** O final de um projeto como item da cópia: o arquivo ou, se a limpeza já o tirou, o que a marca diz dele. */
async function itemDoFinal({ dir, final, caminho }) {
  const arq = join(dir, final.arquivo), s = ehArquivo(arq), marca = finalGuardado(dir, final);
  if (!s) return marca ? { caminho, sha256: marca.sha256, md5: marca.md5, tamanho: marca.tamanho, mtime: marca.mtime, dir } : null;
  const mtime = mtimeDe(s);
  if (s.size > TETO) return { caminho, arq, tamanho: s.size, grande: true };
  if (marca && marca.tamanho === s.size && marca.mtime === mtime) return { caminho, arq, sha256: marca.sha256, md5: marca.md5, tamanho: s.size, mtime, dir };
  return { caminho, arq, ...(await somas(arq)), tamanho: s.size, mtime, dir, marcar: final };
}
const marcar = (i) => { if (i.marcar && existsSync(i.dir)) gravarJson(join(i.dir, MARCA), { arquivo: i.marcar.arquivo, quando: i.marcar.quando, sha256: i.sha256, md5: i.md5, tamanho: i.tamanho, mtime: i.mtime }); };

export async function copiarFinal(dados, projeto) {
  if (!/^[a-z0-9-]{3,64}$/.test(projeto)) throw Error("projeto inválido");
  const dir = join(dados, "projetos", projeto), final = lerJson(join(dir, "estado-saidas.json"), {}).final;
  if (!final || !/^saidas\/[^/\\]+$/.test(String(final.arquivo))) throw Error(`${projeto} não tem final`);
  const i = await itemDoFinal({ dir, final, caminho: `projetos/${projeto}/${final.arquivo}` });
  if (!i?.arq) throw Error(`o final de ${projeto} não está mais aqui`);
  if (i.grande) throw Error(`o final de ${projeto} passa de ${TETO / 1e9} GB e não cabe na cópia`);
  const { bytes, mudou } = await garantir([i]);
  if (mudou) throw Error(`o final de ${projeto} mudou durante a cópia`);
  marcar(i);
  return { projeto, bytes };
}

export async function copiarTudo(dados) {
  // soma guardada por caminho: só relê o que mudou de tamanho ou de data
  const ARQ = join(dados, "copia.json");
  let somados = lerJson(ARQ, {}), itens, r, enviados = 0, bytes = 0;
  for (let vez = 1; ; vez++) {
    const { arquivos, finais } = oQueCopiar(dados), agora = {};
    itens = [];
    for (const caminho of arquivos) {
      const arq = join(dados, caminho), s = ehArquivo(arq);
      if (!s) continue; // saiu entre a lista e aqui
      if (s.size > TETO) { itens.push({ caminho, arq, tamanho: s.size, grande: true }); continue; }
      const v = somados[caminho], mtime = mtimeDe(s);
      const soma = v && v.tamanho === s.size && v.mtime === mtime ? { sha256: v.sha256, md5: v.md5 } : await somas(arq).catch((e) => { if (e.code === "ENOENT") return null; throw e; });
      if (!soma) continue;
      agora[caminho] = { tamanho: s.size, mtime, ...soma };
      itens.push({ caminho, arq, ...agora[caminho] });
    }
    for (const f of finais) { const i = await itemDoFinal(f); if (i) itens.push(i); }
    somados = agora;
    r = await garantir(itens.filter((i) => !i.grande));
    enviados += r.enviados; bytes += r.bytes;
    if (!r.mudou) break;
    if (vez === 5) throw Error("os arquivos não pararam de mudar durante a cópia");
  }
  const bons = itens.filter((i) => !i.grande && (i.arq || !r.perdidos.has(i.sha256)));
  await pedirApi("fechar", { arquivos: bons.map(({ caminho, sha256, tamanho, mtime }) => ({ caminho, sha256, tamanho, mtime })) });
  bons.forEach(marcar);
  gravarJson(ARQ, somados);
  // o resto já está a salvo; o que ficou de fora sai como falha, para alguém ver
  const grandes = itens.filter((i) => i.grande), sumidos = itens.filter((i) => !i.arq && r.perdidos.has(i.sha256));
  for (const i of sumidos) rmSync(join(i.dir, MARCA), { force: true });
  const nomes = (l) => l.map((i) => i.caminho).join(", ").slice(0, 180);
  const faltou = [grandes.length && `passam de ${TETO / 1e9} GB e não cabem: ${nomes(grandes)}`, sumidos.length && `final que não está mais nem aqui nem na cópia: ${nomes(sumidos)}`].filter(Boolean);
  if (faltou.length) throw Error(`a cópia foi feita, menos ${grandes.length + sumidos.length} arquivo(s). ${faltou.join("; ")}`);
  return { arquivos: bons.length, enviados, bytes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = {};
  for (let i = 2; i < process.argv.length; i += 2) arg[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
  const dados = resolve(arg.dados ?? "/var/lib/hs-estudio");
  try { console.log(`cópia: ${JSON.stringify(arg.final ? await copiarFinal(dados, arg.final) : await copiarTudo(dados))}`); }
  catch (e) {
    console.error(`cópia falhou: ${e.message}`);
    // só a da noite avisa: ela é que o guardião cobra, e tenta de novo o final que ficou
    if (!arg.final) await pedirApi("falhou", { motivo: e.message }).catch((x) => console.error(`e não consegui avisar: ${x.message}`));
    process.exitCode = 1;
  }
}
