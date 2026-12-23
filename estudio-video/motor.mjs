#!/usr/bin/env node
// Motor do dn.estudio (02/10). Lê um projeto (a receita) e gera o vídeo:
//   prévia  — metade do tamanho, rápida, para conferir montagem;
//   amostra — um trecho (--de/--ate) na qualidade final, para aprovar o estilo;
//   final   — o vídeo inteiro na qualidade final.
//
// Render por pedaços: cada trecho de imagem é cortado sozinho (pouca memória), o
// som segue os pedaços da fala, e a legenda é gravada quadro a quadro num
// navegador invisível com o MESMO código que desenha a prévia do editor.
//
// Uso:
//   node motor.mjs --projeto p.json --midias pasta/ --saida video.mp4 [--modo final|previa|amostra]
//                  [--de 0 --ate 8.8] [--fontes pasta/] [--trabalho pasta/] [--threads 1] [--nice 10]
//                  [--chromium /caminho] [--abas 3] [--manter] [--sem-som]
// Imprime no fim uma linha JSON com tempos e memória de cada etapa.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, platform } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { opcaoDoGrafo } from "./ffmpeg-opcoes.mjs";
const OPCAO_DO_GRAFO = opcaoDoGrafo();
/** Endereço file:// que vale também no Windows e com espaço no caminho (HS.OS, 23/12/2026). */
const urlDe = (caminho) => pathToFileURL(caminho).href;
import { lerProjeto, planoDeRender, montarBlocos, fontesLocais, comRostos, AREA_SEGURA, dividirPorCamada, expressaoDeZoom, expressaoDoCentroDoZoom, expressaoDaJanela, videosDaOutraMetade, videosPorCima, vaiAtras, FONTES_DOS_EFEITOS, RECEITAS, gradeDoEstilo, grafoFfmpeg, resumirTexto, legendaContaLinhas, filtroDaCamera, trilhaDoRosto, expressaoDaTrilha } from "./lib/video.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));

// ---------- argumentos
const arg = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i];
  if (!k.startsWith("--")) continue;
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith("--")) arg[k.slice(2)] = true; else { arg[k.slice(2)] = v; i++; }
}
const obrigatorio = (k) => { if (!arg[k]) { console.error(`falta --${k}`); process.exit(2); } return arg[k]; };
const MODO = arg.modo ?? "final";
if (!["previa", "amostra", "final"].includes(MODO)) { console.error("--modo deve ser previa, amostra ou final"); process.exit(2); }
const PROJETO = resolve(obrigatorio("projeto"));
const MIDIAS = resolve(obrigatorio("midias"));
const SAIDA = resolve(obrigatorio("saida"));
// tirar o fundo (04/10): moldes da pessoa, recortes/<arquivo>.mp4 (branco = pessoa), feitos pelo serviço
const RECORTES = resolve(arg.recortes ?? join(MIDIAS, "..", "recortes"));
// voz limpa (09/10): limpas/<arquivo>.flac, feita pelo serviço com o DeepFilterNet; mesmo tempo do original
const LIMPAS = resolve(arg.limpas ?? join(MIDIAS, "..", "limpas"));
const moldeDe = (arquivo) => { const a = join(RECORTES, `${arquivo}.mp4`); return existsSync(a) ? a : null; };
const FONTES = resolve(arg.fontes ?? join(AQUI, "fontes"));
const THREADS = String(arg.threads ?? 1);
const NICE = arg.nice !== undefined ? String(arg.nice) : "10";
const TRABALHO = resolve(arg.trabalho ?? join(tmpdir(), `estudio-${Date.now()}`));
const janela = arg.de !== undefined || arg.ate !== undefined ? { de: Number(arg.de ?? 0), ate: Number(arg.ate ?? 1e9) } : undefined;
if (MODO === "amostra" && !janela) { console.error("amostra precisa de --de e --ate"); process.exit(2); }
// foto da edição (acao olhar, 18/11): janela de 2 quadros, só a imagem. O som de uma janela tão curta quebrava a
// junção em vídeo só de motion (silêncio de 0,07 s vira NaN no tratamento do som) e a foto não usa som nenhum.
const SEM_SOM = !!arg["sem-som"];
// metáfora em 3D (21/11): sem placa de vídeo, o WebGL roda no processador (SwiftShader); sem estas opções o Chrome
// recusa criar o 3D ("Error creating WebGL context"). Testado no servidor: ~95 ms por quadro 1080×1080 com sombras.
const ARGS_DO_NAVEGADOR = ["--disable-gpu", "--font-render-hinting=none", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

// ---------- medição: tempo e pico de memória de cada processo
const medidas = [];
const MAC = platform() === "darwin";
const TEM_TIME = existsSync("/usr/bin/time");

function rodar(etapa, cmd, args, { silencioso = true } = {}) {
  const base = NICE !== "0" ? ["nice", "-n", NICE, cmd, ...args] : [cmd, ...args];
  const final = TEM_TIME ? ["/usr/bin/time", MAC ? "-l" : "-v", ...base] : base;
  const inicio = Date.now();
  return new Promise((ok, falha) => {
    const p = spawn(final[0], final.slice(1), { stdio: ["ignore", silencioso ? "ignore" : "inherit", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { err += d; if (err.length > 200_000) err = err.slice(-100_000); });
    p.on("close", (code) => {
      let picoMB = null;
      const mac = err.match(/(\d+)\s+maximum resident set size/);
      const linux = err.match(/Maximum resident set size \(kbytes\):\s*(\d+)/);
      if (mac) picoMB = Math.round(Number(mac[1]) / 1048576);
      if (linux) picoMB = Math.round(Number(linux[1]) / 1024);
      medidas.push({ etapa, segundos: +((Date.now() - inicio) / 1000).toFixed(2), pico_mb: picoMB });
      if (code === 0) ok(); else falha(Error(`${etapa} falhou (código ${code}):\n${err.split("\n").filter((l) => !/resident|page|context|swap|signals|messages|block|voluntary|instructions|cycles|peak|elapsed|Command|Percent|Average|Exit|File system|Socket|Major|Minor|User time|System time|^\s*\d+\s*$/.test(l)).slice(-15).join("\n")}`));
    });
  });
}

const r3 = (x) => Math.round(x * 1000) / 1000;
// andamento (08/10): o serviço lê "PROGRESSO <0-100> <etapa>" e mostra no cartão do chat (a última linha segue sendo o JSON)
let ultimoPct = -1;
const progresso = (pct, etapa) => { const p = Math.max(0, Math.min(99, Math.round(pct))); if (p !== ultimoPct) { ultimoPct = p; process.stdout.write(`PROGRESSO ${p} ${etapa}\n`); } };

// ---------- 1. projeto e plano
const t0 = Date.now();
const projeto = lerProjeto(JSON.parse(readFileSync(PROJETO, "utf8")));
const plano = planoDeRender(projeto, MODO, janela);
const { largura: W, altura: H, fps: FPS } = plano;
mkdirSync(TRABALHO, { recursive: true });
const tipoDe = new Map(projeto.midias.map((m) => [m.id, m.tipo]));
const final = MODO !== "previa";
// 14/10: os presets do x264 podem vir do ambiente para medir velocidade (teste de exportação mais rápida); sem as
// variáveis, fica tudo como sempre foi. DNOS_PRESET_INTERMEDIARIO = cópias intermediárias (ninguém vê, voltam a ser
// comprimidas no final); DNOS_PRESET_FINAL = o arquivo entregue.
const PRESET_INTERMEDIARIO = process.env.DNOS_PRESET_INTERMEDIARIO || "veryfast";
const PRESET_FINAL = process.env.DNOS_PRESET_FINAL || "faster";
const x264 = final ? ["-preset", PRESET_INTERMEDIARIO, "-crf", "14"] : ["-preset", "ultrafast", "-crf", "23"];

// ---------- 2. legenda, quadro a quadro, no navegador invisível
const leg = plano.preset.legenda;
const cenaDe = new Map(projeto.conteudo.pedacos.map((x) => [x.id, x.cena]));
// rosto (15/10): cada bloco leva onde está o rosto no tempo dele; a legenda desvia sozinha (legenda.ts)
const blocos = comRostos(montarBlocos(plano.linha.legenda, leg, (id) => cenaDe.get(id)), projeto, plano.linha)
  .filter((b) => b.fim > plano.de && b.inicio < plano.ate)
  .map((b) => ({ ...b, inicio: r3(b.inicio - plano.de), fim: r3(b.fim - plano.de),
    palavras: b.palavras.map((w) => ({ ...w, inicio: r3(w.inicio - plano.de), fim: r3(w.fim - plano.de) })) }));
const escala = W / 1080;
// efeitos de motion (M2): tempos relativos à janela, como a legenda
const todosOsEfeitos = plano.linha.efeitos.filter((x) => x.fim > plano.de && x.inicio < plano.ate)
  .map((x) => ({ id: x.id, receita: x.receita, parametros: x.parametros, camada: x.camada, inicio: r3(x.inicio - plano.de), fim: r3(x.fim - plano.de) }));
// atrás da pessoa (04/10): esses efeitos vão numa camada própria, por baixo da pessoa recortada; só vale
// onde algum trecho tem o fundo tirado (senão eles ficam junto com os outros, como sempre)
const efeitosAtras = todosOsEfeitos.filter((x) => vaiAtras(x));
// cena animada (28/10): a cena roda num iframe isolado (sandbox, origem opaca), que não abre file:// — foto e logo
// passados em campo de mídia saíam vazios no vídeo. Imagem usada por cena vai embutida (data:), até 8 MB.
const usadasEmCena = new Set(todosOsEfeitos.filter((x) => x.receita === "motion").flatMap((x) => (Array.isArray(x.parametros?.campos_motion) ? x.parametros.campos_motion : []).map((c) => String(c?.valor ?? ""))));
const TIPOS_DE_IMAGEM = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml" };
function urlDaMidia(m) {
  const arq = join(MIDIAS, m.arquivo), tipo = TIPOS_DE_IMAGEM[String(m.arquivo).split(".").pop().toLowerCase()];
  if (m.tipo === "imagem" && tipo && (usadasEmCena.has(m.id) || usadasEmCena.has(m.arquivo))) {
    try { const b = readFileSync(arq); if (b.length <= 8e6) return `data:${tipo};base64,${b.toString("base64")}`; } catch { /* sem o arquivo: segue com o caminho */ }
  }
  return `${urlDe(arq)}`;
}
const midiasDaCamada = Object.fromEntries(projeto.midias.map((m) => [m.id, { url: urlDaMidia(m), tipo: m.tipo, ...(m.largura && m.altura ? { aspecto: m.largura / m.altura } : {}) }]));
// a cena pode citar a imagem pelo nome do arquivo em vez do id (m3): vale também
for (const m of projeto.midias) if (usadasEmCena.has(m.arquivo) && !midiasDaCamada[m.arquivo]) midiasDaCamada[m.arquivo] = midiasDaCamada[m.id];
// efeito "Vídeo por cima": cada um entra no ffmpeg, na caixa dele (inteiro ou, sem fundo, só a pessoa);
// com "atrás da pessoa" (06/10), entra entre o fundo e a pessoa recortada
const porCima = videosPorCima(todosOsEfeitos, midiasDaCamada, W / H);
const comPessoa = (efeitosAtras.length > 0 || porCima.some((o) => o.atras)) && plano.imagem.some((t) => tipoDe.get(t.midia) === "video" && moldeDe(t.arquivo));
// trás e frente (15/10): a órbita entra nas duas camadas, cada uma com a sua metade (dividirPorCamada)
const { atras: efeitosDeTras, frente: efeitos } = dividirPorCamada(todosOsEfeitos, comPessoa);
const temEfeitoPorCima = efeitos.some((x) => RECEITAS[x.receita]?.camada === "sobre");
const zoomDeImpacto = expressaoDeZoom(todosOsEfeitos);
// zoom no rosto (16/10): o quadro ampliado é cortado em volta do ponto parado (o rosto ou o meio)
const centroDoZoom = expressaoDoCentroDoZoom(todosOsEfeitos);
const corteDoZoom = `crop=${W}:${H}:x='(iw-${W})*${centroDoZoom.x}':y='(ih-${H})*${centroDoZoom.y}'`;
// moldura e tela dividida (2ª leva): o vídeo encolhe e vai para a janela; a camada pinta o fundo em volta
const janelaDoVideo = expressaoDaJanela(todosOsEfeitos);
const outrasMetades = videosDaOutraMetade(todosOsEfeitos, midiasDaCamada);
// só a faixa da legenda vai para o PNG (mais rápido que o quadro inteiro); com efeito por cima, o quadro todo
// legenda em camadas (06/10) muda de altura a cada bloco e tem a palavra forte grande: faixa mais alta
const meiaFaixa = leg.camadas ? 0.26 : 0.15;
// blocos com lugar próprio (11/10): a faixa vai do mais alto ao mais baixo deles, senão o bloco movido sai do PNG
// bloco que desvia do rosto (15/10) pode ir para baixo do queixo ou para cima da cabeça: os dois lugares entram na faixa
const alturas = [leg.posicao_y, ...blocos.flatMap((b) => b.palavras.filter((w) => w.pos).map((w) => w.pos.y)),
  ...blocos.filter((b) => b.rosto).flatMap((b) => [Math.min(AREA_SEGURA.baixo, b.rosto.y + b.rosto.h * 1.06 + 0.06), Math.max(AREA_SEGURA.topo, b.rosto.y - b.rosto.h * 0.3 - 0.06)]),
  // passo 3 (16/10): título fixo, palavra acima da cabeça e palavra estacionada ficam no alto da área segura
  ...(leg.titulo_fixo || leg.chave_acima_da_cabeca || leg.estaciona ? [AREA_SEGURA.topo] : [])];
const faixaY = temEfeitoPorCima ? 0 : Math.max(0, Math.round(H * (Math.min(...alturas) - meiaFaixa)));
const faixaH = temEfeitoPorCima ? H : Math.min(H - faixaY, Math.round(H * (Math.max(...alturas) + meiaFaixa)) - faixaY);
const pastaLeg = join(TRABALHO, "legenda");
mkdirSync(pastaLeg, { recursive: true });
let quadros = 0, desenhados = 0;
// raio-x do texto (14/11): duas vezes por segundo a página diz onde está cada texto (legenda e efeitos), com que letra
// e cor. Vira aviso na conferência: texto em cima da legenda, legenda em 3 linhas, letras e cores demais. Só na
// camada da legenda (a de trás da pessoa não disputa com ela). DNOS_SEM_RAIO_X=1 desliga.
const PASSO_DO_TEXTO = Math.max(1, Math.round(FPS / 2));
const FOLGA_DA_JANELA = 200;
const amostrasDeTexto = [];
const medeTexto = process.env.DNOS_SEM_RAIO_X !== "1";
// A legenda não depende da imagem nem do som: grava em paralelo com eles.
async function gravarLegenda(cfg = { nome: "legenda", pasta: pastaLeg, efeitos, blocos, faixaY, faixaH, comFontes: temEfeitoPorCima }) {
  const inicioLeg = Date.now();
  const { chromium } = await import("playwright-core");
  const candidatos = [arg.chromium, process.env.DNOS_CHROMIUM, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"].filter(Boolean);
  const executavel = candidatos.find((c) => existsSync(c));
  if (!executavel) throw Error("Navegador não encontrado: passe --chromium ou DNOS_CHROMIUM.");
  const abrir = () => chromium.launch({ executablePath: executavel, headless: true, args: ARGS_DO_NAVEGADOR });
  const facesDosEfeitos = cfg.comFontes ? FONTES_DOS_EFEITOS.map((f) => `@font-face{font-family:"${f.familia}";font-weight:${f.variavel ? "100 900" : f.peso};font-style:${f.italico ? "italic" : "normal"};src:url("${urlDe(FONTES)}/${f.arquivo}")}`).join("\n") : "";
  const html = `<!doctype html><meta charset="utf-8"><style>${fontesLocais(leg, `${urlDe(FONTES)}`)}
${facesDosEfeitos}
html,body{margin:0;background:transparent;width:${W}px;height:${H}px;overflow:hidden}#quadro{position:relative;width:${W}px;height:${H}px}</style>
<div id="quadro"></div><script>window.__dnosMotor=true;window.__dnosEndereco=${JSON.stringify(String(process.env.DNOS_URL || "").replace(/\/$/, ""))};${readFileSync(join(AQUI, "lib/camadas.js"), "utf8")}</script>`;
  const arquivoHtml = join(TRABALHO, `camadas-${cfg.nome}.html`);
  writeFileSync(arquivoHtml, html);
  const familias = [leg.fonte, leg.fonte_destaque, leg.titulo_fixo?.fonte, leg.duas_linhas?.fonte, ...(cfg.comFontes ? FONTES_DOS_EFEITOS : [])].filter(Boolean).map((f) => `${f.italico ? "italic " : ""}${f.peso} 40px "${f.familia}"`);

  // Cada navegador grava uma parte dos quadros (a camada é função só do tempo, então as partes são independentes).
  // vigia (04/10): navegador que trava (visto no Mac sob carga: parou antes do 1º quadro e o render esperou
  // para sempre) é fechado e a parte recomeça do quadro em que parou, até 2 vezes
  async function gravarParteVigiada(de, ate) {
    const estado = { f: de, ultimo: Date.now(), navegador: null };
    for (let tentativa = 0; ; tentativa++) {
      const vigia = setInterval(() => { if (Date.now() - estado.ultimo > 45_000) estado.navegador?.close().catch(() => {}); }, 5000);
      try { await gravarParte(estado.f, ate, estado); return; }
      catch (e) {
        if (tentativa >= 2) throw e;
        console.error(`aviso: o navegador da camada ${cfg.nome} travou no quadro ${estado.f}; recomeçando dali`);
        await estado.navegador?.close().catch(() => {});
        estado.ultimo = Date.now();
      } finally { clearInterval(vigia); }
    }
  }
  async function gravarParte(de, ate, estado) {
    // um navegador por parte: abas do mesmo navegador disputam a mesma captura e não ganham velocidade
    const navegador = await abrir();
    estado.navegador = navegador; estado.ultimo = Date.now();
    // folga na altura (18/11): a janela de verdade do navegador invisível é ~87 px mais baixa que a pedida (a barra
    // dele), e a cena animada, que roda num iframe isolado (outro processo), só é pintada até onde a janela de verdade
    // alcança. Toda cena de tela cheia saía sem os últimos 87 px: uma faixa do vídeo aparecia embaixo (9% da prévia,
    // 4,5% do final). O quadro continua W×H e a foto é recortada nele; só a janela fica mais alta.
    const pagina = await navegador.newPage({ viewport: { width: W, height: H + FOLGA_DA_JANELA }, deviceScaleFactor: 1 });
    await pagina.goto(`${urlDe(arquivoHtml)}`);
    await pagina.evaluate(({ blocos, leg, escala, efeitos, ctx }) => {
      const quadro = document.getElementById("quadro");
      const legenda = DnosVideo.criarCamadaDeLegenda(quadro, blocos, leg, escala);
      const fx = efeitos.length ? DnosVideo.criarCamadaDeEfeitos(quadro, efeitos, escala, ctx) : null;
      fx?.preparar(); // monta tudo já, para as imagens (imagem por cima, foto do agente) carregarem antes de gravar
      const caixaDaLegenda = quadro.querySelector('[data-camada="legenda"]');
      window.camada = { desenhar: (t) => {
        // colagem (07/10): a legenda some enquanto a frase no papel está na tela
        const some = DnosVideo.escondeLegenda(efeitos, t);
        if (caixaDaLegenda) caixaDaLegenda.style.visibility = some ? "hidden" : "";
        return `${some ? "sem-legenda" : legenda.desenhar(t)}#${fx ? fx.desenhar(t) : ""}`;
      } };
    }, { blocos: cfg.blocos, leg, escala, efeitos: cfg.efeitos, ctx: { duracaoVideo: plano.linha.duracao, inicioJanela: plano.de, midias: midiasDaCamada, proporcao: H / W } });
    await pagina.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
    await pagina.evaluate(async (fs) => { await Promise.all(fs.map((f) => document.fonts.load(f))); await document.fonts.ready; }, familias);
    if (de === 0 && !(await pagina.evaluate((f) => document.fonts.check(`${f.peso} 40px "${f.familia}"`), leg.fonte))) {
      console.error(`aviso: a fonte "${leg.fonte.familia}" não carregou de ${FONTES}; a legenda vai sair com a fonte reserva`);
    }
    const cdp = await pagina.context().newCDPSession(pagina);
    await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    // aquecimento (29/10): a cena animada roda num iframe isolado, que pinta um quadro atrasado na primeira foto de
    // uma aba nova — o 1º quadro de cada parte saía com o estado inicial da cena (no filme do dn.os, o fim piscava aos
    // 5 s e um quadro preto aos 10 s). Desenha o quadro anterior antes de começar a gravar.
    { const aq = await pagina.evaluate((t) => window.camada.desenhar(t), Math.max(0, de - 1) / FPS);
      if (aq.includes(":m")) { await pagina.evaluate(() => DnosVideo.esperarMotion()); await pagina.waitForTimeout(60); } }
    let anterior = null, arquivoAnterior = null;
    for (let f = de; f < ate; f++) {
      const assinatura = await pagina.evaluate((t) => window.camada.desenhar(t), f / FPS);
      // cena animada (06/10): o iframe da cena desenha sozinho; espera ele pintar antes da foto
      if (assinatura.includes(":m")) await pagina.evaluate(() => DnosVideo.esperarMotion());
      if (medeTexto && cfg.nome === "legenda" && f % PASSO_DO_TEXTO === 0) {
        try { amostrasDeTexto.push(await pagina.evaluate((t) => DnosVideo.medirTextoNaTela(document.getElementById("quadro"), t), r3(f / FPS))); }
        catch { /* a medida não derruba o render */ }
      }
      const arq = join(cfg.pasta, `${String(f).padStart(5, "0")}.png`);
      if (assinatura === anterior && arquivoAnterior) linkSync(arquivoAnterior, arq);
      else {
        const { data } = await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, fromSurface: true,
          captureBeyondViewport: false, clip: { x: 0, y: cfg.faixaY, width: W, height: cfg.faixaH, scale: 1 } });
        writeFileSync(arq, Buffer.from(data, "base64"));
        desenhados++;
        anterior = assinatura; arquivoAnterior = arq;
      }
      quadros++;
      estado.f = f + 1; estado.ultimo = Date.now();
    }
    await navegador.close();
  }
  const total = Math.round(plano.duracao * FPS);
  const ABAS = Math.max(1, Math.min(Number(arg.abas ?? Math.min(3, Number(THREADS))), 8)); // ~150 MB cada
  const passo = Math.ceil(total / ABAS);
  await Promise.all(Array.from({ length: ABAS }, (_, k) => gravarParteVigiada(k * passo, Math.min(total, (k + 1) * passo))));
  medidas.push({ etapa: `${cfg.nome} (em paralelo)`, segundos: +((Date.now() - inicioLeg) / 1000).toFixed(2), pico_mb: null, quadros, desenhados, abas: Number(arg.abas ?? Math.min(3, Number(THREADS))) });
}
// quadro parado (15/10: congelar, antes e depois): o quadro do vídeo no começo do efeito, do jeito que aparece —
// com a cor e o enquadramento do trecho ("editado") ou só enquadrado, sem a cor ("bruto"); a camada mostra a imagem
const pastaQuadros = join(TRABALHO, "quadros");
for (const x of todosOsEfeitos) {
  const tipo = RECEITAS[x.receita]?.quadroParado;
  if (!tipo) continue;
  const t = plano.imagem.find((tt) => x.inicio >= tt.inicio - 0.001 && x.inicio < tt.inicio + tt.duracao) ?? plano.imagem[0];
  if (!t) continue;
  mkdirSync(pastaQuadros, { recursive: true });
  const dt = Math.max(0, Math.min(t.duracao, x.inicio - t.inicio)), v = t.velocidade || 1;
  const z = r3(t.zoom_inicio + (t.zoom_fim - t.zoom_inicio) * (t.duracao ? dt / t.duracao : 0));
  const base = baseDoTrecho({ ...t, zoom_inicio: z, zoom_fim: z }, 0, 1, W, H);
  const cor = tipo === "editado" ? grafoFfmpeg(gradeDoEstilo(t.imagem), "[b]", W, H, FPS, "q") : { filtros: [], saida: "[b]" };
  const saida = join(pastaQuadros, `${x.id}.jpg`), entrada = join(MIDIAS, t.arquivo);
  // adesivo (15/10): com o molde, a pessoa sai recortada com contorno branco (PNG com transparência)
  const moldeDoAdesivo = RECEITAS[x.receita]?.recortaPessoa && tipoDe.get(t.midia) === "video" ? moldeDe(t.arquivo) : null;
  if (moldeDoAdesivo) {
    const png = join(pastaQuadros, `${x.id}.png`), T = String(r3(t.de + dt * v)), R = Math.max(5, Math.round(W * 0.012));
    try {
      await rodar(`adesivo ${x.id}`, "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", T, "-i", entrada, "-ss", T, "-i", moldeDoAdesivo,
        "-filter_complex", [`[0:v]${base},format=rgba[f0]`, `[1:v]${base},format=gray,split=2[m1][m2]`,
          `[m2]boxblur=${R}:1,lut=y='if(gt(val,18),255,0)'[mg]`, `color=c=white:s=${W}x${H},format=rgba[branco]`, `[branco][mg]alphamerge[contorno]`,
          `[f0][m1]alphamerge[pessoa]`, `[contorno][pessoa]overlay=0:0:shortest=1,format=rgba[v]`].join(";"),
        "-map", "[v]", "-frames:v", "1", png]);
      x.parametros = { ...x.parametros, quadro_url: `${urlDe(png)}`, quadro_recortado: true };
      continue;
    } catch (e) { console.error(`aviso: adesivo ${x.id} sem recorte (${String(e?.message ?? e).slice(0, 120)}); vai o quadro inteiro`); }
  }
  try {
    await rodar(`quadro parado ${x.id}`, "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
      ...(tipoDe.get(t.midia) === "imagem" ? ["-loop", "1", "-i", entrada] : ["-ss", String(r3(t.de + dt * v)), "-i", entrada]),
      "-filter_complex", [`[0:v]${base}[b]`, ...cor.filtros, `${cor.saida}format=yuvj420p[v]`].join(";"), "-map", "[v]", "-frames:v", "1", "-q:v", "3", saida]);
    x.parametros = { ...x.parametros, quadro_url: `${urlDe(saida)}` };
  } catch (e) { console.error(`aviso: sem o quadro parado de ${x.id} (${String(e?.message ?? e).slice(0, 120)})`); }
}
const legendaPronta = gravarLegenda();
legendaPronta.catch(() => {}); // o erro aparece no await abaixo
// efeitos atrás da pessoa: quadro inteiro, numa pasta própria (vão por baixo do recorte)
const pastaAtras = join(TRABALHO, "atras");
if (comPessoa) mkdirSync(pastaAtras, { recursive: true });
const atrasPronto = comPessoa ? gravarLegenda({ nome: "atras da pessoa", pasta: pastaAtras, efeitos: efeitosDeTras, blocos: [], faixaY: 0, faixaH: H, comFontes: true }) : Promise.resolve();
atrasPronto.catch(() => {});

// ---------- 3. imagem, trecho por trecho
const listaImagem = [];
// zoom vai de zoom_inicio a zoom_fim ao longo do trecho (as sobras ficam no zoom da ponta); o foco escolhe que parte fica no quadro.
// A mesma conta serve para o molde da pessoa (em meia resolução), para ele cair em cima da imagem.
function baseDoTrecho(t, antes, dur, Wx, Hx) {
  const z = t.zoom_inicio === t.zoom_fim ? `${t.zoom_inicio}` : `(${t.zoom_inicio}+(${r3(t.zoom_fim - t.zoom_inicio)})*clip((t-${antes})/${dur},0,1))`;
  return [
    `scale=${Wx}:${Hx}:force_original_aspect_ratio=increase`, `crop=${Wx}:${Hx}`,
    ...(t.zoom_inicio === 1 && t.zoom_fim === 1 ? [] : [
      `scale=w='trunc(${Wx}*${z}/2)*2':h='trunc(${Hx}*${z}/2)*2':eval=frame`,
      `crop=${Wx}:${Hx}:x='(iw-${Wx})*${t.foco_x}':y='(ih-${Hx})*${t.foco_y}'`,
    ]),
    `fps=${FPS}`, "setsar=1",
  ].join(",");
}
// transições (M3): o trecho ganha meia transição de imagem de sobra antes (se ele entra com transição)
// e depois (se o próximo entra), para o xfade acontecer centrado no corte sem mudar a duração
const comTransicao = plano.imagem.some((t) => t.entrada);
const extras = plano.imagem.map((t, i) => ({ antes: t.entrada ? r3(t.entrada.duracao / 2) : 0, depois: plano.imagem[i + 1]?.entrada ? r3(plano.imagem[i + 1].entrada.duracao / 2) : 0 }));
const comprimentos = [];
for (const [i, t] of plano.imagem.entries()) {
  const dur = r3(t.duracao);
  const { antes, depois } = extras[i];
  // fala acelerada (05/10): lê v× mais mídia e comprime o tempo (setpts); durações abaixo são do vídeo final
  const v = t.velocidade && t.velocidade !== 1 ? t.velocidade : 1;
  const inicioMidia = r3(t.de - antes * v), faltaNoInicio = inicioMidia < 0 ? r3(-inicioMidia / v) : 0;
  const total = r3(dur + antes + depois);
  comprimentos.push(Math.max(1, Math.round(total * FPS)) / FPS);
  const base = (v !== 1 ? `setpts=(PTS-STARTPTS)/${v},` : "") + baseDoTrecho(t, antes, dur, W, H);
  // look de cor (lib/video/cor.ts): a mesma conta da prévia, com eq + blend de cores do tamanho do quadro
  const cor = grafoFfmpeg(gradeDoEstilo(t.imagem), "[b]", W, H, FPS, "g");
  const fim = ["format=yuv420p",
    // sobra que a mídia não tem (começo do arquivo, fim do arquivo): repete o quadro da ponta
    ...(faltaNoInicio || depois ? [`tpad=start_mode=clone:start_duration=${faltaNoInicio}:stop_mode=clone:stop_duration=${depois}`] : [])].join(",");
  const grafo = [`[0:v]${base}[b]`, ...cor.filtros, `${cor.saida}${fim}[v]`].join(";");
  const entrada = join(MIDIAS, t.arquivo);
  const ehImagem = tipoDe.get(t.midia) === "imagem";
  const saida = join(TRABALHO, `img-${String(i).padStart(3, "0")}.mp4`);
  progresso(2 + (60 * i) / plano.imagem.length, `imagem ${i + 1} de ${plano.imagem.length}`);
  await rodar(`imagem ${i + 1}/${plano.imagem.length}`, "ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y",
    ...(ehImagem ? ["-loop", "1", "-t", String(total), "-i", entrada] : ["-ss", String(Math.max(0, inicioMidia)), "-t", String(r3((total - faltaNoInicio) * v)), "-i", entrada]),
    "-an", "-filter_complex", grafo, "-map", "[v]", "-frames:v", String(Math.max(1, Math.round(total * FPS))),
    "-c:v", "libx264", ...x264, "-threads", THREADS, saida,
  ]);
  listaImagem.push(`file '${saida}'`);
}
writeFileSync(join(TRABALHO, "imagem.txt"), listaImagem.join("\n"));
// transições de efeito (04/10, como as do CapCut): a passagem é gravada à parte com filtros nativos do ffmpeg
// (rápidos) e entra no corte no lugar do xfade. Metade final do trecho que sai, com o efeito crescendo, e a
// metade inicial do que entra, com o efeito sumindo; o corte acontece no meio, onde o movimento esconde a troca.
// Mesmo resultado da prévia do editor (transicoes.ts / comporPassagem), sem a conta pixel a pixel.
function grafoDaPassagem(tipo, h, d) {
  const u = `(t/${h})`, k = `sin(PI*${u})`, kv = `sin(PI*(1-${u}))`;
  const espelho = (e, s) => `[${e}]split=3[${s}m1][${s}m2][${s}m3];[${s}m1]hflip[${s}l];[${s}m3]hflip[${s}r];[${s}l][${s}m2][${s}r]hstack=3,split=3[${s}r1][${s}r2][${s}r3];[${s}r1]vflip[${s}t];[${s}r3]vflip[${s}b];[${s}t][${s}r2][${s}b]vstack=3`;
  const zoom = (e) => `scale=w='trunc(iw*(${e})/2)*2':h='trunc(ih*(${e})/2)*2':eval=frame,crop=${W}:${H}`;
  const cortarMeio = `crop=${W}:${H}:(iw-${W})/2:(ih-${H})/2`;
  switch (tipo) {
    case "puxar": return [`[0:v]${zoom(`1+1.6*${u}`)},tmix=frames=3[pa]`, `[1:v]${zoom(`1+1.6*(1-${u})`)},tmix=frames=3[pb]`];
    case "afastar": return [`${espelho("0:v", "a")},scale=w='trunc(iw*(1-0.5*${u})/2)*2':h='trunc(ih*(1-0.5*${u})/2)*2':eval=frame,${cortarMeio},tmix=frames=3[pa]`,
      `${espelho("1:v", "b")},scale=w='trunc(iw*(0.5+0.5*${u})/2)*2':h='trunc(ih*(0.5+0.5*${u})/2)*2':eval=frame,${cortarMeio},tmix=frames=3[pb]`];
    case "giro": return [`${espelho("0:v", "a")},rotate=a='${u}*PI/2':ow=iw:oh=ih,${zoom(`1+0.5*${k}/2`)},${cortarMeio},tmix=frames=3[pa]`,
      `${espelho("1:v", "b")},rotate=a='-(1-${u})*PI/2':ow=iw:oh=ih,${zoom(`1+0.5*${kv}/2`)},${cortarMeio},tmix=frames=3[pb]`];
    case "tremida": {
      const tremer = (env) => `scale=${Math.round(W * 1.08 / 2) * 2}:${Math.round(H * 1.08 / 2) * 2},crop=${W}:${H}:x='(iw-${W})/2+${W}*0.035*sin(t*95)*${env}':y='(ih-${H})/2+${H}*0.022*cos(t*71)*${env}'`;
      return [`[0:v]${tremer(u)}[pa]`, `[1:v]${tremer(`(1-${u})`)}[pb]`];
    }
    case "glitch": {
      const px = Math.max(2, Math.round(W * 0.03));
      const g = `scale=${Math.round(W * 1.08 / 2) * 2}:${Math.round(H * 1.08 / 2) * 2},crop=${W}:${H}:x='(iw-${W})/2+${W}*0.05*(mod(floor(t*30)*37,7)/7-0.5)':y='(ih-${H})/2',rgbashift=rh=${px}:bh=-${px}:gv=${Math.round(px / 2)},noise=alls=18:allf=t`;
      return [`[0:v]${g}[pa]`, `[1:v]${g}[pb]`];
    }
    // mergulho (15/10, do Creator Studio reescrito): a câmera mergulha num ponto escuro da roupa (peito) e escurece;
    // a próxima sai do mesmo mergulho, voltando ao tamanho
    case "mergulho": {
      const mergulha = (e) => `scale=w='trunc(iw*(${e})/2)*2':h='trunc(ih*(${e})/2)*2':eval=frame,crop=${W}:${H}:x='(iw-${W})*0.5':y='(ih-${H})*0.68'`;
      return [`[0:v]${mergulha(`1+5*${u}*${u}`)},eq=brightness='-0.55*${u}':eval=frame,tmix=frames=3[pa]`,
        `[1:v]${mergulha(`1+2.5*(1-${u})*(1-${u})`)},eq=brightness='-0.55*(1-${u})':eval=frame,tmix=frames=3[pb]`];
    }
    case "esticar": return [`[0:v]scale=w='trunc(iw*(1+7*${u}*${u})/2)*2':h=ih:eval=frame,crop=${W}:${H}[pa]`, `[1:v]scale=w='trunc(iw*(1+7*(1-${u})*(1-${u}))/2)*2':h=ih:eval=frame,crop=${W}:${H}[pb]`];
    case "varrida": {
      const borrao = `avgblur=sizeX=${Math.max(2, Math.round(W * 0.03))}:sizeY=1`;
      return [`[0:v]split[a1][a2];[a2]hflip[a2f];[a1][a2f]hstack,crop=${W}:${H}:x='${W}*0.7*${u}':y=0,${borrao}[pa]`,
        `[1:v]split[b1][b2];[b2]hflip[b2f];[b1][b2f]hstack,crop=${W}:${H}:x='${W}*0.7*(1-${u})':y=0,${borrao}[pb]`];
    }
    case "luz": {
      // as duas imagens se misturam (fade nativo) e uma mancha de luz quente atravessa a tela
      const lw = 270, lh = Math.round(270 * H / W / 2) * 2;
      return [`[0:v][1:v]xfade=transition=fade:duration=${d}:offset=0[mix]`,
        `color=c=0xFFB463:s=${lw}x${lh}:r=${FPS}:d=${d},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*sin(PI*T/${d})*exp(-pow(X/W*0.8+Y/H*0.4-(T/${d}*1.8-0.2),2)/0.035)',scale=${W}:${H}[luz]`,
        `[mix][luz]overlay=0:0:shortest=1,format=yuv420p[p]`];
    }
  }
  return null;
}
async function gravarPassagem(i, e) {
  const A = join(TRABALHO, `img-${String(i - 1).padStart(3, "0")}.mp4`), B = join(TRABALHO, `img-${String(i).padStart(3, "0")}.mp4`);
  const d = e.duracao, h = r3(d / 2), LA = comprimentos[i - 1], saida = join(TRABALHO, `passagem-${String(i).padStart(3, "0")}.mp4`);
  const luz = e.tipo === "luz";
  const g = grafoDaPassagem(e.tipo, h, d);
  if (!g) return null;
  // luz: as duas metades inteiras (d) para o fade; as outras: metade final do que sai e a 2ª metade do começo do que entra
  const entradas = luz ? ["-ss", String(r3(LA - d)), "-t", String(d), "-i", A, "-t", String(d), "-i", B]
    : ["-ss", String(r3(LA - d)), "-t", String(h), "-i", A, "-ss", String(h), "-t", String(h), "-i", B];
  const grafo = [`[0:v]settb=AVTB,fps=${FPS},setpts=PTS-STARTPTS,format=yuv420p[e0]`, `[1:v]settb=AVTB,fps=${FPS},setpts=PTS-STARTPTS,format=yuv420p[e1]`,
    ...g.map((f) => f.replaceAll("[0:v]", "[e0]").replaceAll("[1:v]", "[e1]")),
    ...(luz ? [] : [`[pa]setsar=1,format=yuv420p[pa2]`, `[pb]setsar=1,format=yuv420p[pb2]`, `[pa2][pb2]concat=n=2:v=1:a=0[p]`])].join(";");
  await rodar(`passagem ${i}`, "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...entradas, "-filter_complex", grafo, "-map", "[p]",
    "-frames:v", String(Math.max(1, Math.round(d * FPS))), "-c:v", "libx264", ...x264, "-threads", THREADS, saida]);
  return saida;
}

// sem transição: junta os trechos sem regravar; com transição, a corrente de passagens entra direto na
// gravação final (uma gravação só): xfade onde o trecho entra com transição, concat onde é corte seco
let entradasDaImagem, grafoDaImagem;
if (!comTransicao) {
  await rodar("juntar imagem", "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0",
    "-i", join(TRABALHO, "imagem.txt"), "-c", "copy", join(TRABALHO, "imagem.mp4")]);
  entradasDaImagem = ["-i", join(TRABALHO, "imagem.mp4")];
  grafoDaImagem = { filtros: [], saida: "[0:v]", n: 1 };
} else {
  entradasDaImagem = plano.imagem.flatMap((_, i) => ["-i", join(TRABALHO, `img-${String(i).padStart(3, "0")}.mp4`)]);
  const filtros = plano.imagem.map((_, i) => `[${i}:v]settb=AVTB,fps=${FPS},setpts=PTS-STARTPTS[a${i}]`);
  // passagens de efeito: gravadas antes e encaixadas como mais uma entrada
  const passagens = new Map();
  for (let i = 1; i < plano.imagem.length; i++) {
    const e = plano.imagem[i].entrada;
    if (e?.expr) { const arq = await gravarPassagem(i, e); if (arq) passagens.set(i, arq); }
  }
  let nEntradas = plano.imagem.length;
  let atual = "[a0]", acumulado = comprimentos[0];
  for (let i = 1; i < plano.imagem.length; i++) {
    const e = plano.imagem[i].entrada, saida = `[s${i}]`;
    if (e && passagens.has(i)) {
      // o que já foi montado até o começo da passagem + a passagem + o resto do trecho que entra
      entradasDaImagem.push("-i", passagens.get(i));
      const ip = nEntradas++;
      filtros.push(`${atual}trim=end=${r3(acumulado - e.duracao)},setpts=PTS-STARTPTS[c${i}]`, `[${ip}:v]settb=AVTB,fps=${FPS},setpts=PTS-STARTPTS,setsar=1[p${i}]`,
        `[a${i}]trim=start=${e.duracao},setpts=PTS-STARTPTS[r${i}]`, `[c${i}][p${i}][r${i}]concat=n=3:v=1:a=0,settb=1/${FPS}${saida}`);
      acumulado = acumulado + comprimentos[i] - e.duracao;
    } else if (e) {
      filtros.push(`${atual}[a${i}]xfade=transition=${e.xfade}${e.expr ? `:expr='${e.expr}'` : ""}:duration=${e.duracao}:offset=${r3(acumulado - e.duracao)}${saida}`);
      acumulado = acumulado + comprimentos[i] - e.duracao;
    } else {
      // concat devolve o relógio 1/1.000.000; o xfade seguinte exige o mesmo das duas entradas (1/FPS) — erro de 05/10
      filtros.push(`${atual}[a${i}]concat=n=2:v=1:a=0,settb=1/${FPS}${saida}`);
      acumulado += comprimentos[i];
    }
    atual = saida;
  }
  grafoDaImagem = { filtros, saida: atual, n: nEntradas };
}

// ---------- 3b. molde da pessoa (04/10), trecho por trecho como a imagem, em meia resolução; onde o
// trecho não tem fundo tirado (ou é imagem), o molde é preto (o efeito "atrás" aparece inteiro ali)
let arquivoDoMolde = null;
if (comPessoa) {
  const Wm = Math.round(W / 4) * 2, Hm = Math.round(H / 4) * 2;
  const listaMolde = [];
  for (const [i, t] of plano.imagem.entries()) {
    const dur = r3(t.duracao), { antes, depois } = extras[i];
    const v = t.velocidade && t.velocidade !== 1 ? t.velocidade : 1; // o molde acelera junto com a imagem
    const inicioMidia = r3(t.de - antes * v), faltaNoInicio = inicioMidia < 0 ? r3(-inicioMidia / v) : 0, total = r3(dur + antes + depois);
    const molde = tipoDe.get(t.midia) === "video" ? moldeDe(t.arquivo) : null;
    const saida = join(TRABALHO, `molde-${String(i).padStart(3, "0")}.mp4`);
    const pad = faltaNoInicio || depois ? `,tpad=start_mode=clone:start_duration=${faltaNoInicio}:stop_mode=clone:stop_duration=${depois}` : "";
    progresso(62 + (5 * i) / plano.imagem.length, "recorte da pessoa");
    await rodar(`molde ${i + 1}/${plano.imagem.length}`, "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
      ...(molde ? ["-ss", String(Math.max(0, inicioMidia)), "-t", String(r3((total - faltaNoInicio) * v)), "-i", molde]
        : ["-f", "lavfi", "-i", `color=c=black:s=${Wm}x${Hm}:r=${FPS}:d=${total}`]),
      "-an", "-filter_complex", molde ? `[0:v]${v !== 1 ? `setpts=(PTS-STARTPTS)/${v},` : ""}${baseDoTrecho(t, antes, dur, Wm, Hm)},format=yuv420p${pad}[v]` : "[0:v]format=yuv420p[v]",
      "-map", "[v]", "-frames:v", String(Math.max(1, Math.round(total * FPS))), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16", "-threads", THREADS, saida]);
    listaMolde.push(saida);
  }
  arquivoDoMolde = join(TRABALHO, "molde.mp4");
  if (!comTransicao) {
    writeFileSync(join(TRABALHO, "molde.txt"), listaMolde.map((f) => `file '${f}'`).join("\n"));
    await rodar("juntar molde", "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(TRABALHO, "molde.txt"), "-c", "copy", arquivoDoMolde]);
  } else {
    // a mesma corrente de passagens da imagem (o molde "passa" junto com o vídeo)
    const filtros = listaMolde.map((_, i) => `[${i}:v]settb=AVTB,fps=${FPS},setpts=PTS-STARTPTS[a${i}]`);
    let atual = "[a0]", acumulado = comprimentos[0];
    for (let i = 1; i < listaMolde.length; i++) {
      const e = plano.imagem[i].entrada, saida = `[s${i}]`;
      // o molde passa junto com a imagem (a "luz" mexe no brilho, então no molde vira um esmaecer)
      // (as de efeito viram um esmaecer no molde: a pessoa recortada só aparece com efeito "atrás", raro numa passagem)
      if (e) { filtros.push(`${atual}[a${i}]xfade=transition=${e.expr ? "fade" : e.xfade}:duration=${e.duracao}:offset=${r3(acumulado - e.duracao)}${saida}`); acumulado = acumulado + comprimentos[i] - e.duracao; }
      else { filtros.push(`${atual}[a${i}]concat=n=2:v=1:a=0,settb=1/${FPS}${saida}`); acumulado += comprimentos[i]; }
      atual = saida;
    }
    await rodar("juntar molde", "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...listaMolde.flatMap((f) => ["-i", f]),
      "-filter_complex", filtros.join(";"), "-map", atual, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16", "-threads", THREADS, arquivoDoMolde]);
  }
}

// ---------- 4. som da fala, pedaço por pedaço (com rampas curtas para não estalar)
// vídeo sem som (gravação de tela muda, 04/10): o trecho entra como silêncio, em vez de derrubar a gravação
const comSom = new Map();
const temSom = (arquivo) => {
  if (!comSom.has(arquivo)) {
    const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", join(MIDIAS, arquivo)], { encoding: "utf8" });
    comSom.set(arquivo, r.status === 0 && r.stdout.trim().length > 0);
  }
  return comSom.get(arquivo);
};
const listaSom = [];
// "Tirar ruído" ligado e a voz limpa pronta: o trecho sai dela (o afftdn só fica para o que não tiver voz limpa)
// (09/10: a voz limpa só tem os trechos usados; trecho fora do .trechos.json sai do original, com o afftdn)
const limpaDoArquivo = (arquivo, de, ate) => {
  const a = join(LIMPAS, `${arquivo}.flac`);
  if (!plano.preset.audio.reduzir_ruido || !existsSync(a)) return null;
  let feitos = null; try { feitos = JSON.parse(readFileSync(`${a}.trechos.json`, "utf8")); } catch { /* feita do vídeo inteiro */ }
  return !feitos || feitos.some(([x, y]) => de >= x - 0.05 && ate <= y + 0.05) ? a : null;
};
let trechosSemLimpa = 0;
for (const [i, s] of plano.som.entries()) {
  const dur = r3(s.duracao);
  const saida = join(TRABALHO, `som-${String(i).padStart(3, "0")}.wav`);
  // fala acelerada: lê v× mais e atempo comprime sem afinar a voz (0,5 a 2 numa passada só)
  const v = s.velocidade && s.velocidade !== 1 ? s.velocidade : 1;
  const limpa = temSom(s.arquivo) ? limpaDoArquivo(s.arquivo, s.de, s.de + dur * v) : null;
  if (temSom(s.arquivo) && !limpa) trechosSemLimpa++;
  const fonteDoSom = temSom(s.arquivo) ? ["-ss", String(s.de), "-t", String(r3(dur * v + 0.05)), "-i", limpa ?? join(MIDIAS, s.arquivo)] : ["-f", "lavfi", "-t", String(dur), "-i", "anullsrc=r=48000:cl=stereo"];
  progresso(67 + (5 * i) / plano.som.length, "som");
  await rodar(`som ${i + 1}/${plano.som.length}`, "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
    ...fonteDoSom, "-vn",
    "-af", `${v !== 1 && temSom(s.arquivo) ? `atempo=${v},` : ""}volume=${s.volume},afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, r3(dur - 0.03))}:d=0.03,apad=whole_dur=${dur}`,
    "-t", String(dur), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", saida]);
  listaSom.push(`file '${saida}'`);
}
writeFileSync(join(TRABALHO, "som.txt"), listaSom.join("\n"));
await rodar("juntar som", "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0",
  "-i", join(TRABALHO, "som.txt"), "-c", "copy", join(TRABALHO, "som.wav")]);

// Sons de efeito na medida da voz (15/10): os arquivos são feitos para uma voz bem gravada (pico perto de -3 dB).
// Voz gravada baixa ficava atropelada pelo clique e pelo woosh; o som de efeito abaixa na mesma proporção da voz
// (nunca sobe, e não passa de 1/4 do volume dele). Narração e áudio solto não mudam.
const PICO_DE_REFERENCIA = -3;
function medidaDaVoz() {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", join(TRABALHO, "som.wav"), "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" });
  const pico = Number(/max_volume:\s*(-?[\d.]+) dB/.exec(r.stderr ?? "")?.[1]);
  if (!Number.isFinite(pico)) return 1;
  return Math.max(0.25, Math.min(1, Math.pow(10, (pico - PICO_DE_REFERENCIA) / 20)));
}
const ganhoDosEfeitos = (plano.linha.sons ?? []).some((x) => projeto.midias.find((m) => m.id === x.midia)?.origem?.startsWith("som:")) ? medidaDaVoz() : 1;
if (ganhoDosEfeitos < 1) console.error(`sons de efeito a ${Math.round(ganhoDosEfeitos * 100)}% (voz gravada baixa)`);

// ---------- 4b. capa (04/10): um quadro do vídeo (sem legenda nem efeitos) ou uma imagem, com o título
// por cima no estilo do título de abertura. Sai como <saida>-capa.jpg; com no_inicio, vai também no 1º quadro.
const capa = final && !janela ? projeto.conteudo.capa : null;
let arquivoDaCapa = null;
if (capa) {
  try {
    const baseCapa = join(TRABALHO, "capa-base.png");
    if (capa.midia) {
      const m = projeto.midias.find((x) => x.id === capa.midia);
      await rodar("capa (imagem)", "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", join(MIDIAS, m.arquivo),
        "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`, "-frames:v", "1", baseCapa]);
    } else {
      // em que trecho cai o tempo da capa (o arquivo do trecho tem a sobra "antes" da transição no começo)
      let acc = 0, i = 0;
      while (i < plano.imagem.length - 1 && capa.tempo >= acc + plano.imagem[i].duracao) { acc += plano.imagem[i].duracao; i++; }
      const local = Math.max(0, r3(capa.tempo - acc + extras[i].antes));
      await rodar("capa (quadro)", "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(local), "-i", join(TRABALHO, `img-${String(i).padStart(3, "0")}.mp4`), "-frames:v", "1", baseCapa]);
    }
    const tituloCapa = join(TRABALHO, "capa-titulo.png");
    let comTitulo = false;
    if (capa.titulo || capa.destaque) {
      const { chromium } = await import("playwright-core");
      const executavel = [arg.chromium, process.env.DNOS_CHROMIUM, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"].filter(Boolean).find((c) => existsSync(c));
      const nav = await chromium.launch({ executablePath: executavel, headless: true, args: ARGS_DO_NAVEGADOR });
      const pag = await nav.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      const faces = FONTES_DOS_EFEITOS.map((f) => `@font-face{font-family:"${f.familia}";font-weight:${f.variavel ? "100 900" : f.peso};font-style:${f.italico ? "italic" : "normal"};src:url("${urlDe(FONTES)}/${f.arquivo}")}`).join("\n");
      const html = join(TRABALHO, "capa.html");
      writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>${faces}html,body{margin:0;background:transparent;width:${W}px;height:${H}px;overflow:hidden}#quadro{position:relative;width:${W}px;height:${H}px}</style><div id="quadro"></div><script>window.__dnosEndereco=${JSON.stringify(String(process.env.DNOS_URL || "").replace(/\/$/, ""))};${readFileSync(join(AQUI, "lib/camadas.js"), "utf8")}</script>`);
      await pag.goto(`${urlDe(html)}`);
      await pag.evaluate(async ({ titulo, destaque, escala }) => {
        await Promise.all([...document.fonts].map((f) => f.load().catch(() => {})));
        const fx = DnosVideo.criarCamadaDeEfeitos(document.getElementById("quadro"), [{ id: "capa", receita: "titulo-abertura", inicio: 0, fim: 3, parametros: { titulo: titulo ?? "", destaque: destaque ?? "" } }], escala, { duracaoVideo: 3, inicioJanela: 0 });
        fx.desenhar(1.6); // já assentado
        await document.fonts.ready;
      }, { titulo: capa.titulo, destaque: capa.destaque, escala: W / 1080 });
      const cdp = await pag.context().newCDPSession(pag);
      await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
      writeFileSync(tituloCapa, Buffer.from(data, "base64"));
      await nav.close();
      comTitulo = true;
    }
    arquivoDaCapa = SAIDA.replace(/\.mp4$/i, "") + "-capa.jpg";
    await rodar("capa", "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", baseCapa, ...(comTitulo ? ["-i", tituloCapa, "-filter_complex", "[0:v][1:v]overlay=0:0"] : []),
      "-frames:v", "1", "-q:v", "2", arquivoDaCapa]);
  } catch (e) { console.error(`aviso: a capa não saiu (${e.message ?? e})`); arquivoDaCapa = null; }
}

// ---------- 5. junta tudo: imagem + legenda + som tratado
progresso(75, "legenda e efeitos");
await legendaPronta;
// música de fundo (biblioteca): começa em musica.de (+ a janela), repete se acabar, entra e sai suave
// e, com abaixa_na_voz, baixa sozinha quando há fala (sidechain com a voz)
const musica = projeto.conteudo.musica;
const arqMusica = musica && musica.volume > 0 ? projeto.midias.find((m) => m.id === musica.midia)?.arquivo : null;
// voz (04/10): tirar ruído, voz mais clara (grave embolado fora, presença da fala) e volume igual entre os trechos
const pa = plano.preset.audio;
const voz = [...(pa.reduzir_ruido && trechosSemLimpa ? ["afftdn=nf=-25"] : []), ...(pa.voz_clara ? ["highpass=f=90", "equalizer=f=3200:t=q:w=1.1:g=3"] : []), ...(pa.nivelar ? ["dynaudnorm=f=250:g=15:p=0.9"] : [])];
const audio = [];
// vídeo só de motion sem música nem som (28/11): o fundo é silêncio puro e o loudnorm, numa janela curta (amostra),
// devolve NaN e o aac recusa ("Input contains NaN"); silêncio não tem o que nivelar
const soSilencio = projeto.briefing?.so_motion === true && !arqMusica && !(plano.linha.sons ?? []).some((x) => x.fim > plano.de && x.inicio < plano.ate);
if (!soSilencio) audio.push(`loudnorm=I=${plano.preset.audio.volume_alvo}:TP=-1.5:LRA=11`);
audio.push("aresample=48000",
  `afade=t=out:st=${Math.max(0, r3(plano.duracao - 0.3))}:d=0.3`);
const { filtros: fImg, saida: imgSaida, n: nImg } = grafoDaImagem;
const entradaDaMusica = arqMusica ? ["-stream_loop", "-1", "-ss", String(r3(musica.de + plano.de)), "-i", join(MIDIAS, arqMusica)] : [];
const iLeg = nImg, iSom = nImg + 1;
// tela dividida com vídeo na outra metade: cada um entra como mais uma entrada, depois do som
const entradasDasMetades = [], fMetades = [];
let comMetades = zoomDeImpacto ? "[base]" : imgSaida;
if (janelaDoVideo) {
  // o vídeo inteiro escala por s e vai para (x, y) sobre preto; o que passa da janela fica sob o fundo da camada
  const { s, x, y } = janelaDoVideo;
  fMetades.push(`${comMetades}scale=w='max(2,trunc(${W}*${s}/2)*2)':h='max(2,trunc(${H}*${s}/2)*2)':eval=frame[janela]`,
    `color=c=black:s=${W}x${H}:r=${FPS}[preto]`, `[preto][janela]overlay=x='${W}*${x}':y='${H}*${y}':eval=frame:shortest=1[enquadrado]`);
  comMetades = "[enquadrado]";
}
for (const [k, o] of outrasMetades.entries()) {
  const i = iSom + 1 + k, w = Math.round(W * o.janela.w / 2) * 2, h = Math.round(H * o.janela.h / 2) * 2;
  const atraso = Math.max(0, -o.inicio), dur = r3(o.fim - Math.max(0, o.inicio));
  entradasDasMetades.push("-ss", String(r3(o.inicio_midia + atraso)), "-t", String(dur), "-i", join(MIDIAS, projeto.midias.find((m) => m.id === o.midia).arquivo));
  const P = o.progresso;
  fMetades.push(`[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${FPS},tpad=stop_mode=clone:stop_duration=${dur},setpts=PTS-STARTPTS+${r3(Math.max(0, o.inicio))}/TB[metade${k}]`, // vídeo mais curto que o efeito: segura o último quadro
    `${comMetades}[metade${k}]overlay=x='${W}*(${o.janela.x}+(${o.vem[0]})*(1-${P})*${o.janela.w})':y='${H}*(${o.janela.y}+(${o.vem[1]})*(1-${P})*${o.janela.h})':eval=frame:eof_action=pass:enable='between(t,${r3(o.inicio)},${r3(o.fim)})'[metadeok${k}]`);
  comMetades = `[metadeok${k}]`;
}
// PNG das camadas (06/10): quadro todo opaco (cena animada de tela cheia) sai em RGB, o resto em RGBA;
// -reinit_filter 0 converte em vez de refazer o grafo (refazer cortava o vídeo no meio)
// pessoa recortada (04/10): o vídeo pronto + efeitos atrás + a pessoa (vídeo × molde) por cima
const entradasDaPessoa = [], fPessoa = [];
if (comPessoa) {
  await atrasPronto;
  const iAtras = iSom + 1 + outrasMetades.length + (arqMusica ? 1 : 0), iMolde = iAtras + 1;
  entradasDaPessoa.push("-reinit_filter", "0", "-framerate", String(FPS), "-i", join(pastaAtras, "%05d.png"), "-i", arquivoDoMolde);
  const zm = zoomDeImpacto ? `,scale=w='trunc(${W}*${zoomDeImpacto}/2)*2':h='trunc(${H}*${zoomDeImpacto}/2)*2':eval=frame,${corteDoZoom}` : "";
  fPessoa.push(`[${iMolde}:v]scale=${W}:${H},fps=${FPS}${zm},format=gray[molde0]`);
  let molde = "[molde0]";
  if (janelaDoVideo) {
    const { s, x, y } = janelaDoVideo;
    fPessoa.push(`${molde}scale=w='max(2,trunc(${W}*${s}/2)*2)':h='max(2,trunc(${H}*${s}/2)*2)':eval=frame[moldej]`,
      `color=c=black:s=${W}x${H}:r=${FPS},format=gray[moldepreto]`, `[moldepreto][moldej]overlay=x='${W}*${x}':y='${H}*${y}':eval=frame:shortest=1,format=gray[moldeok]`);
    molde = "[moldeok]";
  }
  // contorno branco da pessoa (07/10, colagem): enquanto um efeito atrás pede, o molde engordado e pintado de
  // branco entra por baixo da pessoa (o "adesivo"); borrar e cortar no limiar engorda o molde uns 8 px
  const contornos = efeitosAtras.filter((x) => ["sim", "true", true].includes(x.parametros?.contorno_pessoa));
  let fundoAtras = "[vatras0]";
  fPessoa.push(`${comMetades}split=2[vfundo][vpessoa]`, `[vfundoV][${iAtras}:v]overlay=0:0:shortest=1[vatras0]`);
  if (contornos.length) {
    const r = Math.max(4, Math.round(W * 0.009)), quando = contornos.map((x) => `between(t,${x.inicio},${x.fim})`).join("+");
    fPessoa.push(`${molde}split=2[moldeP][moldeC]`, `[moldeC]boxblur=${r}:1,lut=y='if(gt(val,18),255,0)'[moldeG]`,
      `color=c=white:s=${W}x${H}:r=${FPS},format=yuva420p[branco]`, `[branco][moldeG]alphamerge[contorno]`,
      `[vatras0][contorno]overlay=0:0:shortest=1:enable='${quando}'[vatras]`);
    molde = "[moldeP]"; fundoAtras = "[vatras]";
  }
  // clone (15/10): a pessoa recortada, deslocada para os lados, entra por trás da original, uma cópia de cada vez
  const clones = efeitosAtras.filter((x) => x.receita === "clone");
  const lados = [-0.3, 0.3, -0.58, 0.58];
  const copias = clones.flatMap((x) => Array.from({ length: Math.max(1, Math.min(4, Math.round(Number(x.parametros?.copias) || 2))) }, (_, j) => ({ x, j })));
  if (!copias.length) fPessoa.push(`[vpessoa]format=yuva420p[vp]`, `[vp]${molde}alphamerge[pessoa]`, `${fundoAtras}[pessoa]overlay=0:0:shortest=1[compessoa]`);
  else {
    fPessoa.push(`[vpessoa]format=yuva420p[vp]`, `[vp]${molde}alphamerge[pessoa0]`, `[pessoa0]split=${copias.length + 1}[pessoa]${copias.map((_, k) => `[cl${k}]`).join("")}`);
    let base = fundoAtras;
    copias.forEach(({ x, j }, k) => {
      const a = r3(x.inicio + j * 0.2), b = r3(x.fim), fora = r3(Math.max(a + 0.1, b - 0.25));
      fPessoa.push(`[cl${k}]eq=brightness=-0.04,fade=t=in:st=${a}:d=0.2:alpha=1,fade=t=out:st=${fora}:d=0.25:alpha=1[clf${k}]`,
        `${base}[clf${k}]overlay=x=${Math.round(lados[j % 4] * W)}:y=0:shortest=1:enable='between(t,${a},${b})'[clb${k}]`);
      base = `[clb${k}]`;
    });
    fPessoa.push(`${base}[pessoa]overlay=0:0:shortest=1[compessoa]`);
  }
  comMetades = "[compessoa]";
}
// vídeo por cima (04/10): cada um na caixa dele; sem fundo, com o molde dele
const entradasPorCima = [], fPorCima = [];
// janela do apresentador (29/11): entra depois da camada desenhada, acima de tudo
const acimaDeTudo = [];
let fundoComVideos = "[vfundo]";
{
  let i = iSom + 1 + outrasMetades.length + (arqMusica ? 1 : 0) + (comPessoa ? 2 : 0);
  for (const [k, o] of porCima.entries()) {
    const m = projeto.midias.find((x) => x.id === o.midia);
    if (!m) continue;
    // trechos da tela de produto (28/11): numa janela (amostra, foto do olhar), o trecho que já passou ou que ainda não
    // chegou fica de fora (a duração dele na janela seria negativa e o ffmpeg recusa o filtro)
    if (o.fim <= 0.001 || o.inicio >= plano.duracao - 0.001) continue;
    const bw = Math.max(2, Math.round((o.w * W) / 2) * 2), bh = Math.max(2, Math.round((o.h * H) / 2) * 2);
    const bx = Math.round((o.cx - o.w / 2) * W), by = Math.round((o.cy - o.h / 2) * H);
    const atraso = Math.max(0, -o.inicio), ini = r3(Math.max(0, o.inicio)), dur = r3(o.fim - ini);
    // aproxima (zoom) e centra na altura do rosto (foco), como a prévia
    const z = o.zoom || 1, zw = Math.max(2, Math.round((bw * z) / 2) * 2), zh = Math.max(2, Math.round((bh * z) / 2) * 2);
    // tela de produto (28/11): câmera por área (o tempo do filtro é o da gravação: volta ao do efeito pela velocidade e
    // pelo que a janela pulou) e a gravação acelerada (lê dur × velocidade e comprime o tempo)
    // fx (29/11, janela do apresentador): o recorte centra no x do rosto, não só no meio
    let cortaX = o.fx !== undefined ? `'max(0,min(iw-ow,iw*${o.fx.toFixed(3)}-ow/2))'` : "(iw-ow)/2";
    let cortaY = `'max(0,min(ih-oh,ih*${(o.foco ?? 0.5).toFixed(3)}-oh/2))'`;
    // janela do apresentador: o recorte segue o rosto (trilha suavizada; o rosto um pouco acima do meio da janela)
    const trilha = o.seguirRosto ? trilhaDoRosto(m, o.inicio_midia + atraso, o.inicio_midia + atraso + dur) : null;
    if (trilha) {
      const tm = `(${r3(o.inicio_midia + atraso)}+t)`;
      cortaX = `'max(0,min(iw-ow,iw*(${expressaoDaTrilha(trilha, "x", tm)})-ow/2))'`;
      cortaY = `'max(0,min(ih-oh,ih*(${expressaoDaTrilha(trilha, "y", tm)})-oh*0.42))'`;
    }
    let cobrir = `scale=${zw}:${zh}:force_original_aspect_ratio=increase,crop=${bw}:${bh}:${cortaX}:${cortaY},setsar=1,fps=${FPS},setpts=PTS-STARTPTS+${ini}/TB`;
    if (o.camera) {
      // tela de produto (28/11): cada tela vira antes um clipe no tamanho do cartão, uma por vez — a junção abria
      // todas as gravações (3200×1800) ao mesmo tempo e passava de 3 GB num vídeo de 12 telas. A câmera por área
      // usa o tempo do efeito (o do filtro é o da gravação: volta pela velocidade, pelo que a janela pulou e pelos
      // trechos anteriores); a gravação acelerada lê dur × velocidade e comprime o tempo.
      const v = o.velocidade || 1, clipe = join(TRABALHO, `tela-${k}.mp4`);
      await rodar(`tela de produto ${k + 1}`, "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-threads", "1",
        "-ss", String(r3(o.inicio_midia + atraso * v)), "-t", String(r3(dur * v)), "-i", join(MIDIAS, m.arquivo),
        // gravação que acaba antes da tela: segura o último quadro (como o editor), em vez de deixar o cartão vazio;
        // o tpad vem antes da câmera para ela continuar andando no tempo certo
        "-vf", `tpad=stop_mode=clone:stop_duration=${r3(dur * v + 1)},${filtroDaCamera(o.camera.areas, o.camera.aspectoCaixa, o.camera.aspectoMidia, bw, bh, `(T/${v}+${r3(atraso + (o.camera.desde || 0))})`)},setsar=1,setpts=(PTS-STARTPTS)/${v},fps=${FPS}`,
        "-an", "-t", String(dur), "-c:v", "libx264", ...x264, "-pix_fmt", "yuv420p", "-threads", THREADS, clipe]);
      // trecho além do fim da gravação: o clipe sai sem imagem e a junção inteira quebraria; a tela fica de fora
      const temImagem = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=index", "-of", "csv=p=0", clipe], { encoding: "utf8" }).stdout.trim() !== "";
      if (!temImagem) { console.error(`aviso: a tela de produto ${k + 1} não tem imagem (a gravação acaba antes de ${r3(o.inicio_midia)} s); ficou de fora`); continue; }
      cobrir = `setsar=1,setpts=PTS-STARTPTS+${ini}/TB`;
      entradasPorCima.push("-i", clipe);
    } else entradasPorCima.push("-ss", String(r3(o.inicio_midia + atraso)), "-t", String(dur), "-i", join(MIDIAS, m.arquivo));
    const iv = i++;
    let fonte = `[pc${k}]`;
    fPorCima.push(`[${iv}:v]${cobrir}[pc${k}]`);
    const molde = o.semFundo ? moldeDe(m.arquivo) : null;
    if (molde) {
      entradasPorCima.push("-ss", String(r3(o.inicio_midia + atraso)), "-t", String(dur), "-i", molde);
      const im = i++;
      fPorCima.push(`[${im}:v]${cobrir},format=gray[pcm${k}]`, `[pc${k}]format=yuva420p[pcy${k}]`, `[pcy${k}][pcm${k}]alphamerge[pca${k}]`);
      fonte = `[pca${k}]`;
    }
    // bolinha (06/10): máscara redonda (borda suave), feita uma vez como imagem e repetida
    if (o.circulo || o.raio) {
      // 29/11: a mesma máscara serve à bolinha (raio = metade) e aos cantos arredondados da janela do apresentador
      const mascara = join(TRABALHO, `circulo-${k}.png`), raio = o.circulo ? Math.min(bw, bh) / 2 : Math.min(bw, bh) * Math.min(0.5, o.raio);
      const mx = (bw / 2).toFixed(1), my = (bh / 2).toFixed(1), ix = (bw / 2 - raio).toFixed(1), iy = (bh / 2 - raio).toFixed(1);
      await rodar(`máscara ${k + 1}`, "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=black:s=${bw}x${bh}`, "-frames:v", "1",
        "-vf", `format=gray,geq=lum='255*clip((${raio.toFixed(1)}-hypot(max(abs(X+0.5-${mx})-${ix},0),max(abs(Y+0.5-${my})-${iy},0)))/1.5+0.5,0,1)'`, mascara]);
      entradasPorCima.push("-loop", "1", "-t", String(r3(o.fim - ini + 1)), "-i", mascara);
      const ic = i++;
      if (molde) fPorCima.push(`[${ic}:v]format=gray,fps=${FPS},setpts=PTS-STARTPTS+${ini}/TB[pcc${k}]`, `${fonte}alphaextract[pcx${k}]`, `[pcx${k}][pcc${k}]blend=all_mode=multiply[pcm2${k}]`, `${fonte}[pcm2${k}]alphamerge[pcr${k}]`);
      else fPorCima.push(`[${ic}:v]format=gray,fps=${FPS},setpts=PTS-STARTPTS+${ini}/TB[pcc${k}]`, `${fonte}format=yuva420p[pcy2${k}]`, `[pcy2${k}][pcc${k}]alphamerge[pcr${k}]`);
      fonte = `[pcr${k}]`;
    }
    if (o.acima) { acimaDeTudo.push({ fonte, bx, by, ini, fim: r3(o.fim) }); continue; }
    if (o.atras && comPessoa) {
      fPorCima.push(`${fundoComVideos}${fonte}overlay=x=${bx}:y=${by}:eof_action=pass:enable='between(t,${ini},${r3(o.fim)})'[pcatras${k}]`);
      fundoComVideos = `[pcatras${k}]`;
      continue;
    }
    fPorCima.push(`${comMetades}${fonte}overlay=x=${bx}:y=${by}:eof_action=pass:enable='between(t,${ini},${r3(o.fim)})'[pcok${k}]`);
    comMetades = `[pcok${k}]`;
  }
  if (comPessoa) fPorCima.push(`${fundoComVideos}null[vfundoV]`);
}
// zoom de impacto (efeito na imagem): escala o vídeo pela expressão e recorta no centro, antes da camada
const fZoom = zoomDeImpacto ? [`${imgSaida}scale=w='trunc(${W}*${zoomDeImpacto}/2)*2':h='trunc(${H}*${zoomDeImpacto}/2)*2':eval=frame,${corteDoZoom}[base]`] : [];
// narração / sons soltos (04/10): cada um entra no tempo dele e se mistura com a fala antes do tratamento
const sonsNaJanela = (plano.linha.sons ?? []).filter((x) => x.fim > plano.de && x.inicio < plano.ate);
const entradasDosSons = [], fSons = [];
function prepararSons(iPrimeiro) {
  sonsNaJanela.forEach((x, k) => {
    const m = projeto.midias.find((mm) => mm.id === x.midia);
    if (!m) return;
    const ini = Math.max(x.inicio, plano.de), fim = Math.min(x.fim, plano.ate), dur = r3(fim - ini);
    if (dur <= 0.02) return;
    entradasDosSons.push("-ss", String(r3(x.de + (ini - x.inicio))), "-t", String(dur), "-i", join(MIDIAS, m.arquivo));
    const i = iPrimeiro + entradasDosSons.filter((a) => a === "-i").length - 1;
    const atraso = Math.round((ini - plano.de) * 1000);
    const ganho = m.origem?.startsWith("som:") ? ganhoDosEfeitos : 1;
    fSons.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${r3((x.volume ?? 1) * ganho)},afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, r3(dur - 0.03))}:d=0.03,adelay=${atraso}:all=1[sm${k}]`);
  });
  if (!fSons.length) return `[${iSom}:a]`;
  const rotulos = fSons.map((f) => f.slice(f.lastIndexOf("[")));
  fSons.push(`[${iSom}:a]${rotulos.join("")}amix=inputs=${rotulos.length + 1}:duration=first:normalize=0[vozmix]`);
  return "[vozmix]";
}
let entradaDaVoz = `[${iSom}:a]`;
function grafoDoSom() {
  const vozF = voz.length ? voz.join(",") : "anull";
  if (!arqMusica) return [...fSons, `${entradaDaVoz}${[...voz, ...audio].join(",")}[a]`];
  const iMus = iSom + 1 + outrasMetades.length, d = r3(plano.duracao);
  const mus = `[${iMus}:a]atrim=0:${d},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${musica.volume},afade=t=in:d=0.6,afade=t=out:st=${Math.max(0, r3(d - 1.5))}:d=1.5`;
  if (!musica.abaixa_na_voz) return [...fSons, `${entradaDaVoz}${vozF}[voz]`, `${mus}[mus]`, `[voz][mus]amix=inputs=2:duration=first:normalize=0,${audio.join(",")}[a]`];
  return [...fSons, `${entradaDaVoz}${vozF},asplit=2[voz][chave]`, `${mus}[mus]`,
    `[mus][chave]sidechaincompress=threshold=0.05:ratio=4:attack=20:release=500:makeup=1[musd]`,
    `[voz][musd]amix=inputs=2:duration=first:normalize=0,${audio.join(",")}[a]`];
}
// capa no primeiro quadro (no_inicio): a imagem da capa cobre só o quadro 0
const iCapa = iSom + 1 + outrasMetades.length + (arqMusica ? 1 : 0) + (comPessoa ? 2 : 0) + entradasPorCima.filter((x) => x === "-i").length;
const capaNoInicio = !!(arquivoDaCapa && capa?.no_inicio);
const entradaDaCapa = capaNoInicio ? ["-i", arquivoDaCapa] : [];
entradaDaVoz = prepararSons(iCapa + (capaNoInicio ? 1 : 0));
const grafoFinal = [...fImg, ...fZoom, ...fMetades, ...fPessoa, ...fPorCima,
  `${comMetades}[${iLeg}:v]overlay=0:${faixaY}:shortest=1${acimaDeTudo.length ? "[vleg]" : `,format=yuv420p${capaNoInicio ? "[vsemcapa]" : "[v]"}`}`,
  ...acimaDeTudo.map((a, j) => `${j ? `[vac${j - 1}]` : "[vleg]"}${a.fonte}overlay=x=${a.bx}:y=${a.by}:eof_action=pass:enable='between(t,${a.ini},${a.fim})'`
    + (j === acimaDeTudo.length - 1 ? `,format=yuv420p${capaNoInicio ? "[vsemcapa]" : "[v]"}` : `[vac${j}]`)),
  ...(capaNoInicio ? [`[${iCapa}:v]scale=${W}:${H},format=yuv420p[capa]`, `[vsemcapa][capa]overlay=0:0:enable='lt(t,${r3(1 / FPS)})',format=yuv420p[v]`] : []),
  ...(SEM_SOM ? [] : grafoDoSom())].join(";\n");
writeFileSync(join(TRABALHO, "final.txt"), grafoFinal);
progresso(85, "juntando tudo");
await rodar("juntar tudo", "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
  ...entradasDaImagem, "-reinit_filter", "0", "-framerate", String(FPS), "-i", join(pastaLeg, "%05d.png"), "-i", join(TRABALHO, "som.wav"), ...entradasDasMetades, ...entradaDaMusica, ...entradasDaPessoa, ...entradasPorCima, ...entradaDaCapa, ...entradasDosSons,
  OPCAO_DO_GRAFO, join(TRABALHO, "final.txt"),
  "-map", "[v]", ...(SEM_SOM ? ["-an"] : ["-map", "[a]"]), "-r", String(FPS), "-c:v", "libx264", ...(final ? ["-preset", PRESET_FINAL, "-crf", "18"] : ["-preset", "veryfast", "-crf", "26"]),
  "-threads", THREADS, ...(SEM_SOM ? [] : ["-c:a", "aac", "-b:a", final ? "192k" : "128k"]), "-movflags", "+faststart", "-t", String(plano.duracao), SAIDA]);

if (!arg.manter) rmSync(TRABALHO, { recursive: true, force: true });
const picos = medidas.map((m) => m.pico_mb).filter((x) => x !== null);
console.log(JSON.stringify({
  ok: true, modo: MODO, saida: SAIDA, capa: arquivoDaCapa, duracao_video: plano.duracao, tamanho: `${W}x${H}`,
  segundos_total: +((Date.now() - t0) / 1000).toFixed(1), pico_ffmpeg_mb: picos.length ? Math.max(...picos) : null,
  trechos: { imagem: plano.imagem.length, som: plano.som.length }, legenda: { quadros, desenhados },
  // tempos contados do começo do vídeo gerado (a conferência soma o começo da janela)
  ...(amostrasDeTexto.length ? { texto: resumirTexto(amostrasDeTexto, PASSO_DO_TEXTO / FPS, { linhasDaLegenda: legendaContaLinhas(leg) }) } : {}),
  // foto da edição com a medida do texto (19/11): a medição crua, para o serviço juntar as de várias fotos
  ...(process.env.DNOS_TEXTO_BRUTO === "1" && amostrasDeTexto.length ? { texto_bruto: amostrasDeTexto, linhas_da_legenda: legendaContaLinhas(leg) } : {}),
  etapas: medidas.filter((m) => !/^(imagem|som) \d/.test(m.etapa)).concat([
    { etapa: "imagem (soma)", segundos: +medidas.filter((m) => m.etapa.startsWith("imagem ")).reduce((s, m) => s + m.segundos, 0).toFixed(1) },
    { etapa: "som (soma)", segundos: +medidas.filter((m) => m.etapa.startsWith("som ")).reduce((s, m) => s + m.segundos, 0).toFixed(1) },
  ]),
}));
