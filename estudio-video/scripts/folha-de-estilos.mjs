/**
 * Uma foto de cada estilo, legenda, efeito e animação do Estúdio, para aprovar a cara dos vídeos sem gravar nenhum (#2801).
 * Desenha com o código de `frontend/src/lib/video`, o mesmo do motor. Avisa o que deu erro ou saiu vazio.
 *
 *   node estudio-video/scripts/folha-de-estilos.mjs <pasta de saída> [identidade|estilos|efeitos|animacoes ...]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { CHROME, RAIZ } from "../testes/rodar-motor.mjs";

const [saida, ...pedidas] = process.argv.slice(2);
if (!saida) throw Error("uso: folha-de-estilos.mjs <pasta de saída> [folhas]");
const FRENTE = resolve(dirname(fileURLToPath(import.meta.url)), "../../frontend");
const { build } = await import(pathToFileURL(createRequire(join(FRENTE, "package.json")).resolve("esbuild")).href).then((m) => m.default ?? m);
mkdirSync(saida, { recursive: true });

const { outputFiles } = await build({
  stdin: { contents: `
    export * from "@/lib/video/camadas-entrada";
    export { RECEITAS, ORDEM_DAS_RECEITAS, FONTES_DOS_EFEITOS } from "@/lib/video/efeitos";
    export { MODELOS_DE_MOTION } from "@/lib/video/motion";
    export { PRESETS } from "@/lib/video/presets";
    export { ESTILOS_DE_EDICAO, ORDEM_DOS_ESTILOS_DE_EDICAO } from "@/lib/video/estilos-de-edicao";
    export { gradeDoEstilo, filtroCss, vinhetaCss, comporGrade } from "@/lib/video/cor";
    export { fontesLocais, montarBlocos } from "@/lib/video/legenda";
    export { FUNDOS } from "@/lib/video/identidade-hs";`, resolveDir: FRENTE, loader: "ts" },
  absWorkingDir: FRENTE, bundle: true, write: false, format: "iife", globalName: "V", jsx: "automatic", logLevel: "warning",
  tsconfig: join(FRENTE, "tsconfig.app.json"), define: { "process.env.NODE_ENV": '"production"' },
});
const fontes = pathToFileURL(join(RAIZ, "fontes")).href;
const arq = join(saida, "folha.html");
writeFileSync(arq, `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#E2E8F0;font:600 17px "Plus Jakarta Sans",sans-serif;color:#0F172A}
#folha{display:grid;grid-template-columns:repeat(6,270px);gap:22px;padding:22px;width:max-content}
.cela>p{margin:8px 2px 0;width:266px}.quadro{position:relative;width:270px;height:480px;overflow:hidden;background:#0D1B2A}
.quadro>canvas,.quadro>.vinheta{position:absolute;left:0;top:0;width:100%;height:100%}</style>
<div id="folha"></div><script>${outputFiles[0].text.replace(/<\/script/gi, "<\\/script")}</script>`);

const nav = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--allow-file-access-from-files"] });
let falhas = 0;
try {
  for (const folha of pedidas.length ? pedidas : ["identidade", "estilos", "efeitos", "animacoes"]) {
    const pagina = await nav.newPage({ viewport: { width: 1774, height: 1200 } });
    const erros = [];
    pagina.on("pageerror", (e) => erros.push(String(e.message ?? e).slice(0, 200)));
    await pagina.goto(pathToFileURL(arq).href);
    const avisos = await pagina.evaluate(async ({ folha, fontes }) => {
      const W = 270, H = 480, S = W / 1080;
      const css = document.createElement("style");
      css.textContent = [...new Set([...Object.values(V.PRESETS).map((p) => V.fontesLocais(p.legenda, fontes)),
        V.FONTES_DOS_EFEITOS.map((f) => `@font-face{font-family:"${f.familia}";font-weight:${f.variavel ? "100 900" : f.peso};font-style:${f.italico ? "italic" : "normal"};src:url("${fontes}/${f.arquivo}")}`).join("\n")])].join("\n");
      document.head.append(css);
      await Promise.all([...document.fonts].map((f) => f.load().catch(() => {})));
      // no lugar da gravação, uma pessoa de capacete em silhueta: dá para ver a cor do estilo e o que cai em cima do rosto
      const gravacao = document.createElement("canvas"); gravacao.width = W; gravacao.height = H;
      const g0 = gravacao.getContext("2d"), parede = g0.createLinearGradient(0, 0, W, H);
      parede.addColorStop(0, "#C9D3DC"); parede.addColorStop(1, "#7D8C99"); g0.fillStyle = parede; g0.fillRect(0, 0, W, H);
      const forma = (cor, desenhar) => { g0.fillStyle = cor; g0.beginPath(); desenhar(); g0.fill(); };
      forma("#33475B", () => g0.ellipse(W / 2, H * 0.98, W * 0.44, H * 0.36, 0, 0, 7));
      forma("#C08A6A", () => { g0.rect(W * 0.43, H * 0.5, W * 0.14, H * 0.14); g0.ellipse(W / 2, H * 0.44, W * 0.155, H * 0.115, 0, 0, 7); });
      forma("#F4C430", () => { g0.ellipse(W / 2, H * 0.39, W * 0.19, H * 0.1, 0, Math.PI, 0); g0.rect(W * 0.28, H * 0.385, W * 0.44, H * 0.014); });
      const fala = "Confira o detector antes de entrar no espaço confinado".split(" ")
        .map((texto, i) => ({ texto, inicio: i * 0.4, fim: i * 0.4 + 0.36, destaque: texto === "detector" }));
      const E = V.ESTILOS_DE_EDICAO, estilos = V.ORDEM_DOS_ESTILOS_DE_EDICAO;
      const efeito = (receita, parametros = {}, t) => ({ receita, parametros, t });
      // sem texto de exemplo no catálogo: saem vazios
      const frase = { titulo: "Segurança começa antes de entrar", destaque: "antes" }, FRASE = { "frase-grande": frase, "letreiro-de-produto": frase };
      const legendas = ["hs-b", "hs-d"].map((id) => ({ nome: V.PRESETS[id].nome, legenda: id, look: "hs" }));
      const doEstilo = (id) => {
        const e = E[id], fx = [];
        if (e.cenas.capa) fx.push(efeito("motion", { modelo: "episodio", campos_motion: [{ chave: "titulo", valor: "DETECTOR|EM DIA" }, { chave: "creditos", valor: "" }] }));
        else if (e.cenas.abertura) fx.push(efeito("motion", { modelo: "cromada" }));
        else if (e.cenas.topicos) fx.push(efeito("motion", { modelo: "topico" }));
        if (e.tarjas) fx.push(efeito("tarjas-de-cinema", { altura: e.tarjas }));
        return { nome: e.nome, legenda: e.legenda, look: e.look, fx, titulo: "Detector em dia" };
      };
      const celas = {
        identidade: () => [...legendas, ...["hs-b-light", "hs-d-light"].map((id) => ({ nome: V.PRESETS[id].nome, legenda: id, fx: [efeito("fundo-hs", { fundo: "claro-luz" })] })),
          ...["escura", "light"].map((versao) => ({ nome: `Marca H&S ${versao}`, fx: [efeito("fundo-hs", { fundo: versao === "light" ? "claro" : "marinho" }), efeito("marca-hs", { versao })] })),
          ...Object.entries(V.FUNDOS).map(([id, f]) => ({ nome: `Fundo ${f.nome}`, fx: [efeito("fundo-hs", { fundo: id }), efeito("marca-hs", { versao: f.claro ? "light" : "escura" })] }))],
        estilos: () => estilos.map(doEstilo),
        efeitos: () => V.ORDEM_DAS_RECEITAS.filter((id) => !["motion", "cena-pronta"].includes(id)).map((id) => ({ nome: V.RECEITAS[id].nome, id, fx: [efeito(id, FRASE[id])] })),
        animacoes: () => Object.values(V.MODELOS_DE_MOTION).map((m) => ({ nome: m.nome, id: m.id, fx: [efeito("motion", { modelo: m.id }, m.duracao * 0.7)] })),
      }[folha]();
      const avisos = [], camadas = [];
      for (const c of celas) {
        const cela = document.createElement("div"), q = document.createElement("div"), nome = document.createElement("p");
        cela.className = "cela"; q.className = "quadro"; nome.textContent = c.id ? `${c.nome} (${c.id})` : c.nome;
        cela.append(q, nome); document.getElementById("folha").append(cela);
        const tela = document.createElement("canvas"); tela.width = W; tela.height = H; const atras = document.createElement("div"); atras.style.cssText = "position:absolute;inset:0"; q.append(atras, tela);
        // quem troca o fundo não usa gravação; moldura e tela dividida levam o vídeo para a janela delas
        const dela = c.fx?.[0], janela = dela && V.RECEITAS[dela.receita].janela?.({ ...V.RECEITAS[dela.receita].padrao, ...dela.parametros });
        if (dela?.receita === "fundo-hs") tela.style.display = "none";
        if (janela) { tela.style.cssText = `left:${janela.x * 100}%;top:${janela.y * 100}%;width:${janela.w * 100}%;height:${janela.h * 100}%;object-fit:cover`; }
        const g = V.gradeDoEstilo({ look: c.look ?? "natural" }), ctx = tela.getContext("2d");
        ctx.filter = V.filtroCss(g); ctx.drawImage(gravacao, 0, 0);
        V.comporGrade(ctx, g, W, H);
        const v = document.createElement("div"); v.className = "vinheta"; v.style.background = V.vinhetaCss(g); q.append(v);
        try {
          const t = c.fx?.[0]?.t ?? 1.7, fim = Math.max(4, t + 1);
          if (c.fx?.length) {
            const fx = V.criarCamadaDeEfeitos(q, c.fx.map((x, i) => ({ id: `x${i}`, receita: x.receita, parametros: x.parametros, inicio: 0, fim })), S, { duracaoVideo: fim, inicioJanela: 0, proporcao: H / W }, atras);
            fx.preparar(); fx.desenhar(t); camadas.push([fx, t]);
          }
          if (c.legenda && !V.escondeLegenda((c.fx ?? []).map((x) => ({ ...x, inicio: 0, fim })), t)) {
            const p = V.PRESETS[c.legenda].legenda, leg = p.titulo_fixo ? { ...p, titulo_fixo: { ...p.titulo_fixo, texto: c.titulo ?? "Detector em dia" } } : p;
            V.criarCamadaDeLegenda(q, V.montarBlocos(fala, leg), leg, S).desenhar(1);
          }
        } catch (e) { avisos.push(`${c.id ?? c.nome}: ${e.message}`); }
      }
      // as cenas animadas rodam em iframe e demoram a carregar: espera e desenha de novo
      for (let i = 0; i < 6; i++) { await new Promise((ok) => setTimeout(ok, 700)); for (const [fx, t] of camadas) fx.desenhar(t); }
      await V.esperarMotion?.(document.body);
      return avisos;
    }, { folha, fontes });
    await pagina.locator("#folha").screenshot({ path: join(saida, `${folha}.png`) });
    for (const a of [...avisos, ...erros]) { falhas++; console.log(`${folha}: ${a}`); }
    console.log(`${folha}.png pronta`);
    await pagina.close();
  }
} finally { await nav.close(); }
process.exitCode = falhas ? 1 : 0;
