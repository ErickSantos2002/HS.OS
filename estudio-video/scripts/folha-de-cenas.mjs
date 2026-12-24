/**
 * Desenha cada cena pronta do catálogo em três momentos e diz quais não servem (#2801).
 * Não pode chegar ao vídeo de ninguém: erro, cena vazia, imagem que não existe, arquivo da internet e o nome ou o logo
 * da Remocn (de quem é o catálogo). Texto que a pessoa não consegue trocar aparece em `cenas.json`, em `textos`.
 *
 *   node estudio-video/scripts/folha-de-cenas.mjs <pasta de saída> [chave ...]
 *
 * `MOMENTO=0.85` muda o quadro que fica na folha (0 a 1; normal: 0.55).
 * Grava `cenas-01.png`, `cenas-02.png`… e `cenas.json` com o resultado de cada uma. Sai com 1 se alguma falhar.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { CHROME, RAIZ } from "../testes/rodar-motor.mjs";

const [saida, ...pedidas] = process.argv.slice(2);
if (!saida) throw Error("uso: folha-de-cenas.mjs <pasta de saída> [chave ...]");
const AQUI = dirname(fileURLToPath(import.meta.url)), FRENTE = resolve(AQUI, "../../frontend");
const { build } = await import(pathToFileURL(createRequire(join(FRENTE, "package.json")).resolve("esbuild")).href).then((m) => m.default ?? m);
mkdirSync(saida, { recursive: true });
const catalogo = JSON.parse(readFileSync(resolve(AQUI, "../catalogo-animacoes.json"), "utf8"));
const fora = new Set(JSON.parse(readFileSync(resolve(AQUI, "../cenas-fora.json"), "utf8")).map((x) => x.chave));
const cenas = catalogo.filter((c) => (pedidas.length ? pedidas.includes(c.chave) : !fora.has(c.chave)));

const { outputFiles } = await build({
  stdin: { contents: `
    export { montarAnimacaoSolta, ehDoCatalogo, duracaoDaAnimacao } from "@/lib/video/cenas-prontas";
    export { CARREGADORES } from "@/lib/video/cenas-prontas/carregadores";
    export { esperarMotion } from "@/lib/video/motion";
    export { FONTES_DOS_EFEITOS } from "@/lib/video/efeitos";`, resolveDir: FRENTE, loader: "ts" },
  absWorkingDir: FRENTE, bundle: true, write: false, format: "iife", globalName: "V", jsx: "automatic", logLevel: "error",
  tsconfig: join(FRENTE, "tsconfig.app.json"), define: { "process.env.NODE_ENV": '"production"' },
});
const fontes = pathToFileURL(join(RAIZ, "fontes")).href, arq = join(saida, "cenas.html");
writeFileSync(arq, `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#E2E8F0;font:600 15px "Plus Jakarta Sans",sans-serif;color:#0F172A}
#folha{display:grid;grid-template-columns:repeat(4,400px);gap:16px;padding:16px;width:max-content}
p{margin:4px 0 0;width:400px}.quadro{position:relative;width:400px;height:225px;overflow:hidden;background:#0D1B2A}.ruim{color:#B91C1C}</style>
<div id="folha"></div><script>window.__dnosMotor=true;window.tracados=new Set();{const P=Path2D;window.Path2D=class extends P{constructor(d){super(d);if(typeof d==="string")tracados.add(d)}}}${outputFiles[0].text.replace(/<\/script/gi, "<\\/script")}</script>`);

const POR_FOLHA = 24, JUNTAS = 5, resultado = [];
const nav = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--allow-file-access-from-files"] });

async function folha(lote, numero) {
  const pagina = await nav.newPage({ viewport: { width: 1696, height: 1000 } }), regua = await nav.newPage();
  const erros = [], fora = [], faltas = [];
  pagina.on("requestfailed", (r) => { if (r.url().startsWith("file:")) faltas.push(r.url().split("/").slice(-2).join("/")); });
  pagina.on("pageerror", (e) => erros.push(String(e.message ?? e).slice(0, 200)));
  await pagina.route(/^https?:/, (r) => { fora.push(r.request().url()); return r.abort(); });
  await pagina.goto(pathToFileURL(arq).href);
  await pagina.evaluate(async (fontes) => {
    const css = document.createElement("style");
    css.textContent = V.FONTES_DOS_EFEITOS.map((f) => `@font-face{font-family:"${f.familia}";font-weight:${f.variavel ? "100 900" : f.peso};font-style:${f.italico ? "italic" : "normal"};src:url("${fontes}/${f.arquivo}")}`).join("\n");
    document.head.append(css);
    await Promise.all([...document.fonts].map((f) => f.load().catch(() => {})));
  }, fontes);
  for (const [i, c] of lote.entries()) {
    erros.length = fora.length = faltas.length = 0;
    // o motor engole a falha do carregador e desenha nada: aqui ela é chamada à parte, para aparecer
    const falha = await pagina.evaluate(async ({ chave, i }) => {
      const q = document.createElement("div"), p = document.createElement("p");
      q.className = "quadro"; q.id = `q${i}`; p.id = `p${i}`; p.textContent = chave;
      const cela = document.createElement("div"); cela.append(q, p); document.getElementById("folha").append(cela);
      try {
        if (!V.ehDoCatalogo(chave)) return "sem carregador";
        if (typeof await V.CARREGADORES[chave]() === "undefined") return "carregador não devolve a cena";
        // a cena deixa a caixa dela em posição absoluta: vai numa de dentro, senão uma cai por cima da outra na folha
        const caixa = document.createElement("div"); caixa.style.cssText = "inset:0;position:absolute"; q.append(caixa);
        window.cena = V.montarAnimacaoSolta(caixa, chave);
        return "";
      } catch (e) { return String(e.message ?? e).slice(0, 200); }
    }, { chave: c.chave, i });
    const tons = [], textos = new Set(); let marca = false;
    // o do meio por último: é ele que fica na folha. Cena que só pisca (faísca) ganha mais uma passada, do começo ao fim
    const vazia = () => Math.max(...tons) < 0.002;
    for (const parte of falha ? [] : [0.25, 0.85, Number(process.env.MOMENTO ?? 0.55), 0.03, 0.08, 0.13, 0.18, 0.35, 0.45, 0.65, 0.75]) {
      if (tons.length >= 3 && !vazia()) break;
      const erro = await pagina.evaluate(async (t) => {
        try { for (let n = 0; n < 4; n++) { window.cena.desenhar(t); await V.esperarMotion?.(document.body); await new Promise((ok) => requestAnimationFrame(ok)); } return ""; }
        catch (e) { return String(e.message ?? e).slice(0, 200); }
      }, c.segundos * parte);
      if (erro) erros.push(erro);
      const visto = await pagina.evaluate((i) => {
        const q = document.getElementById(`q${i}`), R = "M 0.01 0.81 C 0.01 1.73";
        const r = [...q.querySelectorAll("path")].some((p) => p.getAttribute("d")?.trim().startsWith(R)) || [...tracados].some((d) => d.trim().startsWith(R));
        const texto = q.innerText ?? "", quebradas = [...q.querySelectorAll("img")].filter((x) => x.complete && !x.naturalWidth).map((x) => (x.getAttribute("src") ?? "").slice(-60));
        return { marca: r || /remocn|remotion/i.test(texto.replace(/\s/g, "")), textos: texto.split("\n").map((x) => x.trim()).filter((x) => /[a-zA-Z]{3}/.test(x)), quebradas };
      }, i);
      marca ||= visto.marca; visto.textos.forEach((x) => textos.add(x)); faltas.push(...visto.quebradas);
      const foto = (await pagina.locator(`#q${i}`).screenshot()).toString("base64");
      tons.push(await regua.evaluate(async (b64) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const k = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }), g = k.getContext("2d");
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, k.width, k.height).data; let n = 0;
        for (let j = 0; j < d.length; j += 4) if (Math.abs(d[j] - 13) + Math.abs(d[j + 1] - 27) + Math.abs(d[j + 2] - 42) > 40) n++;
        return n / (d.length / 4);
      }, foto));
    }
    const motivo = falha || erros[0] || (fora.length ? `pede da internet: ${[...new Set(fora)].join(" ").slice(0, 200)}` : "")
      || (faltas.length ? `imagem que não existe: ${[...new Set(faltas)].slice(0, 3).join(", ")}` : "") || (vazia() ? "vazia" : "") || (marca ? "marca da Remocn" : "");
    await pagina.evaluate(() => { tracados.clear(); });
    resultado.push({ chave: c.chave, categoria: c.categoria, motivo, pintado: tons.map((x) => Math.round(x * 1000) / 1000), textos: [...textos] });
    if (motivo) await pagina.evaluate(({ i, motivo }) => { const p = document.getElementById(`p${i}`); p.className = "ruim"; p.textContent += ` — ${motivo.slice(0, 60)}`; }, { i, motivo });
  }
  await pagina.locator("#folha").screenshot({ path: join(saida, `cenas-${String(numero).padStart(2, "0")}.png`) });
  await Promise.all([pagina.close(), regua.close()]);
}

try {
  const lotes = [];
  for (let i = 0; i < cenas.length; i += POR_FOLHA) lotes.push([cenas.slice(i, i + POR_FOLHA), lotes.length + 1]);
  await Promise.all(Array.from({ length: JUNTAS }, async () => { while (lotes.length) await folha(...lotes.shift()); }));
} finally { await nav.close(); }
resultado.sort((a, b) => a.chave.localeCompare(b.chave));
writeFileSync(join(saida, "cenas.json"), JSON.stringify(resultado, null, 1));
const ruins = resultado.filter((r) => r.motivo);
for (const r of ruins) console.log(`${r.chave}: ${r.motivo}`);
console.log(`${resultado.length} cenas, ${ruins.length} com problema`);
process.exitCode = ruins.length ? 1 : 0;
