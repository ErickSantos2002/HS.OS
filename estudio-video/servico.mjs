#!/usr/bin/env node
// Serviço do dn.estudio (02/10). Roda na máquina de vídeo e é quem a Cora
// (ferramenta editar_video) e o editor do dn.os usam:
//
//   POST /api            {acao, ...}  com Authorization: Bearer <ESTUDIO_TOKEN>
//     novo     baixa os vídeos, analisa (fala, pausas, rosto, câmera) e cria o projeto
//     montar   transforma a escolha de frases em montagem (montagem.ts) e gera a prévia
//     operar   aplica operações no projeto (as mesmas do editor)
//     gerar    prévia, amostra (janela) ou final, na fila
//     estado   como está um trabalho/projeto; espera até `esperar` segundos pelo fim
//     ler      resumo do projeto (cenas, pedaços, notas, histórico)
//   POST /mcp            o mesmo, como servidor MCP (ferramenta editar_video): é por aqui
//                        que Cora, outros agentes, Claude Code ou Codex editam
//   GET  /a/<assinatura>/<projeto>/<arquivo>   arquivos do projeto por link assinado
//   PUT  /a/<assinatura>/<projeto>/projeto.json  o editor salva (assinatura com escopo de edição)
//   POST /a/<assinatura e>/<projeto>/origem       o cartão no chat diz de que conversa o projeto veio (uma vez)
//   POST /api {acao: "listar"}                     a tela inicial do dn.estudio (pela função estudio-projetos do dn.os)
//   /.well-known/…, /register, /authorize, /token  login dos conectores (oauth.mjs): o /mcp aceita a chave do
//                                                   dn.estudio (agentes) ou o token de uma pessoa que aprovou no dn.os
//
// Um trabalho pesado por vez (análise ou render): a máquina de vídeo é pequena e
// a fila é o que garante que um vídeo não derrube outro.
//
// Uso: ESTUDIO_TOKEN=... node servico.mjs --porta 8790 --dados /var/lib/dnos-estudio \
//        --publico https://video.exemplo --python /opt/estudio/venv/bin/python --fontes /opt/estudio/fontes --threads 4 \
//        [--modelo-fala small] [--guardar-dias 14]
import { createServer } from "node:http";
import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync, spawn } from "node:child_process";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { chmodSync, closeSync, copyFileSync, createReadStream, createWriteStream, existsSync, linkSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { detalheDoParado, fimQueFica, nomeDoMind, quemParou, tempoMaxDaAnalise } from "./parar.mjs";
import { finalGuardado } from "./copia-de-seguranca.mjs";
import { problemaDaFicha, problemaDaAprovacao, travaDoGerar, temLogo, capaTemTitulo, ORIGENS_DE_PESSOA, METODO as METODO_COPIAR_ESTILO } from "./copiar-estilo.mjs";
import { avisosDaCena, momentosParaOlhar, naTelaEm, larguraDaFoto, resumirTexto, aplicarProposta, aplicarVarias, argumentosDoSom, catalogoDeMotion, cenaDoEfeito, catalogoParaAgentes, sonsAutomaticos, SONS_DE_EFEITO, lerProjeto, linhaDoTempo, estiloDoPedaco, presetEfetivo, montarBlocos, midiaEm, novoProjeto, proporMontagem, suspeitasDeErro, vaiAtras, usaPessoaRecortada, ESTILOS_DE_VIDEO, ESTILOS_DE_EDICAO, revisarMontagem, momentosDaFala, conferenciaAutomatica, ritmoDoEstilo, kitDoProjeto, validarRoteiro, efeitosComTextoPadrao, efeitosForaDoRoteiro, RECEITAS, MODELOS_DE_MOTION, ajustarArea, bordasComTexto, lerAreas, lerTrechos, parametrosEfetivos, PASSAGEM, cartaoDaTela, aspectoDoCartaoDaTela, enquadroDaArea } from "./lib/video.mjs";
import { DESCRICAO, montarPedido, parametros } from "./ferramenta.mjs";
import { buscarDeFora } from "./buscar.mjs";
import { criarOAuth } from "./oauth.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const arg = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i]; if (!k.startsWith("--")) continue;
  const v = process.argv[i + 1]; if (v === undefined || v.startsWith("--")) arg[k.slice(2)] = true; else { arg[k.slice(2)] = v; i++; }
}
const PORTA = Number(arg.porta ?? 8790);
const DADOS = resolve(arg.dados ?? "/var/lib/dnos-estudio");
// caixa de entrada (04/10): o agente copia para cá um arquivo que ele já tem na máquina (vídeo que a Cora
// baixou do Higgsfield, por exemplo — a pasta dele só abre para ele) e manda o caminho no anexar.
// Aberta para escrita de todos (com sticky bit); o dn.estudio lê, copia para o projeto e apaga daqui.
const ENTRADA = join(DADOS, "entrada");
try { mkdirSync(ENTRADA, { recursive: true }); chmodSync(ENTRADA, 0o1777); } catch { /* sem permissão: segue sem a caixa */ }
const PUBLICO = String(arg.publico ?? `http://127.0.0.1:${PORTA}`).replace(/\/$/, "");
const PYTHON = arg.python ?? "python3";
const FONTES = resolve(arg.fontes ?? join(AQUI, "fontes"));
const THREADS = String(arg.threads ?? 2);
const MODELO_FALA = String(arg["modelo-fala"] ?? "medium");  // na VPS pequena: small (~600 MB em vez de ~1,5 GB)
const GUARDAR_DIAS = Number(arg["guardar-dias"] ?? 14);      // vídeos de projeto parado há mais que isso são apagados
const DNOS = String(arg.dnos ?? process.env.DNOS_URL ?? "").replace(/\/$/, ""); // endereço do dn.os (link "Abrir no dn.estudio")
// O motor (processo filho) usa o endereço para as fotos dos minds e para saber se é o dn.os da dn.ia (24/10).
if (DNOS) process.env.DNOS_URL = DNOS;
const TOKEN = process.env.ESTUDIO_TOKEN;
if (!TOKEN || TOKEN.length < 24) { console.error("defina ESTUDIO_TOKEN (24+ caracteres)"); process.exit(2); }
mkdirSync(join(DADOS, "projetos"), { recursive: true });

// ---------- links assinados: /a/<expira>.<escopo>.<hmac>/<projeto>/<arquivo>
const DIAS_DO_LINK = 7;
function assinar(projeto, escopo = "l", dias = DIAS_DO_LINK) {
  const exp = Math.floor(Date.now() / 1000) + dias * 86400;
  const sig = createHmac("sha256", TOKEN).update(`${projeto}:${exp}:${escopo}`).digest("base64url").slice(0, 32);
  return `${exp}.${escopo}.${sig}`;
}
function conferirAssinatura(a, projeto, precisaEditar) {
  const [exp, escopo, sig] = String(a).split(".");
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  if (precisaEditar && escopo !== "e") return false;
  const certo = createHmac("sha256", TOKEN).update(`${projeto}:${exp}:${escopo}`).digest("base64url").slice(0, 32);
  return certo.length === sig.length && timingSafeEqual(Buffer.from(certo), Buffer.from(sig));
}
const base = (id, escopo = "l") => `${PUBLICO}/a/${assinar(id, escopo)}/${id}`;

// ---------- projeto em disco
const pasta = (id) => {
  if (!/^[a-z0-9-]{3,64}$/.test(id)) throw Error("id de projeto inválido");
  return join(DADOS, "projetos", id);
};
const lerP = (id) => lerProjeto(JSON.parse(readFileSync(join(pasta(id), "projeto.json"), "utf8")));
function gravarP(p) {
  const arq = join(pasta(p.id), "projeto.json");
  // 30/11: a Cora pôs um efeito sem `deslocamento` e o projeto gravado deixou de abrir (sumiu da lista). Nunca grava o
  // que não se lê de volta: o erro volta para quem pediu a mudança e o projeto fica como estava.
  lerProjeto(JSON.parse(JSON.stringify(p)));
  writeFileSync(arq + ".tmp", JSON.stringify(p)); renameSync(arq + ".tmp", arq);
}
const lerJson = (arq, padrao) => { try { return JSON.parse(readFileSync(arq, "utf8")); } catch { return padrao; } };

// ---------- catálogo de animações (28/11): as animações (Remocn, MIT) que o motor desenha, escolhidas pelo Rodrigo.
// A Cora busca aqui (acao catalogo, receita animacoes) e usa com cena-pronta: parametros {cena: <chave>, props: "{…}"}.
// As de cenas-fora.json não são oferecidas (o motivo está lá), mas continuam em ANIMACAO: projeto salvo com uma delas abre.
const CENAS_FORA = new Map(lerJson(join(AQUI, "cenas-fora.json"), []).map((x) => [x.chave, x.motivo]));
const TODAS_AS_ANIMACOES = lerJson(join(AQUI, "catalogo-animacoes.json"), []);
const ANIMACAO = new Map(TODAS_AS_ANIMACOES.map((a) => [a.chave, a]));
const ANIMACOES = TODAS_AS_ANIMACOES.filter((a) => !CENAS_FORA.has(a.chave));
const minusculoSemAcento = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function buscarAnimacoes(c) {
  if (c?.animacao) {
    const a = ANIMACAO.get(c.animacao);
    if (!a) throw Error(`animação ${c.animacao} não existe no catálogo (busque com acao catalogo, receita animacoes, busca)`);
    if (CENAS_FORA.has(a.chave)) throw Error(`a animação ${a.chave} saiu do catálogo: ${CENAS_FORA.get(a.chave)}. Busque outra com acao catalogo, receita animacoes, busca`);
    return { animacao: { ...a, como_usar: comoUsarAnimacao(a) } };
  }
  const termos = minusculoSemAcento(c?.busca).split(/\s+/).filter((t) => t.length > 1);
  const nota = (a) => { const txt = minusculoSemAcento(`${a.nome} ${a.uso} ${a.chave} ${a.categoria} ${(a.usarQuando ?? []).join(" ")}`); return termos.reduce((n, t) => n + (txt.includes(t) ? 1 : 0), 0) + (a.indico ? 0.5 : 0); };
  const lista = (termos.length ? ANIMACOES.filter((a) => nota(a) >= 1) : ANIMACOES.filter((a) => a.indico))
    .filter((a) => !c?.categoria || a.categoria === c.categoria)
    .sort((x, y) => nota(y) - nota(x)).slice(0, 8);
  return {
    animacoes: lista.map((a) => ({ chave: a.chave, nome: a.nome, uso: a.uso, categoria: a.categoria, segundos: a.segundos,
      campos_de_conteudo: a.campos.filter((k) => k.conteudo).map((k) => k.nome) })),
    total_no_catalogo: ANIMACOES.length,
    como_usar: "Escolha uma e peça os campos dela: acao catalogo, receita animacoes, animacao <chave>. Depois operar → efeito cena-pronta com parametros {cena: <chave>, props: '{\"campo\": valor}'} e duracao >= segundos + 0,5. A cor e a letra saem sozinhas com a marca (ou o kit do vídeo); não mande cor nem fonte, salvo pedido.",
  };
}
/** O catálogo de animações no catálogo geral (28/11): a Cora não sabia que ele existia (só aparecia com receita animacoes). */
function resumoDasAnimacoes() {
  const porCategoria = {};
  for (const a of ANIMACOES) if (a.indico) (porCategoria[a.categoria] ??= []).push(`${a.chave} (${a.nome})`);
  return { total: ANIMACOES.length, como_buscar: "acao catalogo, receita animacoes, busca <o que a fala precisa> → depois animacao <chave> para os campos; usa com o efeito cena-pronta (parametros cena + props)",
    indicadas: Object.fromEntries(Object.entries(porCategoria).map(([c, l]) => [c, l.slice(0, 8)])) };
}
function comoUsarAnimacao(a) {
  const conteudo = a.campos.filter((k) => k.conteudo).map((k) => k.nome + (k.opcional ? " (opcional)" : ""));
  return `operar → efeito receita cena-pronta, duracao >= ${a.segundos + 0.5} (em vídeo sem gravação, ${a.segundos}), parametros {cena: "${a.chave}", props: JSON com ${conteudo.length ? `os campos de conteúdo (${conteudo.join(", ")}) preenchidos com o texto do vídeo, em português` : "os campos que quiser mudar"}}. Animação horizontal (${a.largura}x${a.altura}): no vídeo em pé, ela fica dentro da moldura.`;
}
/** Pares {chave, valor} (o jeito das cenas Motion, que a Cora já conhece) → os campos da animação do catálogo (28/11:
    no 1º teste ela mandou a checklist assim e a cena saiu com o texto de exemplo). Lista: itens separados por | ou
    linha; item com partes (título e detalhe): "título — detalhe"; número; JSON quando o valor já vem em JSON. */
function propsDosCamposMotion(a, campos) {
  const props = {};
  for (const c of Array.isArray(campos) ? campos : []) {
    const nome = String(c?.chave ?? "").trim();
    const campo = a.campos.find((k) => k.nome === nome);
    if (!campo) { props[nome] = c?.valor; continue; }
    const v = String(c?.valor ?? "").trim();
    const tipo = String(campo.tipo ?? "");
    if (/^[[{]/.test(v)) { try { props[nome] = JSON.parse(v); continue; } catch { /* segue como texto */ } }
    if (/\[\]|Array</.test(tipo)) {
      const itens = v.split(/\s*\|\s*|\n/).map((x) => x.trim()).filter(Boolean);
      const chaves = [...String(campo.forma ?? "").matchAll(/(\w+)\??\s*:\s*string/g)].map((m) => m[1]);
      if (/number/.test(tipo)) props[nome] = itens.map((x) => Number(x.replace(",", ".")));
      else if (chaves.length && !/string \|/.test(tipo)) props[nome] = itens.map((x) => Object.fromEntries(x.split(/\s+[—–-]\s+/).map((parte, i) => [chaves[i], parte]).filter(([k]) => k)));
      else props[nome] = itens;
    } else if (tipo === "number") props[nome] = Number(v.replace(",", "."));
    else props[nome] = v;
  }
  return props;
}

/** Confere os campos de uma animação do catálogo antes de gravar: campo que não existe ou conteúdo que ficou em inglês. */
function conferirAnimacoes(ops) {
  const erros = [];
  const ver = (o) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach(ver); return; }
    const par = o.parametros;
    if (o.receita === "cena-pronta" && par && ANIMACAO.has(par.cena)) {
      const a = ANIMACAO.get(par.cena);
      // veio no jeito das cenas Motion: vira props (e o campos_motion sai, para o editor mostrar os campos certos)
      if (Array.isArray(par.campos_motion) && par.campos_motion.length && !(typeof par.props === "string" && par.props.trim())) {
        par.props = JSON.stringify(propsDosCamposMotion(a, par.campos_motion));
        delete par.campos_motion;
      }
      let props = {};
      if (typeof par.props === "string" && par.props.trim()) { try { props = JSON.parse(par.props); } catch { erros.push(`${a.chave}: props não é um JSON válido`); } }
      else if (par.props && typeof par.props === "object") props = par.props;
      const nomes = new Set(a.campos.map((k) => k.nome));
      const estranhos = Object.keys(props).filter((k) => !nomes.has(k));
      if (estranhos.length) erros.push(`${a.chave}: campos que não existem (${estranhos.join(", ")}); os campos são: ${[...nomes].join(", ")}`);
      const faltam = a.campos.filter((k) => k.conteudo && !k.opcional && !(k.nome in props)).map((k) => k.nome);
      if (faltam.length) erros.push(`${a.chave}: preencha os campos de conteúdo (${faltam.join(", ")}) com o texto do vídeo; sem eles a animação sai com o texto de exemplo`);
    }
    for (const v of Object.values(o)) if (v && typeof v === "object") ver(v);
  };
  ver(ops);
  if (erros.length) throw Error(`animação do catálogo: ${erros.join(" · ")}. Detalhes em acao catalogo, receita animacoes, animacao <chave>.`);
}
const analises = (id) => lerJson(join(pasta(id), "analises.json"), []);

// ---------- fila: um trabalho pesado por vez
const trabalhos = new Map();
const fila = [];
let ocupado = false;
// 24/11 (Parar na gaveta do chat): o trabalho que está rodando agora, para o rodar() saber de quem são os processos
// que abre (e quem parar mata). Vale dentro de qualquer await do executar, sem passar o trabalho de mão em mão.
const trabalhoAtual = new AsyncLocalStorage();
function enfileirar(projeto, tipo, executar) {
  const t = { id: randomUUID().slice(0, 8), projeto, tipo, estado: "na_fila", criado: Date.now(), erro: null, saida: null, avisos: [] };
  trabalhos.set(t.id, t);
  // a cópia leve (proxy) só serve para o editor tocar liso e leva minutos num vídeo longo: o que a pessoa
  // está esperando no chat (prévia, amostra, final, versões) passa na frente dela na fila (05/10)
  // 14/10: o que é curto e alguém espera na conversa (prévia, revisão, amostra, imagens) passa também na frente dos
  // pesados (final, versões): um final de 8 min segurava a prévia da Cora e o cartão das etapas não aparecia.
  const PESADOS = tipo === "previa" || tipo === "revisao" || tipo === "amostra" || tipo === "imagem" || tipo === "miniaturas" || tipo === "mistura" || tipo === "ganchos"
    ? ["proxy", "final", "versoes"] : ["proxy"];
  const naFrente = tipo !== "proxy" && tipo !== "analise" ? fila.findIndex((x) => PESADOS.includes(x.t.tipo)) : -1;
  if (naFrente >= 0) fila.splice(naFrente, 0, { t, executar }); else fila.push({ t, executar });
  void girar();
  return t;
}
async function girar() {
  if (ocupado) return;
  const proximo = fila.shift();
  if (!proximo) return;
  ocupado = true;
  const { t, executar } = proximo;
  t.estado = "rodando"; t.inicio = Date.now();
  // parado no meio de um passo que engole erro (ex.: baixar a mídia) termina "bem", mas não ficou pronto
  try { t.saida = await trabalhoAtual.run(t, () => executar(t)); t.estado = t.parado_por ? "parado" : "pronto"; }
  catch (e) {
    // parado pela pessoa (ou pelo mind, a pedido dela): não é erro, e a gaveta diz quem parou
    if (t.parado_por) { t.estado = "parado"; t.erro = null; }
    else { t.estado = "erro"; t.erro = String(e?.message ?? e).slice(0, 800); }
  }
  t.fim = Date.now();
  writeFileSync(join(pasta(t.projeto), `trabalho-${t.id}.json`), JSON.stringify({ ...t, processos: undefined }));
  guardarAviso(t);
  if (t.tipo === "final" && t.estado === "pronto") copiarFinal(t.projeto);
  ocupado = false;
  void girar();
}
// trabalho pesado com prioridade baixa no processador (nice) e, no Linux, também no disco (ionice):
// quando os agentes do dn.os precisam da máquina, eles passam na frente (04/10, VPS compartilhada)
const BAIXA = process.platform === "linux" ? ["-n", "10", "ionice", "-c2", "-n7"] : ["-n", "10"];
/** Derruba um processo e tudo o que ele abriu (18/11). O motor abre navegadores invisíveis, e cada um vive no seu
 *  próprio grupo de processos: matar só o motor (tempo máximo estourado) deixava o navegador aberto para sempre,
 *  ocupando memória. Aqui vai dos filhos para o pai, e cada filho leva o grupo dele junto. */
function matarComFilhos(pid) {
  let filhos = [];
  try { filhos = execFileSync("pgrep", ["-P", String(pid)], { timeout: 3000 }).toString().split("\n").map(Number).filter((x) => x > 1); } catch { /* sem filhos */ }
  for (const f of filhos) {
    matarComFilhos(f);
    try { process.kill(-f, "SIGKILL"); } catch { /* não é dono de um grupo */ }
    try { process.kill(f, "SIGKILL"); } catch { /* já saiu */ }
  }
}
function rodar(cmd, args, { tempoMax = 30 * 60_000, aoLer, env } = {}) {
  return new Promise((ok, falha) => {
    // 24/11: o trabalho foi parado — nada mais começa dele (a análise, com várias mídias, não passa para a próxima)
    const dono = trabalhoAtual.getStore();
    if (dono?.parado_por) return falha(Error(`${basename(cmd)} foi interrompido (parado por ${dono.parado_por})`));
    const p = spawn("nice", [...BAIXA, cmd, ...args], { stdio: ["ignore", "pipe", "pipe"], ...(env ? { env: { ...process.env, ...env } } : {}) });
    if (dono) (dono.processos ??= new Set()).add(p.pid);
    let out = "", err = "", resto = "";
    // aoLer (08/10): cada linha da saída, enquanto roda (o andamento com % do cartão no chat)
    p.stdout.on("data", (d) => {
      if (aoLer) { const ls = (resto + d).split("\n"); resto = ls.pop() ?? ""; for (const l of ls) { try { aoLer(l); } catch { /* andamento não derruba o trabalho */ } } }
      out += d; if (aoLer && out.length > 200_000) out = out.slice(-50_000);
    }); p.stderr.on("data", (d) => { err += d; if (err.length > 50_000) err = err.slice(-20_000); });
    const timer = setTimeout(() => { matarComFilhos(p.pid); p.kill("SIGKILL"); }, tempoMax);
    p.on("close", (c, sinal) => {
      clearTimeout(timer);
      dono?.processos?.delete(p.pid);
      if (dono?.parado_por) return falha(Error(`${basename(cmd)} foi interrompido (parado por ${dono.parado_por})`));
      if (c === 0) return ok(out);
      // morto pelo sistema (falta de memória) ou pelo tempo máximo: diz isso, em vez de um código sem sentido
      if (sinal === "SIGKILL" || c === 137) return falha(Error(`${basename(cmd)} foi interrompido (faltou memória na VPS ou passou do tempo máximo)`));
      falha(Error(`${basename(cmd)} saiu com ${c}: ${err.split("\n").filter(Boolean).slice(-6).join(" | ")}`));
    });
  });
}

/** Linhas "PROGRESSO <0-100> <etapa>" (analisar.py, motor.mjs) viram o % do trabalho, dentro da faixa [de, de+peso]. */
const lerProgresso = (trab, { de = 0, peso = 100, prefixo = "" } = {}) => (linha) => {
  const m = /^PROGRESSO (\d+(?:\.\d+)?)(?: (.*))?$/.exec(linha.trim());
  if (!m) return;
  trab.pct = Math.min(99, Math.round(de + (peso * Number(m[1])) / 100));
  if (m[2]) trab.etapa = `${prefixo}${m[2]}`;
};

// ---------- cópia leve de prévia (03/10): o editor toca uma versão 540p H.264 com ponto de pulo a cada
// meio segundo; o original (às vezes HEVC 4K do iPhone) engasgava no app do Mac. O vídeo final sai do original.
const proxyDe = (id, arquivo) => join(pasta(id), "proxies", `${arquivo}.mp4`);
// 07/10: a prévia chega ao editor por um túnel lento (servidor na Malásia, ~60–100 KB/s por conexão) e travava.
// Cópia ~40% do peso de antes (≈ 0,5 Mbps): preset slow + teto de taxa, ponto de pulo a cada 1 s, áudio 64k.
// Medido num minuto do SALTO: 1209 → 460 kbps, SSIM 0,966 → 0,95 (diferença que não se vê na prévia).
// 08/10: preset medium (era slow): num vídeo 4K de 5 min a cópia levava mais de 6 min e segurava a fila (a Cora
// esperava atrás dela). O teto de taxa segura o peso igual; a diferença de qualidade não aparece na prévia.
const H264_PREVIA = (teto) => ["-c:v", "libx264", "-preset", "medium", "-crf", "29", "-maxrate", teto, "-bufsize", `${parseInt(teto) * 2}k`,
  "-g", "30", "-keyint_min", "30"];
const proxiesPedidos = new Set();
async function fazerProxy(id, arquivo, trab) {
  const origem = join(pasta(id), "midias", arquivo), destino = proxyDe(id, arquivo);
  if (existsSync(destino) || !existsSync(origem)) return;
  mkdirSync(dirname(destino), { recursive: true });
  const tmp = `${destino}.tmp.mp4`;
  const dur = trab ? (await sondar(origem).catch(() => null))?.duracao : 0;
  // -progress: o ffmpeg conta o tempo já feito (out_time_us) e vira o % do trabalho
  const aoLer = trab && dur ? (l) => { const m = /^out_time_us=(\d+)/.exec(l); if (m) trab.pct = Math.min(99, Math.round(Number(m[1]) / 1e4 / dur)); } : undefined;
  await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...(aoLer ? ["-progress", "pipe:1", "-nostats"] : []), "-i", origem,
    "-vf", "scale='if(gt(iw,ih),-2,540)':'if(gt(iw,ih),540,-2)'", ...H264_PREVIA("450k"),
    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k", "-ac", "2", "-movflags", "+faststart",
    "-threads", THREADS, tmp], { tempoMax: 30 * 60_000, aoLer });
  renameSync(tmp, destino);
}
// ---------- voz limpa (09/10): o "Tirar ruído" usa o DeepFilterNet (IA de limpeza de voz, código aberto, bin/deep-filter)
// em vez do afftdn do ffmpeg. Medido no IMG_3074: o fundo cai de 27 para 65 dB abaixo da voz; o Rodrigo ouviu as 5
// opções e escolheu a forte. Guardada em limpas/<arquivo>.flac, com o mesmo tempo do original; o motor lê dali os
// trechos de fala quando "Tirar ruído" está ligado.
// Só os trechos usados (09/10, ideia do Rodrigo): o bruto costuma ter 3 a 7× mais do que entra no corte (IMG_3074:
// 494 s, 68 s usados), e limpar tudo logo depois da análise segurava a primeira prévia na fila (~1 min). Agora a
// limpeza roda no render e no editor, só no que a montagem usa (1 s de folga de cada lado, e mais 1 s de contexto
// para a IA não estalar nas pontas); o resto do arquivo fica em silêncio, e limpas/<arquivo>.flac.trechos.json diz
// o que já foi limpo. Corte esticado depois = limpa só o que falta. "-D" compensa o atraso do modelo: sem ele a
// voz saía 30 ms atrás do vídeo (medido 09/10).
const DEEP_FILTER = join(AQUI, "bin", "deep-filter");
const limpaDe = (id, arquivo) => join(pasta(id), "limpas", `${arquivo}.flac`);
const coberturaDaLimpa = (id, arquivo) => `${limpaDe(id, arquivo)}.trechos.json`;
const limpezasPedidas = new Set();
/** Trechos do arquivo (tempo do original) que a fala da montagem usa, com 1 s de folga de cada lado. */
function trechosDaFala(id, arquivo) {
  const p = lerP(id), m = p.midias.find((x) => x.arquivo === arquivo);
  if (!m) return [];
  const linha = linhaDoTempo(p), FOLGA = 1, brutos = [];
  for (const x of [...linha.pedacos, ...(linha.sons ?? [])]) if (x.midia === m.id) brutos.push([midiaEm(x, x.inicio) - FOLGA, midiaEm(x, x.fim) + FOLGA]);
  return juntarTrechos(brutos.map(([a, b]) => [Math.max(0, a), m.duracao ? Math.min(m.duracao, b) : b]));
}
/** O que já foi limpo (sem o .trechos.json = feita antes de 09/10, do vídeo inteiro e sem -D: refaz). */
const limpoAte = (id, arquivo) => (existsSync(limpaDe(id, arquivo)) ? lerJson(coberturaDaLimpa(id, arquivo), []) : []);
function tirarTrechos(lista, feitos) {
  let resto = lista.map(([a, b]) => [a, b]);
  for (const [x, y] of feitos) resto = resto.flatMap(([a, b]) => (y <= a || x >= b ? [[a, b]] : [...(x > a ? [[a, x]] : []), ...(y < b ? [[y, b]] : [])]));
  return resto.filter(([a, b]) => b - a > 0.05);
}
const limpaCobre = (id, arquivo) => tirarTrechos(trechosDaFala(id, arquivo), limpoAte(id, arquivo)).length === 0;
async function limparVoz(id, arquivo, trab) {
  const destino = limpaDe(id, arquivo), origem = join(pasta(id), "midias", arquivo);
  if (!existsSync(DEEP_FILTER) || !existsSync(origem)) return;
  const feitos = limpoAte(id, arquivo), faltam = tirarTrechos(trechosDaFala(id, arquivo), feitos);
  if (!faltam.length) return;
  const info = await sondar(origem).catch(() => null);
  if (!info?.temAudio || !(info.duracao > 0)) return;
  const tmp = join(pasta(id), `.limpa-${randomUUID().slice(0, 6)}`), TAXA = 48000, CONTEXTO = 1;
  mkdirSync(join(tmp, "saida"), { recursive: true }); mkdirSync(dirname(destino), { recursive: true });
  try {
    if (trab) trab.etapa = "limpando o som (tirar ruído)";
    // cada trecho que falta sai com 1 s a mais de cada lado (contexto da IA), limpo de uma vez só
    const partes = faltam.map(([a, b], k) => ({ a, b, de: Math.max(0, a - CONTEXTO), ate: Math.min(info.duracao, b + CONTEXTO), wav: join(tmp, `t${k}.wav`) }));
    for (const x of partes) await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(x.de), "-t", String(x.ate - x.de), "-i", origem, "-vn", "-ac", "1", "-ar", String(TAXA), "-c:a", "pcm_s16le", x.wav], { tempoMax: 10 * 60_000 });
    await rodar(DEEP_FILTER, ["-D", "-o", join(tmp, "saida"), ...partes.map((x) => x.wav)], { tempoMax: 30 * 60_000 });
    // monta o arquivo inteiro: o que já estava limpo + os trechos novos no lugar certo, silêncio no resto
    const amostras = Math.round(info.duracao * TAXA);
    let base = Buffer.alloc(amostras * 2);
    if (feitos.length) {
      await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", destino, "-ac", "1", "-ar", String(TAXA), "-f", "s16le", join(tmp, "base.raw")], { tempoMax: 10 * 60_000 });
      const antes = readFileSync(join(tmp, "base.raw")); antes.copy(base, 0, 0, Math.min(antes.length, base.length));
    }
    for (const [k, x] of partes.entries()) {
      await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", join(tmp, "saida", `t${k}.wav`), "-ac", "1", "-ar", String(TAXA), "-f", "s16le", join(tmp, `t${k}.raw`)], { tempoMax: 5 * 60_000 });
      const limpo = readFileSync(join(tmp, `t${k}.raw`));
      const ini = Math.round((x.a - x.de) * TAXA) * 2, fimDaParte = Math.min(limpo.length, Math.round((x.b - x.de) * TAXA) * 2);
      if (fimDaParte > ini) limpo.copy(base, Math.round(x.a * TAXA) * 2, ini, Math.min(fimDaParte, ini + base.length - Math.round(x.a * TAXA) * 2));
    }
    writeFileSync(join(tmp, "nova.raw"), base); base = null;
    await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "s16le", "-ar", String(TAXA), "-ac", "1", "-i", join(tmp, "nova.raw"), "-c:a", "flac", `${destino}.tmp.flac`], { tempoMax: 10 * 60_000 });
    renameSync(`${destino}.tmp.flac`, destino);
    writeFileSync(coberturaDaLimpa(id, arquivo), JSON.stringify(juntarTrechos([...feitos, ...faltam])));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
// voz da prévia (09/10): a voz limpa já com o mesmo tratamento do motor (voz clara, volume igual e o volume final),
// para a prévia do editor soar como o vídeo pronto. Uma por combinação, feita no primeiro play.
// Em AAC: 1/5 do tamanho do flac tratado (12 vs 62 MB em 12 min) e sem deslocar a voz no Chrome nem no WebKit (medido 09/10).
// Só os trechos limpos: emendados (como o motor trata a fala do corte), tratados de uma vez e devolvidos cada um ao
// seu lugar, com silêncio no resto (antes passava pelo arquivo inteiro: 17 s num vídeo de 12 min).
const FILTROS_DA_VOZ = { voz_clara: ["highpass=f=90", "equalizer=f=3200:t=q:w=1.1:g=3"], nivelar: ["dynaudnorm=f=250:g=15:p=0.9"] }; // iguais ao motor.mjs
// fala acelerada (10/10): uma versão por velocidade, já acelerada sem afinar a voz (atempo); o tempo t do original
// cai em t/vel nela. Antes, com a fala acelerada, a prévia voltava ao som original do vídeo (com ruído).
const vozTratadaDe = (id, arquivo, vc, nv, vel = 1) => join(pasta(id), "limpas", `${arquivo}.previa-vc${vc ? 1 : 0}-nv${nv ? 1 : 0}${vel !== 1 ? `-v${vel.toFixed(2)}` : ""}.m4a`);
const vozesPedidas = new Map();
async function fazerVozTratada(id, arquivo, vc, nv, vel, destino) {
  const limpa = limpaDe(id, arquivo), trechos = limpoAte(id, arquivo), TAXA = 48000;
  const info = await sondar(limpa);
  const tmp = join(pasta(id), `.voz-${randomUUID().slice(0, 6)}`);
  mkdirSync(tmp, { recursive: true });
  try {
    const filtros = [...(vc ? FILTROS_DA_VOZ.voz_clara : []), ...(nv ? FILTROS_DA_VOZ.nivelar : []), "loudnorm=I=-14:TP=-1.5:LRA=11", "aresample=48000"];
    const cortes = trechos.map(([a, b], k) => `[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS[t${k}]`).join(";");
    await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", limpa, "-filter_complex",
      `${cortes};${trechos.map((_, k) => `[t${k}]`).join("")}concat=n=${trechos.length}:v=0:a=1,${filtros.join(",")}[s]`, "-map", "[s]", "-ac", "1", "-ar", String(TAXA), "-f", "s16le", join(tmp, "tratada.raw")], { tempoMax: 5 * 60_000 });
    const tratada = readFileSync(join(tmp, "tratada.raw")), inteira = Buffer.alloc(Math.round(info.duracao * TAXA) * 2);
    let pos = 0;
    for (const [a, b] of trechos) {
      const n = Math.round((b - a) * TAXA) * 2, onde = Math.round(a * TAXA) * 2;
      tratada.copy(inteira, onde, pos, Math.min(pos + n, tratada.length, pos + inteira.length - onde)); pos += n;
    }
    writeFileSync(join(tmp, "inteira.raw"), inteira);
    await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "s16le", "-ar", String(TAXA), "-ac", "1", "-i", join(tmp, "inteira.raw"), ...(vel !== 1 ? ["-af", `atempo=${vel}`] : []), "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", `${destino}.tmp.m4a`], { tempoMax: 5 * 60_000 });
    renameSync(`${destino}.tmp.m4a`, destino);
    return destino;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
function vozTratada(id, arquivo, vc, nv, vel = 1) {
  const destino = vozTratadaDe(id, arquivo, vc, nv, vel);
  // a voz limpa ganhou trechos novos depois desta (corte esticado): refaz
  if (existsSync(destino) && statSync(destino).mtimeMs >= statSync(limpaDe(id, arquivo)).mtimeMs) return Promise.resolve(destino);
  if (!vozesPedidas.has(destino)) vozesPedidas.set(destino, fazerVozTratada(id, arquivo, vc, nv, vel, destino).finally(() => vozesPedidas.delete(destino)));
  return vozesPedidas.get(destino);
}
// fala acelerada (16/10): deixa prontas as velocidades mais usadas (1,1 a 1,3×) da mesma voz, uma de cada vez, para a
// prévia não cair no som original enquanto a versão acelerada é feita
const VELOCIDADES_PRONTAS = [1.1, 1.2, 1.3];
const velocidadesPedidas = new Set();
function prepararVelocidades(id, arquivo, vc, nv) {
  const k = `${id}/${arquivo}/${vc ? 1 : 0}${nv ? 1 : 0}`;
  if (velocidadesPedidas.has(k)) return;
  velocidadesPedidas.add(k);
  (async () => { for (const v of VELOCIDADES_PRONTAS) await vozTratada(id, arquivo, vc, nv, v).catch(() => {}); })()
    .finally(() => velocidadesPedidas.delete(k));
}
function pedirLimpeza(id, arquivo) {
  const k = `${id}/${arquivo}`;
  if (limpezasPedidas.has(k) || !existsSync(DEEP_FILTER) || limpaCobre(id, arquivo)) return;
  limpezasPedidas.add(k);
  enfileirar(id, "limpeza", async (t) => { t.etapa = "limpando o som (tirar ruído)"; try { await limparVoz(id, arquivo, t); } finally { limpezasPedidas.delete(k); } return { arquivo }; });
}

function pedirProxy(id, arquivo) {
  const k = `${id}/${arquivo}`;
  if (proxiesPedidos.has(k) || existsSync(proxyDe(id, arquivo))) return;
  proxiesPedidos.add(k);
  enfileirar(id, "proxy", async (t) => { t.etapa = "cópia leve de prévia"; t.pct = 0; try { await fazerProxy(id, arquivo, t); } finally { proxiesPedidos.delete(k); } return { arquivo }; });
}

// ---------- tirar o fundo (04/10): o "molde" da pessoa em cada vídeo (MODNet, analise/recorte.py).
// Feito uma vez por arquivo, na fila. Saem dois arquivos: recortes/<arquivo>.mp4 (o molde, branco = pessoa)
// para o motor, e proxies/<arquivo>.recorte.mp4 (a cópia leve com o molde embaixo, num vídeo só) para a
// prévia: imagem e molde chegam juntos, sem dois vídeos para sincronizar.
const MODELO_RECORTE = resolve(arg["modelo-recorte"] ?? join(AQUI, "modelos", "modnet.onnx"));
const URL_DO_MODELO = "https://huggingface.co/Xenova/modnet/resolve/main/onnx/model.onnx"; // MODNet, licença Apache 2.0
const recorteDe = (id, arquivo) => join(pasta(id), "recortes", `${arquivo}.mp4`);
const proxyRecorteDe = (id, arquivo) => join(pasta(id), "proxies", `${arquivo}.recorte.mp4`);
const recortesPedidos = new Map(); // "<projeto>/<arquivo>" → trabalho
async function garantirModelo() {
  if (existsSync(MODELO_RECORTE)) return;
  mkdirSync(dirname(MODELO_RECORTE), { recursive: true });
  const r = await fetch(URL_DO_MODELO);
  if (!r.ok) throw Error(`não consegui baixar o modelo de recorte (${r.status})`);
  const tmp = `${MODELO_RECORTE}.parcial`;
  await pipeline(Readable.fromWeb(r.body), createWriteStream(tmp));
  renameSync(tmp, MODELO_RECORTE);
}
// só o que o vídeo usa (06/10): o recorte do arquivo inteiro levava horas (12 min de bruto ≈ 4 h) para usar ~1 min.
// Trechos de fala e telas de apoio desse arquivo + o vídeo por cima que o usa, com 1 s de folga; vazio = o arquivo todo.
const coberturaDe = (id, arquivo) => `${recorteDe(id, arquivo)}.trechos.json`;
// 06/10: a pessoa recortada só entra onde há efeito atrás dela (ou vídeo sem fundo); o resto do molde fica
// preto e nunca é usado. Então recorta só a mídia que está por baixo desses efeitos, com 1 s de folga.
const simNao = (v) => v === true || v === "sim" || v === "true" || v === 1;
function trechosUsados(id, arquivo) {
  const p = lerP(id), m = p.midias.find((x) => x.arquivo === arquivo);
  if (!m) return [];
  const linha = linhaDoTempo(p), FOLGA = 1, brutos = [];
  // 15/10: o adesivo congelado também usa a pessoa recortada (usaPessoaRecortada), sem ir atrás dela
  const janelas = linha.efeitos.filter((e) => usaPessoaRecortada(e) || (e.receita === "video" && simNao(e.parametros?.atras_da_pessoa))).map((e) => [e.inicio, e.fim]);
  for (const x of [...linha.pedacos, ...linha.apoios]) {
    if (x.midia !== m.id) continue;
    for (const [a, b] of janelas) {
      const i = Math.max(a, x.inicio), f = Math.min(b, x.fim);
      if (f > i) brutos.push([midiaEm(x, i) - FOLGA, midiaEm(x, f) + FOLGA]);
    }
  }
  for (const e of linha.efeitos) if (e.receita === "video" && e.parametros?.midia === m.id && simNao(e.parametros?.sem_fundo)) {
    const de = Number(e.parametros.inicio_midia) || 0; brutos.push([de - FOLGA, de + (e.fim - e.inicio) + FOLGA]);
  }
  return juntarTrechos(brutos.map(([a, b]) => [Math.max(0, a), Math.min(m.duracao || b, b)]));
}
function juntarTrechos(lista) {
  const out = [];
  for (const [a, b] of [...lista].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])) {
    const u = out[out.length - 1];
    if (u && a <= u[1] + 0.5) u[1] = Math.max(u[1], b); else out.push([a, b]);
  }
  return out.map(([a, b]) => [Math.round(a * 100) / 100, Math.round(b * 100) / 100]);
}
/** O que de `trechos` ainda não está em `feitos` (com folga de 0,05 s nas pontas; pedaço menor que 0,1 s não conta). */
function faltando(trechos, feitos) {
  const out = [];
  for (const [a, b] of trechos) {
    let partes = [[a, b]];
    for (const [x, y] of feitos) partes = partes.flatMap(([i, f]) => (y + 0.05 <= i || x - 0.05 >= f ? [[i, f]] : [[i, x], [y, f]].filter(([u, v]) => v - u > 0)));
    out.push(...partes.filter(([i, f]) => f - i >= 0.1));
  }
  return juntarTrechos(out);
}
/** O molde que existe cobre esses trechos? (sem arquivo de cobertura = foi feito do vídeo inteiro) */
function recorteCobre(id, arquivo, trechos) {
  if (!existsSync(recorteDe(id, arquivo)) || !existsSync(proxyRecorteDe(id, arquivo))) return false;
  const feito = lerJson(coberturaDe(id, arquivo), null);
  if (!feito) return true;
  return trechos.every(([a, b]) => feito.some(([x, y]) => a >= x - 0.05 && b <= y + 0.05));
}
async function fazerRecorte(id, arquivo, t) {
  await garantirModelo();
  if (!existsSync(proxyDe(id, arquivo))) { t.etapa = "cópia leve"; await fazerProxy(id, arquivo, t); }
  const fonte = existsSync(proxyDe(id, arquivo)) ? proxyDe(id, arquivo) : join(pasta(id), "midias", arquivo);
  const molde = recorteDe(id, arquivo), tmp = `${molde}.tmp.mp4`;
  mkdirSync(dirname(molde), { recursive: true });
  t.etapa = "tirando o fundo"; t.pct = 0;
  // o que já foi recortado continua, mais o que o vídeo usa agora. 16/10: só o que FALTA passa pelo modelo; o resto vem
  // do molde antigo (--base). Antes o molde inteiro era refeito a cada efeito movido (IA fragmentada: ~24 s, ~10 min toda vez)
  const antes = lerJson(coberturaDe(id, arquivo), null) ?? [];
  const trechos = juntarTrechos([...antes, ...trechosUsados(id, arquivo)]);
  if (!trechos.length) throw Error("nada para recortar: nenhum efeito atrás da pessoa neste vídeo");
  const temBase = antes.length > 0 && existsSync(molde);
  const novos = temBase ? faltando(trechos, antes) : trechos;
  if (!novos.length) return { arquivo };
  await new Promise((ok, falha) => {
    const p = spawn("nice", [...BAIXA, PYTHON, join(AQUI, "analise/recorte.py"), "--entrada", fonte, "--saida", tmp, "--modelo", MODELO_RECORTE,
      "--threads", THREADS, "--lado", String(arg["lado-recorte"] ?? 384), ...(temBase ? ["--base", molde] : []), "--trechos", novos.map(([a, b]) => `${a}-${b}`).join(",")],
      { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    p.stdout.on("data", (d) => { const m = /quadro (\d+)\/(\d+)/.exec(String(d).trim().split("\n").pop() ?? ""); if (m) { t.pct = Math.min(99, Math.round((100 * Number(m[1])) / Number(m[2]))); t.etapa = `tirando o fundo (${t.pct}%)`; } });
    p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    p.on("close", (c) => (c === 0 ? ok() : falha(Error(`recorte saiu com ${c}: ${err.split("\n").filter(Boolean).slice(-3).join(" | ")}`))));
  });
  renameSync(tmp, molde);
  if (trechos.length) writeFileSync(coberturaDe(id, arquivo), JSON.stringify(trechos)); else rmSync(coberturaDe(id, arquivo), { force: true });
  // prévia: a cópia leve com o molde embaixo (mesma largura), um vídeo só
  t.etapa = "preparando a prévia";
  const empilhado = proxyRecorteDe(id, arquivo), tmp2 = `${empilhado}.tmp.mp4`;
  await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", fonte, "-i", molde,
    "-filter_complex", "[1:v][0:v]scale2ref[m][v];[m]format=yuv420p[m2];[v]format=yuv420p[v2];[v2][m2]vstack[s]", "-map", "[s]", "-map", "0:a?",
    ...H264_PREVIA("550k"), "-c:a", "copy", "-movflags", "+faststart", "-threads", THREADS, tmp2], { tempoMax: 60 * 60_000 });
  renameSync(tmp2, empilhado);
  return { arquivo };
}
function pedirRecorte(id, arquivo) {
  const k = `${id}/${arquivo}`;
  const usados = trechosUsados(id, arquivo);
  // sem efeito atrás da pessoa não há o que recortar (e recortar o vídeo inteiro leva horas)
  if (!usados.length) throw Error("nenhum efeito usa a pessoa recortada neste vídeo: marque primeiro atras_da_pessoa: \"sim\" no efeito (ou sem_fundo no efeito video) e depois chame tirar_fundo — ele recorta só o trecho desses efeitos");
  if (recorteCobre(id, arquivo, usados)) return { estado: "pronto" };
  const ja = recortesPedidos.get(k);
  if (ja && (ja.estado === "na_fila" || ja.estado === "rodando")) return { estado: ja.estado, trabalho: ja.id };
  const t = enfileirar(id, "recorte", async (tt) => { try { return await fazerRecorte(id, arquivo, tt); } finally { setTimeout(() => recortesPedidos.delete(k), 60_000); } });
  recortesPedidos.set(k, t);
  return { estado: t.estado, trabalho: t.id };
}
/** Em que pé está o fundo de cada vídeo do projeto (pronto, na fila, tirando com %, erro). */
function estadoDosRecortes(id) {
  const p = lerP(id), r = {};
  for (const m of p.midias.filter((x) => x.tipo === "video")) {
    const t = recortesPedidos.get(`${id}/${m.arquivo}`);
    // 16/10: recortando o trecho novo de um vídeo que já tinha recorte: mostra o andamento (antes dizia "pronto, faltam
    // trechos" e a tela pedia "Tirar o fundo" com o recorte já rodando)
    if (t && (t.estado === "na_fila" || t.estado === "rodando")) r[m.arquivo] = { estado: t.estado, pct: t.pct ?? 0 };
    else if (existsSync(proxyRecorteDe(id, m.arquivo)) && existsSync(recorteDe(id, m.arquivo))) r[m.arquivo] = { estado: "pronto", ...(recorteCobre(id, m.arquivo, trechosUsados(id, m.arquivo)) ? {} : { faltam_trechos: true }) };
    else if (t) r[m.arquivo] = { estado: t.estado, pct: t.pct ?? 0, ...(t.erro ? { erro: t.erro } : {}) };
  }
  return r;
}
async function acaoTirarFundo(c) {
  const p = lerP(c.projeto);
  const m = p.midias.find((x) => x.id === c.midia);
  if (!m) throw Error(`mídia ${c.midia} não existe neste projeto (veja a lista em ler)`);
  if (m.tipo !== "video") throw Error("tirar o fundo vale para vídeo (imagem com fundo transparente já entra recortada)");
  const r = pedirRecorte(p.id, m.arquivo);
  return { midia: m.id, ...r, proximo: r.estado === "pronto"
    ? "fundo pronto nos trechos dos efeitos atrás da pessoa: gere a amostra"
    : "recorta só o trecho dos efeitos atrás da pessoa (com 1 s de folga): uns 25 s por segundo de efeito; acompanhe com acao estado + trabalho. Se depois mover o efeito, criar outro atrás da pessoa ou trocar o corte embaixo dele, chame tirar_fundo de novo (recorta só o que faltar)" };
}

// ---------- tira de quadros (04/10): a faixa Vídeo da linha do tempo mostra a imagem de cada trecho.
// Uma imagem só por arquivo (quadros lado a lado, 64 px de altura), feita na primeira vez e guardada.
const tiraDe = (id, arquivo) => join(pasta(id), "quadros", `${arquivo}.jpg`);
const tirasPedidas = new Map();
async function fazerTira(id, arquivo) {
  const destino = tiraDe(id, arquivo), info = `${destino}.json`;
  if (existsSync(destino) && existsSync(info)) return JSON.parse(readFileSync(info, "utf8"));
  const original = join(pasta(id), "midias", arquivo);
  const fonte = existsSync(proxyDe(id, arquivo)) ? proxyDe(id, arquivo) : original;
  const sonda = JSON.parse(await rodar("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", fonte], { tempoMax: 60_000 }));
  const dur = Number(sonda.format?.duration) || 1;
  const passo = Math.max(1, Math.ceil(dur / 300)); // até 300 quadros por arquivo
  const n = Math.max(1, Math.ceil(dur / passo));
  mkdirSync(dirname(destino), { recursive: true });
  const tmp = `${destino}.tmp.jpg`;
  await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-skip_frame", "nokey", "-i", fonte,
    "-vf", `fps=1/${passo}:round=down,scale=-2:64,tile=${n}x1`, "-frames:v", "1", "-q:v", "6", "-threads", THREADS, tmp], { tempoMax: 5 * 60_000 })
    .catch(() => rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", fonte,
      "-vf", `fps=1/${passo}:round=down,scale=-2:64,tile=${n}x1`, "-frames:v", "1", "-q:v", "6", "-threads", THREADS, tmp], { tempoMax: 5 * 60_000 }));
  renameSync(tmp, destino);
  const dados = { passo, quadros: n };
  writeFileSync(info, JSON.stringify(dados));
  return dados;
}

// ---------- baixar vídeo (link direto, Google Drive compartilhado, ou arquivo já na máquina)
function linkDoDrive(url) {
  const m = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{20,})/.exec(url);
  return m ? `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t` : url;
}
/** Celular dá o mesmo nome a vídeos diferentes (IMG_0001.mp4): o segundo ganha um número em vez de apagar o primeiro. */
function destinoLivre(destinoPasta, nome) {
  const ext = extname(nome), raiz = nome.slice(0, nome.length - ext.length);
  let n = 0, arq = join(destinoPasta, nome);
  while (existsSync(arq)) arq = join(destinoPasta, `${raiz}-${++n}${ext}`);
  return arq;
}
async function trazerMidia(item, destinoPasta) {
  const nome = (item.nome || basename((item.url || item.caminho || "video").split("?")[0]) || "video").replace(/[^\w.-]+/g, "-").slice(0, 80);
  if (item.caminho) {
    if (!existsSync(item.caminho)) {
      throw Error(`não consigo ler ${item.caminho} (a pasta do agente só abre para ele). Copie o arquivo para a caixa de entrada do dn.estudio — ${ENTRADA}/ — e mande esse caminho; não gere de novo só para anexar`);
    }
    if (dirname(resolve(item.caminho)) === resolve(destinoPasta)) return resolve(item.caminho); // enviado pela tela: já está na pasta
    const destino = destinoLivre(destinoPasta, nome);
    await pipeline(createReadStream(item.caminho), createWriteStream(destino));
    // da caixa de entrada: já está no projeto, sai de lá
    if (dirname(resolve(item.caminho)) === ENTRADA) { try { rmSync(item.caminho, { force: true }); } catch { /* dono é outro: fica */ } }
    return destino;
  }
  if (!/^https?:\/\//.test(item.url || "")) throw Error("cada mídia precisa de url (http/https) ou caminho");
  if (/drive\.google\.com\/drive\/(u\/\d+\/)?folders\//.test(item.url)) throw Error("pasta do Drive: use a ação novo/iniciar, que abre a pasta e traz os vídeos dela");
  // vídeos brutos de 1 a 5 GB (04/10): até 2 h de download, e só se couber no disco com folga
  const r = await buscarDeFora(linkDoDrive(item.url));
  if (r.status !== 200) { r.corpo.destroy(); throw Error(`download falhou (${r.status}) em ${item.url.split("?")[0]}`); }
  const { tamanho, tipo } = r;
  if (tamanho > ARQUIVO_MAX) { r.corpo.destroy(); throw Error(`arquivo grande demais (${(tamanho / 1e9).toFixed(1)} GB; até ${ARQUIVO_MAX / 1e9} GB): ${item.url.split("?")[0]}`); }
  if (tamanho) try { conferirEspaco(tamanho); } catch (e) { r.corpo.destroy(); throw e; }
  if (tipo.includes("text/html")) { r.corpo.destroy(); throw Error(`o link não entregou um vídeo (veio uma página). Confira se está compartilhado com "qualquer pessoa com o link": ${item.url.split("?")[0]}`); }
  const destino = destinoLivre(destinoPasta, nome);
  // sem tamanho anunciado, o teto vale na contagem: o disco é o mesmo de todo mundo
  let veio = 0;
  await pipeline(r.corpo, async function* (fonte) { for await (const p of fonte) { veio += p.length; if (veio > ARQUIVO_MAX) throw Error(`arquivo grande demais (até ${ARQUIVO_MAX / 1e9} GB)`); yield p; } }, createWriteStream(destino));
  return destino;
}
async function sondar(arq) {
  const out = await rodar("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height:stream_disposition=attached_pic:stream_side_data=rotation:stream_tags=rotate", "-of", "json", arq], { tempoMax: 60_000 });
  const d = JSON.parse(out);
  // capa de álbum embutida (mp3/m4a) aparece como "vídeo" de um quadro: não conta (08/10, a música virou vídeo e
  // travou a prévia tentando fazer a cópia leve dela)
  const v = d.streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const temAudio = d.streams.some((s) => s.codec_type === "audio");
  const ext = extname(arq).toLowerCase();
  // imagem também pelo conteúdo (29/11): arquivo sem extensão (nome dado no anexar) com um quadro só e sem duração era
  // tomado por vídeo, e o logo do produto não aparecia no letreiro
  const umQuadro = !(Number(d.format?.duration) > 0.05) && !temAudio;
  const tipo = v && ![".jpg", ".jpeg", ".png", ".webp"].includes(ext) && !umQuadro ? "video" : v ? "imagem" : "audio";
  // vídeo de celular gravado "deitado" com a marca de girar 90° (15/10): o ffmpeg mostra em pé; as medidas também
  const giro = Math.abs(Number(v?.side_data_list?.find((x) => x.rotation !== undefined)?.rotation ?? v?.tags?.rotate ?? 0)) % 180 === 90;
  return { duracao: Number(d.format?.duration ?? 0), largura: giro ? v?.height : v?.width, altura: giro ? v?.width : v?.height, tipo, temAudio };
}

// ---------- respostas compactas para o modelo
function resumoDaAnalise(a) {
  return {
    midia: a.midia, duracao: a.duracao,
    planos: a.planos.map((p) => `${p.de.toFixed(1)}–${p.ate.toFixed(1)}s ${p.tipo === "rosto" ? "rosto" : "sem rosto (tela/ambiente)"}${p.mexendo ? " · câmera mexendo" : ""}`),
    frases: (() => { const sus = suspeitasDeErro(a); return a.frases.map((f) => ({ id: f.id, de: f.de, ate: f.ate, texto: f.texto,
      ...(f.repetida_de ? { repetida_de: f.repetida_de } : {}), ...(sus.has(f.id) ? { suspeita: sus.get(f.id) } : {}) })); })(),
  };
}
/** Nome com cara de arquivo (IMG_3075, copy_…, VID-2026…, com extensão) ou comprido demais para identificar o vídeo. */
function nomeSemContexto(nome, midias = []) {
  const n = String(nome || "").trim();
  if (!n || /^v[ií]deo$/i.test(n) || (!/\s/.test(n) && (n.match(/[-_]/g) ?? []).length >= 2)) return true; // padrão ou slug
  if (/\.[a-z0-9]{2,4}$/i.test(n) || /^(img|vid|mov|dsc|pxl|gopr|copy|video|screen|grava)[-_ ]?\w*\d/i.test(n) || /^[\w-]*\d{3,}[\w-]*$/.test(n)) return true;
  if (midias.some((m) => [m.nome, m.arquivo].filter(Boolean).some((x) => String(x).replace(/\.[a-z0-9]{2,4}$/i, "") === n))) return true;
  return n.split(/\s+/).length > 3;
}

/** O kit do vídeo como o mind e o cartão leem: a letra (nome da família), a cor e os recursos pelo nome. */
const nomeDoRecurso = (r) => (r.startsWith("motion:") ? MODELOS_DE_MOTION[r.slice(7)]?.nome : RECEITAS[r]?.nome) ?? r;
function kitDoVideoParaLer(p) {
  const k = kitDoProjeto(p);
  if (!k) return { ativo: false, como_ligar: "vídeo de antes do kit: cada efeito usa a letra e a cor dele. Para o vídeo ter uma letra e uma cor só: operar → {tipo: kit, kit: {fonte: legenda}}" };
  return { ativo: true, letra: k.familia, fonte: k.fonte, cor: k.cor ?? "a de cada efeito (a legenda não tem cor de destaque; escolha uma com kit.cor)", recursos: k.recursos };
}
function kitParaOCartao(p, roteiro) {
  const k = kitDoProjeto(p);
  if (!k) return null;
  const doRoteiro = [...new Set((roteiro?.itens ?? []).map((i) => (i.recurso === "motion" && i.modelo ? `motion:${i.modelo}` : i.recurso)))];
  const recursos = (k.recursos.length ? k.recursos : doRoteiro).map(nomeDoRecurso);
  return { letra: k.familia, cor: k.cor, recursos: [...new Set(recursos)].slice(0, 8) };
}

/** O que foi mudado no trecho em si. Sem isto a Cora só via os efeitos e respondia "não tem zoom" num trecho aproximado (#2801). */
function ajustesDoTrecho(p, id) {
  const x = p.conteudo.pedacos.find((y) => y.id === id), { zoom = 1, zoom_fim = zoom } = x?.enquadramento ?? {};
  return { ...(zoom !== 1 || zoom_fim !== 1 ? { zoom, zoom_fim } : {}), ...(x?.velocidade && x.velocidade !== 1 ? { velocidade: x.velocidade } : {}), ...(x?.transicao ? { transicao: x.transicao.tipo } : {}) };
}
/** Como cada trecho estava e como ficou. Só com o "depois", a Cora tirou o zoom e respondeu que não havia zoom para tirar (#2801). */
function mudancasNosTrechos(antes, depois) {
  return depois.conteudo.pedacos.filter((x) => antes.conteudo.pedacos.some((y) => y.id === x.id)).flatMap((x) => {
    const [a, d] = [antes, depois].map((p) => ({ zoom: 1, zoom_fim: 1, velocidade: 1, transicao: "nenhuma", ...ajustesDoTrecho(p, x.id) }));
    const mudou = Object.keys(d).filter((k) => a[k] !== d[k]);
    return mudou.length ? [{ id: x.id, antes: Object.fromEntries(mudou.map((k) => [k, a[k]])), depois: Object.fromEntries(mudou.map((k) => [k, d[k]])) }] : [];
  });
}
function resumoDoProjeto(p) {
  const t = linhaDoTempo(p);
  return {
    // 10/10: o vídeo precisa de um nome que diga do que trata (aparece no topo do editor e nos cartões)
    ...(nomeSemContexto(p.nome, p.midias) ? { nome_pendente: `O vídeo está com o nome "${p.nome}", que não diz do que ele trata. Dê um nome curto, de até 3 palavras, pelo conteúdo da fala (ex.: "Erros com IA", "Rotina da Cora"): operar → {tipo: "renomear", nome}. Não pergunte à pessoa; ela troca clicando no nome se quiser.` } : {}),
    projeto: p.id, nome: p.nome, duracao: t.duracao, preset: p.conteudo.estilo.preset,
    // 14/11: kit do vídeo — a letra e a cor de destaque que todo efeito e toda cena herdam (operar → kit)
    kit: kitDoVideoParaLer(p),
    // 17/10: de quem é o vídeo (pela voz): as regras de edição e os vídeos aprovados dela valem aqui
    ...((() => { const q = pessoaDoVideo(p); return q ? { pessoa_do_video: q } : {}; })()),
    // mídias do projeto (03/10): o agente vê quais existem e quais têm fala transcrita; sem fala, use acao ver para olhar
    midias: p.midias.map((m) => ({ id: m.id, nome: m.nome ?? m.arquivo, tipo: m.tipo, duracao: Math.round(m.duracao * 10) / 10, transcrita: m.transcricao.length > 0 })),
    cenas: t.cenas.map((c) => ({ id: c.id, nome: c.nome, inicio: c.inicio, fim: c.fim, estado: c.estado,
      pedacos: t.pedacos.filter((x) => x.cena === c.id).map((x) => ({ id: x.id, midia: x.midia, de: x.de, ate: x.ate, inicio: x.inicio, ...ajustesDoTrecho(p, x.id) })) })),
    apoios: t.apoios.map((a) => ({ id: a.id, inicio: a.inicio, fim: a.fim, de: a.de, motivo: a.motivo })),
    notas: t.notas.map((n) => ({ id: n.id, tempo: n.tempo, autor: n.autor, texto: n.texto, estado: n.estado })),
    // 04/10: efeitos com os textos (para trocar o título de um gancho ou traduzir com ajustar_efeito), narração, formato e capa
    efeitos: t.efeitos.map((e) => ({ id: e.id, receita: e.receita, inicio: e.inicio, fim: e.fim, ancora: e.ancora, ...(e.camada ? { camada: e.camada } : {}),
      textos: Object.fromEntries(Object.entries(e.parametros || {}).filter(([, v]) => typeof v === "string" && v && !/^(#|m\d+$)/.test(v))) })),
    sons: t.sons.map((x) => ({ id: x.id, midia: x.midia, inicio: x.inicio, fim: x.fim })),
    formato: `${p.saida?.largura ?? 1080}x${p.saida?.altura ?? 1920}`,
    capa: p.conteudo.capa ?? null,
    ultimos_passos: p.historico.slice(-6).map((h) => `${h.n}. ${h.autor}: ${h.resumo}${h.desfeito ? " (desfeito)" : ""}`),
  };
}
function linkDoEditor(id) {
  const b = base(id, "e");
  const q = `projeto=${encodeURIComponent(`${b}/projeto.json`)}&midias=${encodeURIComponent(`${b}/midias`)}`;
  return DNOS ? `${DNOS}/estudio?${q}` : `/estudio?${q}`;
}
// O cartão fica no histórico do chat: sem o `editor`, que é chave de escrita por 7 dias. A tela abre o editor pela API.
function blocoDoCartao({ editor: _chave, ...dados }) {
  return "```estudio-video\n" + JSON.stringify(dados) + "\n```";
}

// ---------- pasta do Drive (03/10): lista os vídeos de uma pasta compartilhada ("qualquer pessoa com o link").
// Com DRIVE_API_KEY no ambiente, usa a API oficial; sem ela, a página simples de pasta embutida do Drive.
const EXT_DE_MIDIA = /\.(mp4|mov|m4v|webm|mkv|avi|jpe?g|png|webp|mp3|wav|m4a)$/i;
async function videosDaPasta(url) {
  const id = /folders\/([\w-]{10,})/.exec(url)?.[1];
  if (!id) throw Error(`não reconheci a pasta do Drive: ${url}`);
  let arquivos = [];
  if (process.env.DRIVE_API_KEY) {
    const q = encodeURIComponent(`'${id}' in parents and trashed = false`);
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType)&pageSize=200&key=${process.env.DRIVE_API_KEY}`, { signal: AbortSignal.timeout(20_000) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw Error(`o Drive não abriu a pasta (${j?.error?.message ?? r.status}). Confira se está compartilhada com "qualquer pessoa com o link".`);
    arquivos = (j.files || []).filter((f) => /^(video|image|audio)\//.test(f.mimeType) || EXT_DE_MIDIA.test(f.name)).map((f) => ({ id: f.id, nome: f.name }));
  } else {
    const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}`, { signal: AbortSignal.timeout(20_000) });
    const html = await r.text();
    if (!r.ok || !html.includes("flip-entry")) throw Error(`não consegui abrir a pasta do Drive. Confira se está compartilhada com "qualquer pessoa com o link": ${url}`);
    for (const m of html.matchAll(/id="entry-([\w-]{10,})"[\s\S]*?class="flip-entry-title">([^<]*)</g)) {
      const nome = m[2].replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
      if (EXT_DE_MIDIA.test(nome)) arquivos.push({ id: m[1], nome });
    }
  }
  if (!arquivos.length) throw Error(`a pasta do Drive não tem vídeos que eu reconheça (mp4, mov, m4v, webm…): ${url}`);
  // ordem do nome (natural): "parte 2" antes de "parte 10"
  arquivos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  return arquivos.map((f) => ({ url: `https://drive.google.com/file/d/${f.id}/view`, nome: f.nome }));
}
async function abrirPastas(midias) {
  const out = [];
  for (const m of midias) {
    if (m?.url && /drive\.google\.com\/drive\/(u\/\d+\/)?folders\//.test(m.url)) out.push(...await videosDaPasta(m.url));
    else out.push(m);
  }
  return out;
}

// id do projeto a partir do nome: só a-z, 0-9 e hífen (o "_" de "copy_ABC.MOV" barrava o envio, 05/10)
const idDoNome = (nome) => `${String(nome || "video").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-$/, "") || "video"}-${randomUUID().slice(0, 6)}`;

// ---------- aviso ao agente: acabou a análise de um vídeo que veio do chat, ou o final/amostra que ele pediu (#2801, refeito)
// No original era um laço em memória de meia hora: reiniciar o serviço, ou o HS.OS fora por mais tempo, perdia o
// aviso e a pessoa ficava esperando. Aqui cada aviso é um arquivo, tentado até a entrega ou 24 h. O HS.OS usa o
// `quando` para não acordar a Cora duas vezes pelo mesmo aviso.
const BRIDGE = String(process.env.HSOS_PONTE_URL || "").trim();
const PONTE_LIGADA = !!BRIDGE && !!process.env.AGENT_REPLY_WEBHOOK_SECRET;
const cabecalhosDaPonte = () => ({ "content-type": "application/json", "x-webhook-secret": process.env.AGENT_REPLY_WEBHOOK_SECRET });
const PASTA_DOS_AVISOS = join(DADOS, "avisos");
const ESPERA_DO_AVISO = Math.max(100, Number(process.env.ESTUDIO_AVISO_ESPERA_MS) || 30_000);
/** Chamado no fim de todo trabalho; avisa da análise e do que foi marcado com `avisar`. Sem agente na origem, ninguém é avisado. */
function guardarAviso(t) {
  if (t.tipo !== "analise" && !t.avisar) return;
  const agente = lerJson(join(pasta(t.projeto), "origem.json"), null)?.agente;
  if (!agente) return;
  // parada pela pessoa (24/11): o agente fica sabendo, e que não é para refazer sozinho
  const corpo = { action: "estudio_pronto", trabalho: t.tipo, projeto: t.projeto, agent_id: agente, resultado: t.estado === "pronto" ? "pronta" : "falhou",
    detalhe: String((t.estado === "parado" ? detalheDoParado(t.parado_por) : t.erro ?? t.avisos?.join("; ")) ?? "").slice(0, 600), quando: new Date(t.fim ?? Date.now()).toISOString(),
    sem_fala: t.tipo === "analise" && t.estado === "pronto" && !analises(t.projeto).some((a) => a.frases?.length) };
  try {
    mkdirSync(PASTA_DOS_AVISOS, { recursive: true });
    const arq = join(PASTA_DOS_AVISOS, `${t.projeto}-${t.id}.json`);
    writeFileSync(`${arq}.tmp`, JSON.stringify({ desde: Date.now(), corpo })); renameSync(`${arq}.tmp`, arq);
  } catch (e) { console.error(`aviso de ${t.projeto} não foi guardado:`, e?.message ?? e); return; }
  void entregarAvisos();
}
let entregando = false, avisoNovo = false, proximaEntrega = null;
async function entregarAvisos() {
  if (!PONTE_LIGADA) return;
  if (entregando) { avisoNovo = true; return; }
  entregando = true; clearTimeout(proximaEntrega);
  let faltam = 0;
  try {
    for (const nome of existsSync(PASTA_DOS_AVISOS) ? readdirSync(PASTA_DOS_AVISOS).filter((f) => f.endsWith(".json")).sort() : []) {
      const arq = join(PASTA_DOS_AVISOS, nome), a = lerJson(arq, null);
      const tirar = (porque) => { rmSync(arq, { force: true }); console.log(`aviso ${nome}: ${porque}`); };
      if (!a?.corpo) { tirar("ilegível, descartado"); continue; }
      if (!(Date.now() - a.desde < 24 * 3600_000)) { tirar("24 h sem entrega, descartado"); continue; }
      try {
        const r = await fetch(BRIDGE, { method: "POST", headers: cabecalhosDaPonte(), body: JSON.stringify(a.corpo), signal: AbortSignal.timeout(30_000) });
        const j = await r.json().catch(() => null);
        if (r.ok && j && !j.aguarde) { tirar(`entregue ${JSON.stringify(j).slice(0, 200)}`); continue; }
        // 400 é o pedido errado: repetir não conserta. 404 (segredo trocado) e 5xx podem voltar.
        if (r.status === 400) { tirar("recusado (400), descartado"); continue; }
        if (!r.ok) console.error(`aviso ${nome}: o HS.OS respondeu ${r.status}`);
      } catch (e) { console.error(`aviso ${nome}: ${e?.message ?? e}`); }
      faltam++;
    }
  } catch (e) { console.error("fila de avisos:", e?.message ?? e); faltam++; }
  entregando = false;
  if (avisoNovo) { avisoNovo = false; void entregarAvisos(); return; }
  if (faltam) { proximaEntrega = setTimeout(() => void entregarAvisos(), ESPERA_DO_AVISO); proximaEntrega.unref?.(); }
}

/** O final vai para a cópia de segurança assim que fica pronto (#2801), num processo à parte e sem pressa. Se falhar,
 *  a cópia da noite leva; até lá `limpar` não apaga o arquivo. */
function copiarFinal(id) {
  if (!PONTE_LIGADA) return;
  spawn("nice", [...BAIXA, process.execPath, join(AQUI, "copia-de-seguranca.mjs"), "--dados", DADOS, "--final", id], { stdio: "inherit" })
    .on("error", (e) => console.error(`cópia do final de ${id}:`, e.message));
}
/** O final de um projeto está ao alcance de quem baixa: aqui ou, depois da limpeza, na cópia. */
function finalDisponivel(dir, final) {
  if (!final) return { aqui: false, copia: null };
  return { aqui: existsSync(join(dir, String(final.arquivo))), copia: finalGuardado(dir, final) };
}

// ---------- "Cora trabalhando" (29/11, Rodrigo: "cora está editando na dnestudio e não aparece aquela tela mostrando ela
// editando"): o dn.docs e o dn.sheets avisam a tela a cada passo do mind; o dn.estudio não avisava nada, e a moldura só
// acendia com o pedido mandado no chat ao lado (e apagava na primeira mensagem dela) ou com uma versão nova pronta.
// Agora cada chamada de um mind a um projeto avisa o executor-bridge, que manda o aviso ao vivo para quem está com o
// projeto aberto (vale 90 s; o próximo passo renova; apaga quando o turno dela termina). No máximo um a cada 20 s por
// projeto e mind, sem esperar a resposta: falhar aqui nunca atrapalha a edição.
const avisosDaTela = new Map(); // "projeto:mind" → quando avisou
function avisarTelaDoMind(projeto, autor, turnId) {
  if (!PONTE_LIGADA) return;
  const p = String(projeto || "");
  // 29/11 noite: o turno vem em toda chamada de mind (turn_id) e diz quem é, mesmo quando ela assina "agente" e o projeto
  // nasceu pelo `novo` (sem origem.json). Sem turno: o mind que criou o projeto pelo chat, depois o autor.
  const turno = /^[0-9a-f-]{36}$/.test(String(turnId || "")) ? String(turnId) : "";
  let a = String(autor || "");
  if (a === "agente" && /^[a-z0-9-]{3,64}$/.test(p)) { try { a = String(lerJson(join(pasta(p), "origem.json"), null)?.agente || a).toLowerCase(); } catch { /* sem origem */ } }
  // pessoa conectada pelo login assina "claude (fulano)" e não passa aqui; "editor"/"estudio" não são mind
  if (!/^[a-z0-9-]{3,64}$/.test(p) || !/^[a-z0-9_-]{2,40}$/.test(a) || ["editor", "estudio"].includes(a)) return;
  if (a === "agente" && !turno) return;
  const chave = `${p}:${turno || a}`, agora = Date.now();
  if (agora - (avisosDaTela.get(chave) ?? 0) < 20_000) return;
  if (avisosDaTela.size > 500) avisosDaTela.clear();
  avisosDaTela.set(chave, agora);
  fetch(BRIDGE, { method: "POST", headers: cabecalhosDaPonte(),
    body: JSON.stringify({ action: "estudio_trabalhando", projeto: p, agent_id: a, ...(turno ? { turn_id: turno } : {}) }), signal: AbortSignal.timeout(8_000) }).catch(() => {});
}

// ---------- andamento (08/10, pedido do Rodrigo: "fica tudo muito no escuro"): o que o servidor está fazendo
// por este projeto agora, com %, a posição na fila e os últimos passos da edição. O cartão do vídeo no chat lê.
const ROTULOS = { analise: "Analisando o vídeo", proxy: "Preparando a cópia leve para o editor", limpeza: "Limpando o som", recorte: "Tirando o fundo",
  retranscricao: "Transcrevendo de novo", revisao: "Revisando cada corte", previa: "Gerando a prévia", amostra: "Gerando a amostra",
  final: "Gerando o vídeo final", miniaturas: "Gerando as miniaturas", versoes: "Gerando as versões", ganchos: "Gerando os dois ganchos", vozes: "Reconhecendo quem fala", imagem: "Gerando as imagens" };
const passosEmCache = new Map(); // id → { mtime, passos }: projeto.json pode ter MB (transcrição); só relê quando muda
function ultimosPassos(id) {
  const arq = join(pasta(id), "projeto.json");
  if (!existsSync(arq)) return [];
  const mtime = statSync(arq).mtimeMs, c = passosEmCache.get(id);
  if (c?.mtime === mtime) return c.passos;
  let passos = [];
  try { passos = (lerP(id).historico ?? []).slice(-4).reverse().map((h) => ({ autor: h.autor, resumo: h.resumo, quando: h.quando })); } catch { /* projeto no meio da gravação: tenta na próxima */ }
  passosEmCache.set(id, { mtime, passos });
  return passos;
}
/** Os trabalhos que este projeto já terminou, gravados em trabalho-<id>.json (lidos de novo só quando a pasta muda). */
const gravadosEmCache = new Map(); // id → { mtime, lista }
function trabalhosGravados(id) {
  const dir = pasta(id);
  let mtime = 0;
  try { mtime = statSync(dir).mtimeMs; } catch { return []; }
  const c = gravadosEmCache.get(id);
  if (c && c.mtime === mtime) return c.lista;
  const lista = [];
  try {
    for (const f of readdirSync(dir)) if (/^trabalho-[a-z0-9]+\.json$/.test(f)) { const t = lerJson(join(dir, f), null); if (t?.id) lista.push(t); }
  } catch { /* pasta sumiu: nada gravado */ }
  gravadosEmCache.set(id, { mtime, lista });
  return lista;
}

/** Para o que o dn.estudio está fazendo por um projeto (24/11): tira da fila o que ainda não começou e derruba os
 *  processos do que roda agora (com tudo o que eles abriram). A análise parada não volta sozinha no reinício. */
function pararTrabalhos(id, quem) {
  if (!id || !/^[a-z0-9-]{3,64}$/.test(String(id)) || !existsSync(pasta(id))) return { parados: 0, erro: "projeto não encontrado" };
  const por = quemParou(quem);
  let naFila = 0, rodando = 0;
  for (let i = fila.length - 1; i >= 0; i--) {
    const { t } = fila[i];
    if (t.projeto !== id) continue;
    fila.splice(i, 1); naFila++;
    t.estado = "parado"; t.parado_por = por; t.fim = Date.now();
    if (t.tipo === "analise") rmSync(join(pasta(id), "analise-em-curso.json"), { force: true });
    try { writeFileSync(join(pasta(id), `trabalho-${t.id}.json`), JSON.stringify(t)); } catch { /* fica só na memória */ }
    guardarAviso(t);
  }
  for (const t of trabalhos.values()) {
    if (t.projeto !== id || t.estado !== "rodando") continue;
    rodando++; t.parado_por = por; t.etapa = "parando";
    for (const pid of t.processos ?? []) { matarComFilhos(pid); try { process.kill(pid, "SIGKILL"); } catch { /* já saiu */ } }
  }
  // marca de análise sem trabalho nenhum (o serviço caiu e não retomou): é ela que deixa a gaveta em "Analisando"
  let marcaSolta = 0;
  if (!rodando && !naFila && existsSync(join(pasta(id), "analise-em-curso.json"))) {
    rmSync(join(pasta(id), "analise-em-curso.json"), { force: true }); marcaSolta = 1;
    const t = { id: `parada${Date.now().toString(36)}`, projeto: id, tipo: "analise", estado: "parado", parado_por: por, fim: Date.now() };
    try { writeFileSync(join(pasta(id), `trabalho-${t.id}.json`), JSON.stringify(t)); } catch { /* sem registro: a gaveta só para de girar */ }
  }
  console.log(`parar ${id} · por ${por} · rodando ${rodando} · na fila ${naFila} · marca solta ${marcaSolta}`);
  const parados = rodando + naFila + marcaSolta;
  return { parados, rodando, na_fila: naFila,
    mensagem: parados ? `Parado por ${por}.` : "Nada rodando nem na fila neste projeto." };
}

function andamentoDe(id) {
  const meus = [...trabalhos.values()].filter((t) => t.projeto === id);
  const r = meus.find((t) => t.estado === "rodando");
  const naFila = fila.map((x, i) => ({ t: x.t, i })).filter((x) => x.t.projeto === id)
    .map(({ t, i }) => ({ tipo: t.tipo, rotulo: ROTULOS[t.tipo] ?? t.tipo, antes: i + (ocupado ? 1 : 0) }));
  const analisando = existsSync(join(pasta(id), "analise-em-curso.json"));
  // 24/11: erro ou parada ficam à vista até outro trabalho do projeto andar (antes sumiam em 2 min e a gaveta do chat
  // voltava a girar em "Analisando" para sempre); lê também os trabalhos gravados, que sobrevivem a um reinício
  const recente = fimQueFica([...meus, ...trabalhosGravados(id)]);
  return {
    fase: r ? "trabalhando" : naFila.length ? "na_fila" : analisando ? "analisando" : "parado",
    trabalho: r ? { tipo: r.tipo, rotulo: ROTULOS[r.tipo] ?? r.tipo, etapa: r.etapa ?? null, pct: typeof r.pct === "number" ? r.pct : null, desde: r.inicio } : null,
    na_fila: naFila,
    recente: recente ? { tipo: recente.tipo, rotulo: ROTULOS[recente.tipo] ?? recente.tipo, estado: recente.estado, erro: recente.erro ?? null, fim: recente.fim, por: recente.parado_por ?? null } : null,
    analisado: existsSync(join(pasta(id), "projeto.json")),
    passos: ultimosPassos(id),
    // 20/10: quando saiu a última prévia, amostra ou final — o cartão do chat marca "pronto" mesmo depois de recarregar
    previa_pronta: (() => { const e = lerJson(join(pasta(id), "estado-saidas.json"), {}); return ["previa", "amostra", "final"].map((k) => e[k]?.quando).filter(Boolean).sort().pop() ?? null; })(),
  };
}

// ---------- etapas da edição (05/10): 1 corte e ritmo → 2 visual → 3 som e acabamento (src/lib/video/etapas.ts)
// O serviço avança sozinho: montar abre a 1; propor (2 ou 3) aprova a anterior; amostra está na 2; final aprova a 3.
function comEtapa(p, atual, aprovarAte = 0) {
  const aprovadas = { ...(p.etapa?.aprovadas ?? {}) };
  const agora = new Date().toISOString();
  for (let n = 1; n <= aprovarAte; n++) aprovadas[n] ??= agora;
  return { ...p, etapa: { atual, aprovadas } };
}
const etapaDoCartao = (p) => ({ etapa: p.etapa?.atual ?? 1, aprovadas: Object.keys(p.etapa?.aprovadas ?? {}).map(Number) });

// ---------- ações
/** O formato que a pessoa pediu; sem pedido, o do primeiro vídeo (deitado continua deitado). */
function saidaPara(pedido, infos) {
  const falado = Object.keys(FORMATOS).find((f) => String(pedido ?? "").replace(/\s/g, "").includes(f));
  const v = infos.find((i) => i.tipo === "video" && i.largura > 0 && i.altura > 0);
  const razao = v ? v.largura / v.altura : 9 / 16;
  const [largura, altura] = FORMATOS[falado ?? (razao > 1.2 ? "16:9" : razao > 0.9 ? "1:1" : razao > 0.7 ? "4:5" : "9:16")];
  return { largura, altura, fps: 30 };
}
async function acaoNovo(c) {
  // vídeo só de motion (10/10): sem pessoa. O projeto nasce com um fundo liso do tamanho pedido no lugar do vídeo,
  // já na linha do tempo; as cenas animadas entram por cima como efeitos e todo o resto (prévia, editor, música,
  // final) funciona igual. A trilha muda existe para o motor misturar música e efeitos sonoros como sempre.
  const soMotion = Number(c.so_motion?.duracao) > 0 && !c.retomada ? c.so_motion : null;
  if (!soMotion && (!Array.isArray(c.midias) || !c.midias.length)) throw Error("mande pelo menos uma mídia (url ou caminho), ou so_motion com a duração para um vídeo só de motion");
  if (!soMotion) c = { ...c, midias: await abrirPastas(c.midias) };
  const id = c.id || idDoNome(c.nome);
  const dir = pasta(id);
  mkdirSync(join(dir, "midias"), { recursive: true }); mkdirSync(join(dir, "saidas"), { recursive: true });
  if (soMotion) {
    const [W, H] = FORMATOS[String(soMotion.formato || "")] ?? FORMATOS["9:16"];
    const dur = Math.min(180, Math.max(2, Math.round(Number(soMotion.duracao) * 10) / 10));
    const cor = /^#[0-9a-f]{6}$/i.test(String(soMotion.fundo || "")) ? String(soMotion.fundo) : "#0A0A0A";
    const arq = join(dir, "midias", "fundo-do-motion.mp4");
    await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=${cor.replace("#", "0x")}:s=${W}x${H}:r=30:d=${dur}`,
      "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", String(dur), "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k", "-shortest", arq], { tempoMax: 5 * 60_000 });
    c = { ...c, midias: [{ caminho: arq, nome: "fundo-do-motion.mp4", sem_fala: true }], montar_tudo: true, saida: { largura: W, altura: H, fps: 30 },
      briefing: { ...(c.briefing ?? {}), so_motion: true, formato: `${W}x${H}` } };
  }
  writeFileSync(join(dir, "pedido.json"), JSON.stringify({ nome: c.nome, briefing: c.briefing ?? {}, midias: c.midias, termos: c.termos }));
  // projeto que a Cora abriu pelo chat: é ela que recebe o aviso no fim da análise
  if (c.agente_da_conversa && !existsSync(join(dir, "origem.json"))) writeFileSync(join(dir, "origem.json"), JSON.stringify({ chat: null, agente: c.agente_da_conversa, quando: new Date().toISOString() }));
  // marca de análise em curso (05/10): se o serviço cair no meio (falta de memória, reinício), ela fica
  // e a análise é retomada sozinha na próxima subida — ver retomarAnalisesInterrompidas
  const marca = join(dir, "analise-em-curso.json");
  const anterior = lerJson(marca, null);
  writeFileSync(marca, JSON.stringify({ c: { nome: c.nome, briefing: c.briefing, midias: c.midias, termos: c.termos, montar_tudo: c.montar_tudo, autor: c.autor, preset: c.preset, saida: c.saida },
    tentativas: (anterior?.tentativas ?? 0) + (c.retomada ? 1 : 0), desde: anterior?.desde ?? Date.now() }));
  const t = enfileirar(id, "analise", async (trab) => { try { return await analisarProjeto(trab); } finally { rmSync(marca, { force: true }); } });
  async function analisarProjeto(trab) {
    const lista = [];
    // um vídeo com problema não derruba os outros (03/10: uma gravação de tela sem som parava a pasta inteira)
    for (const [i, item] of c.midias.entries()) {
      const nomeDoItem = item.nome || basename(String(item.url || item.caminho || "").split("?")[0]) || `vídeo ${i + 1}`;
      let arq, info;
      try {
        trab.etapa = `baixando ${i + 1}/${c.midias.length}`;
        arq = await trazerMidia(item, join(dir, "midias"));
        info = await sondar(arq);
      } catch (e) { trab.avisos.push(/^ffprobe saiu/.test(String(e?.message)) ? `${nomeDoItem}: o arquivo está incompleto ou não é vídeo, foto nem áudio` : `${nomeDoItem}: não baixou (${String(e?.message ?? e).slice(0, 160)})`); continue; }
      const mid = `m${lista.length + 1}`;
      let analise = null;
      // sem som (gravação de tela muda): entra sem transcrição, serve de tela de apoio
      if ((info.tipo === "video" || info.tipo === "audio") && info.temAudio && !item.sem_fala) {
        try {
          const n = c.midias.length;
          trab.etapa = n > 1 ? `vídeo ${i + 1} de ${n}: começando` : "começando"; trab.pct = Math.round((100 * i) / n);
          const saida = join(dir, `analise-${mid}.json`);
          await rodar(PYTHON, [join(AQUI, "analise/analisar.py"), "--midia", arq, "--id", mid, "--saida", saida,
            "--termos", c.termos || "Health & Safety", "--threads", THREADS, "--modelo", MODELO_FALA],
            // 24/11: teto proporcional à duração (o fixo de 40 min derrubou um vídeo de 84 min em 28%, 23/11)
            { tempoMax: tempoMaxDaAnalise(info.duracao), aoLer: lerProgresso(trab, { de: (100 * i) / n, peso: 100 / n, prefixo: n > 1 ? `vídeo ${i + 1} de ${n}: ` : "" }) });
          analise = JSON.parse(readFileSync(saida, "utf8"));
          if (!analise.frases?.length) trab.avisos.push(`${nomeDoItem}: nenhuma fala reconhecida`);
        } catch (e) {
          // interrompida (memória/tempo): o projeto não nasce sem transcrição; a análise falha e o agente é avisado
          if (/foi interrompido/.test(String(e?.message))) throw Error(`${nomeDoItem}: a análise ${String(e.message).replace(/^\S+ /, "")}`);
          trab.avisos.push(`${nomeDoItem}: entrou sem transcrição (${String(e?.message ?? e).slice(0, 120)})`);
        }
      } else if (info.tipo === "video" && !item.sem_fala) trab.avisos.push(`${nomeDoItem}: vídeo sem som — entrou sem transcrição (bom para tela de apoio)`);
      lista.push({ id: mid, arquivo: basename(arq), info, analise });
    }
    if (!lista.length) throw Error(`nenhum vídeo entrou: ${trab.avisos.slice(0, 3).join("; ")}`);
    const projeto = novoProjeto({
      id, nome: c.nome || "Vídeo", briefing: c.briefing ?? {}, preset: c.preset ?? "moderno",
      saida: c.saida ?? saidaPara(c.briefing?.formato, lista.map((m) => m.info)),
      midias: lista.map((m) => ({ id: m.id, arquivo: m.arquivo, nome: m.arquivo, tipo: m.info.tipo, duracao: m.info.duracao,
        largura: m.info.largura, altura: m.info.altura, transcricao: m.analise?.palavras ?? [],
        ...(Array.isArray(m.analise?.rostos) ? { rostos: m.analise.rostos } : {}) })),
    });
    // criado pela tela do dn.estudio: já entra com cada vídeo inteiro na linha do tempo (uma cena por vídeo), para editar
    // à mão; o agente pode remontar depois (montar troca tudo)
    let inicial = projeto;
    const videos = projeto.midias.filter((m) => m.tipo === "video" && m.duracao > 0.2);
    if (c.montar_tudo && videos.length) {
      try {
        inicial = aplicarVarias(projeto, [{ tipo: "montar", cenas: videos.map((m) => ({ nome: (m.nome || m.arquivo).replace(/\.[a-z0-9]{2,4}$/i, "").slice(0, 60), pedacos: [{ midia: m.id, de: 0, ate: Math.floor(m.duracao * 100) / 100 }] })) }], c.autor || "estudio")[0].projeto;
      } catch (e) { console.error("montagem inicial falhou:", e?.message ?? e); }
    }
    gravarP(inicial);
    writeFileSync(join(dir, "analises.json"), JSON.stringify(lista.filter((m) => m.analise).map((m) => m.analise)));
    // a cópia leve vem logo depois (não atrasa a montagem): entra na fila atrás deste trabalho
    for (const m of lista) if (m.info.tipo === "video") pedirProxy(id, m.arquivo);
    pedirVozes(id); // quem fala (17/10), se houver vozes cadastradas
    return { projeto: id, midias: lista.map((m) => ({ id: m.id, arquivo: m.arquivo, ...m.info })) };
  }
  if (soMotion) return { projeto: id, trabalho: t.id, estado: t.estado, so_motion: true,
    proximo: "chame estado com esperar=50 até ficar pronto. Não chame montar (não há fala): o fundo já está na linha do tempo, como o único pedaço (o id vem em ler). Ponha as cenas com operar → efeito (receita motion, ancora = id desse pedaço, deslocamento em segundos), uma depois da outra, música com usar_musica e gere a prévia. Roteiro de cena na skill (seção Vídeo só de motion)." };
  return { projeto: id, trabalho: t.id, estado: t.estado, proximo: "chame estado com esperar=50 até ficar pronto; depois montar" };
}

/** Na subida: análise que o serviço não terminou (caiu no meio) volta para a fila, até 2 vezes por projeto.
 *  O vídeo já está no disco; se veio do chat, o agente é avisado no fim como de costume. */
function retomarAnalisesInterrompidas() {
  const raiz = join(DADOS, "projetos");
  if (!existsSync(raiz)) return;
  for (const id of readdirSync(raiz)) {
    const marca = lerJson(join(raiz, id, "analise-em-curso.json"), null);
    if (!marca?.c?.midias?.length) continue;
    if (marca.tentativas >= 2 || Date.now() - (marca.desde ?? 0) > 2 * 86_400_000) {
      rmSync(join(raiz, id, "analise-em-curso.json"), { force: true });
      console.error(`análise de ${id} não retomada: já caiu ${marca.tentativas + 1} vezes`);
      continue;
    }
    try {
      const r = acaoNovo({ ...marca.c, id, retomada: true });
      console.log(`análise de ${id} retomada depois de o serviço cair (tentativa ${marca.tentativas + 2})`);
      void r.catch((e) => console.error(`retomar ${id}:`, e?.message ?? e));
    } catch (e) { console.error(`retomar ${id}:`, e?.message ?? e); }
  }
}

const SEM_FALA = "este projeto não tem fala transcrita, e montar escolhe pelas frases. Olhe o vídeo com acao ver, conte à pessoa o que aparece e pergunte o que ela quer";
async function acaoMontar(c, autor) {
  const p = lerP(c.projeto);
  const as = analises(c.projeto);
  if (!as.some((a) => a.frases?.length)) throw Error(SEM_FALA);
  const cenas = (c.cenas || []).map((x) => ({ nome: x.nome, ...(x.motivo ? { motivo: x.motivo } : {}),
    itens: (x.itens || []).map((i) => (typeof i === "string" ? i : { frase: i.frase, ...(i.de_palavra ? { de_palavra: i.de_palavra } : {}), ...(i.ate_palavra ? { ate_palavra: i.ate_palavra } : {}) })) }));
  const regras = { ...(c.regras || {}) };
  // nomes dos agentes: frase que começa chamando um deles é "pedido a agente" (nunca corta sem perguntar)
  if (!regras.agentes?.length) regras.agentes = String(process.env.ESTUDIO_AGENTES || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (p.briefing?.duracao_maxima && !regras.duracao_maxima) regras.duracao_maxima = Number(p.briefing.duracao_maxima);
  // ritmo de corte do estilo de edição (06/10): o pedido na chamada, senão o que o projeto já usa
  const ed = ESTILOS_DE_EDICAO[String(c.estilo || p.conteudo.estilo.edicao || "")];
  if (ed) for (const [k, v] of Object.entries(ed.cortes)) if (regras[k] === undefined) regras[k] = v;
  const proposta = proporMontagem(as, cenas, regras);
  if (!proposta.montar.cenas.some((x) => x.pedacos.length)) throw Error("nenhum trecho entrou nessa montagem: escolha frases que existem (acao ler mostra os ids)");
  let novo = aplicarProposta(p, proposta, autor);
  // correções da legenda na mesma chamada (05/10): a prévia já sai com os nomes certos
  const correcoes = (c.operacoes || []).filter((o) => o?.tipo === "corrigir_legenda");
  if (correcoes.length) novo = aplicarVarias(novo, correcoes, autor).at(-1).projeto;
  novo = { ...novo, etapa: { atual: 1, aprovadas: {} } }; // montar (de novo) é sempre a etapa 1
  // 08/10: o estilo de edição pedido fica no briefing; a etapa 2 não sai sem ele aplicado (a Cora montou um
  // vídeo pedido "viral" e propôs só presets: o estilo nunca entrou)
  if (ESTILOS_DE_EDICAO[String(c.estilo || "")]) novo = { ...novo, briefing: { ...(novo.briefing ?? {}), estilo_de_edicao: String(c.estilo) } };
  gravarP(novo);
  const resumo = resumoDoProjeto(novo);
  const nomes = nomesParaConferir(c.projeto);
  // com aviso ou nome para conferir, a montagem volta sem cartão: o agente resolve e chama montar de novo.
  // A pessoa nunca recebe um corte com erro que a montagem já tinha apontado.
  if ((proposta.avisos.length || nomes.length) && c.confirmar !== true && c.confirmar !== "sim") {
    return { ...resumo, pendente: true, avisos: proposta.avisos, perguntas: proposta.perguntas, conferir: proposta.conferir,
      ...(nomes.length ? { nomes_para_conferir: nomes } : {}),
      fora: proposta.fora.filter((f) => f.motivo !== "não escolhida").map((f) => `${f.frase}: "${f.texto}" (${f.motivo})`),
      instrucao: "AINDA NÃO MOSTRE. Resolva e chame montar de novo: troque as frases dos avisos (frase com cara de erro: tire ou olhe com acao ver; frase que começa no meio da ideia: inclua o começo); mande as correções de nomes_para_conferir em operacoes (corrigir_legenda com midia, de, texto). Se conferiu com ver e algum aviso deve ficar, chame montar de novo com confirmar sim." };
  }
  // o que a montagem conferiu antes de mostrar (aparece no cartão)
  const foraPorErro = proposta.fora.filter((f) => /recomeço|começou e parou|hesitação|fala de erro/.test(f.motivo)).length;
  const repetidos = proposta.fora.filter((f) => f.motivo.startsWith("repetição")).length;
  const corrigidas = (novo.conteudo.correcoes ?? []).length;
  const conferido = [foraPorErro && `${foraPorErro} ${foraPorErro === 1 ? "trecho com erro de gravação fora" : "trechos com erro de gravação fora"}`,
    repetidos && `${repetidos} ${repetidos === 1 ? "take repetido fora" : "takes repetidos fora"}`,
    "corte logo depois da última palavra",
    corrigidas && `${corrigidas} ${corrigidas === 1 ? "palavra corrigida" : "palavras corrigidas"} na legenda`].filter(Boolean);
  // revisor (05/10): antes do cartão, o pente fino nos cortes (tosse, careta, corte no meio de palavra…)
  writeFileSync(join(pasta(novo.id), "montagem-extra.json"), JSON.stringify({ perguntas: proposta.perguntas, conferir: proposta.conferir, conferido,
    fora: proposta.fora.filter((f) => f.motivo !== "não escolhida").map((f) => ({ texto: f.texto, motivo: f.motivo })) }));
  return { ...resumo, perguntas: proposta.perguntas, conferir: proposta.conferir,
    fora: proposta.fora.filter((f) => f.motivo !== "não escolhida").map((f) => `${f.frase}: "${f.texto}" (${f.motivo})`),
    ...(await respostaDaRevisao(novo.id, { autor })) }; // o confirmar do montar vale para os avisos, não para a revisão
}

// o que o Whisper ouviu → o certo. A lista do original trocava "DNA" pelo nome da empresa deles.
const ERROS_CONHECIDOS = { yaki: "IA", iaa: "IA" };
/** Palavras da legenda do vídeo que parecem nome errado: termos do projeto + erros conhecidos. */
function nomesParaConferir(id) {
  const ped = lerJson(join(pasta(id), "pedido.json"), {}) ?? {};
  const termos = String(ped.termos || "Health & Safety").split(",").map((x) => x.trim()).filter((x) => x.length >= 3).join(", ");
  // palavra que já é um nome certo (IA, dn.ia, Cora…) não é erro de outro nome ("IA" não é "Lia")
  const certos = new Set([...Object.values(ERROS_CONHECIDOS), ...termos.split(",")].map((x) => semAcento(x.trim())).filter(Boolean));
  const vistos = new Set(), out = [];
  try {
    for (const a of acaoLegenda({ projeto: id, busca: termos }).achados) {
      if (a.ja_certo) continue;
      // nome curto (Kira, Lia, Radar) é parecido com palavra comum ("tira", "dia", "parar"): só conta se veio com maiúscula
      if (semAcento(a.termo).length <= 5 && !/^[A-ZÀ-Ý]/.test(a.palavras[0]?.texto ?? "")) continue;
      if (certos.has(semAcento(a.palavras.map((w) => w.texto).join("")))) continue;
      const chave = a.palavras.map((w) => `${w.midia}:${w.de}`).join("|");
      if (vistos.has(chave)) continue; vistos.add(chave);
      out.push({ ouvido: a.palavras.map((w) => w.texto).join(" "), provavel: a.termo, palavras: a.palavras, contexto: a.contexto });
    }
  } catch { /* sem legenda ainda */ }
  const p = lerP(id);
  for (const w of linhaDoTempo(p).legenda) {
    const certo = ERROS_CONHECIDOS[semAcento(w.texto)];
    const chave = `${w.midia}:${Math.round(w.de_midia * 100) / 100}`;
    if (!certo || w.texto === certo || vistos.has(chave)) continue;
    vistos.add(chave);
    out.push({ ouvido: w.texto, provavel: certo, palavras: [{ midia: w.midia, de: Math.round(w.de_midia * 100) / 100, texto: w.texto }], contexto: "" });
  }
  return out.slice(0, 30);
}

/** Põe um arquivo que já está em midias/ na lista do projeto (operação com autor, como qualquer mudança). */
async function registrarMidia(id, arq, nome, autor, origem) {
  const info = await sondar(arq);
  const p = lerP(id);
  const [r] = aplicarVarias(p, [{ tipo: "adicionar_midia", midia: { arquivo: basename(arq), nome: nome || basename(arq), tipo: info.tipo, duracao: info.duracao,
    ...(info.largura ? { largura: info.largura, altura: info.altura } : {}), ...(origem ? { origem } : {}) } }], autor);
  gravarP(r.projeto);
  if (info.tipo === "video") pedirProxy(id, basename(arq));
  return { id: r.criado, arquivo: basename(arq), ...info };
}
// ---------- biblioteca de música (03/10): da equipe, vale para todos os projetos. Os arquivos ficam em
// DADOS/biblioteca/musicas; usar num projeto liga o arquivo na pasta de mídias dele (a limpeza do projeto
// apaga só a ligação, a biblioteca fica).
export const HUMORES = ["animada", "calma", "inspiradora", "tecnologia", "corporativa", "alegre", "tensa", "epica"];
const PASTA_DA_BIBLIOTECA = join(DADOS, "biblioteca", "musicas");
const ARQ_DA_BIBLIOTECA = join(DADOS, "biblioteca", "biblioteca.json");
const lerBiblioteca = () => lerJson(ARQ_DA_BIBLIOTECA, []);
const gravarBiblioteca = (lista) => { mkdirSync(PASTA_DA_BIBLIOTECA, { recursive: true }); writeFileSync(ARQ_DA_BIBLIOTECA, JSON.stringify(lista, null, 1)); };
const humoresValidos = (x) => [...new Set(String(x || "").split(",").map((h) => h.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")).filter((h) => HUMORES.includes(h)))];
async function guardarNaBiblioteca(arqTemp, { nome, artista, humor, licenca, por }) {
  const info = await sondar(arqTemp);
  if (info.tipo !== "audio") throw Error("a biblioteca só aceita áudio (mp3, wav, m4a)");
  mkdirSync(PASTA_DA_BIBLIOTECA, { recursive: true });
  const id = `mu-${randomUUID().slice(0, 8)}`;
  const arquivo = `${id}${extname(arqTemp).toLowerCase() || ".mp3"}`;
  renameSync(arqTemp, join(PASTA_DA_BIBLIOTECA, arquivo));
  const item = { id, arquivo, nome: String(nome || "Música").replace(/\.[a-z0-9]{2,4}$/i, "").slice(0, 80), artista: String(artista || "").slice(0, 80),
    humor: humoresValidos(humor), licenca: String(licenca || "").slice(0, 120), duracao: Math.round(info.duracao * 10) / 10, por: String(por || "").slice(0, 40), quando: new Date().toISOString() };
  gravarBiblioteca([...lerBiblioteca(), item]);
  return item;
}
// ---------- presets dn.ia (03/10): pacotes salvos pela equipe a partir de um vídeo (cor exata, transição, barra,
// efeitos que combinam). Valem para todos os projetos e para os agentes (pelo id, em operar → estilo_de_video).
const ARQ_DOS_PRESETS = join(DADOS, "presets-dnia.json");
const lerPresets = () => lerJson(ARQ_DOS_PRESETS, []);
const gravarPresets = (lista) => writeFileSync(ARQ_DOS_PRESETS, JSON.stringify(lista, null, 1));
function novoPreset(c, por) {
  const nome = String(c.nome || "").trim().slice(0, 60);
  if (!nome) throw Error("dê um nome ao preset");
  const transicao = String(c.transicao || "corte").slice(0, 30);
  const imagem = c.imagem && typeof c.imagem === "object" ? c.imagem : {};
  const item = { id: `dn-${randomUUID().slice(0, 8)}`, nome, descricao: String(c.descricao || "").slice(0, 200), quando: String(c.quando || "").slice(0, 120),
    look: String(imagem.look || "natural"), imagem, transicao, progresso: c.progresso === true,
    efeitos: (Array.isArray(c.efeitos) ? c.efeitos : []).map(String).slice(0, 12), daEquipe: true, por: String(por || "").slice(0, 40), quando_criado: new Date().toISOString() };
  gravarPresets([...lerPresets(), item]);
  return item;
}
// ---------- modelos de motion salvos (12/10): uma cena animada aprovada vira modelo com nome — a pessoa
// salva no editor, o agente salva por acao salvar_modelo. Usar um modelo salvo copia o código e os campos para o
// efeito (parametros.codigo), então o motor e os projetos antigos não dependem desta lista.
const ARQ_DOS_MODELOS = join(DADOS, "modelos-motion.json");
const lerModelos = () => lerJson(ARQ_DOS_MODELOS, []);
const gravarModelos = (lista) => writeFileSync(ARQ_DOS_MODELOS, JSON.stringify(lista, null, 1));
function camposLimpos(lista) {
  return (Array.isArray(lista) ? lista : []).filter((x) => x && /^[a-z_][a-z0-9_]{0,30}$/i.test(String(x.chave || ""))).slice(0, 40)
    .map((x) => ({ chave: String(x.chave), rotulo: String(x.rotulo || x.chave).slice(0, 120), tipo: ["texto", "cor", "midia"].includes(x.tipo) ? x.tipo : "texto", valor: String(x.valor ?? "").slice(0, 2000) }));
}
function novoModeloMotion(c, por) {
  const nome = String(c.nome || "").trim().slice(0, 60);
  if (!nome) throw Error("dê um nome ao modelo");
  const codigo = String(c.codigo || "");
  if (!codigo.trim()) throw Error("modelo sem código de cena");
  if (codigo.length > 120_000) throw Error("cena grande demais para virar modelo (até 120 mil caracteres)");
  const lista = lerModelos();
  const antigo = lista.find((x) => x.nome.toLowerCase() === nome.toLowerCase());
  const item = { id: antigo?.id ?? `mm-${randomUUID().slice(0, 8)}`, nome, descricao: String(c.descricao || "").trim().slice(0, 400),
    duracao: Math.max(1, Math.min(30, Number(c.duracao) || 4)), por_cima: c.por_cima === true || c.por_cima === "sim",
    codigo, campos: camposLimpos(c.campos), criado_por: String(por || "equipe").slice(0, 60), criado_em: new Date().toISOString() };
  gravarModelos([...lista.filter((x) => x.id !== item.id), item]);
  return item;
}
/** Efeito motion com modelo salvo (mm-…): o serviço copia código, campos e duração para o efeito. */
function completarModelos(ops) {
  let lista = null;
  const acha = (id) => { lista ??= lerModelos(); const m = lista.find((x) => x.id === id); if (!m) throw Error(`modelo ${id} não existe (veja acao catalogo com receita motion: modelos_salvos)`); return m; };
  return ops.map((o) => {
    const pr = o?.parametros;
    if (!pr || !String(pr.modelo || "").startsWith("mm-") || (o.tipo !== "efeito" && o.tipo !== "ajustar_efeito")) return o;
    const m = acha(String(pr.modelo));
    const dados = Array.isArray(pr.campos_motion) ? pr.campos_motion : [];
    const campos = m.campos.map((c) => { const d = dados.find((x) => x?.chave === c.chave); return d ? { ...c, valor: String(d.valor ?? "") } : c; });
    const { modelo: _m, ...resto } = pr;
    return { ...o, ...(o.tipo === "efeito" && !o.duracao ? { duracao: m.duracao } : {}), parametros: { ...resto, codigo: m.codigo, campos_motion: campos, nome_modelo: m.nome, ...(m.por_cima ? { por_cima: true } : {}) } };
  });
}
/** Ajuste pequeno numa cena animada (24/10): ajustar_efeito com parametros.trocar_no_codigo = [{de, para}] troca só
    esses trechos no código que já está no efeito, em vez de o agente reescrever a cena inteira (a Cora levava ~12 min
    por correção reescrevendo 200 linhas). Cada "de" tem que aparecer uma vez só; se não achar ou achar repetido, nada
    muda e o erro diz qual trecho. */
function aplicarTrocasNoCodigo(p, ops) {
  return ops.map((o) => {
    const trocas = o?.parametros?.trocar_no_codigo;
    if (o?.tipo !== "ajustar_efeito" || !Array.isArray(trocas) || !trocas.length) return o;
    const e = p.conteudo.efeitos.find((x) => x.id === o.id);
    if (!e || e.receita !== "motion") throw Error(`trocar_no_codigo: o efeito ${o.id} não existe ou não é cena animada (ids em ler)`);
    const { trocar_no_codigo: _t, ...resto } = o.parametros;
    const atual = cenaDoEfeito({ ...(e.parametros || {}), ...(typeof resto.codigo === "string" && resto.codigo.trim() ? { codigo: resto.codigo } : {}) });
    let codigo = atual.codigo;
    trocas.forEach((t, i) => {
      const de = String(t?.de ?? ""), para = String(t?.para ?? "");
      if (!de) throw Error(`trocar_no_codigo: o trecho ${i + 1} veio sem "de"`);
      const vezes = codigo.split(de).length - 1;
      if (vezes === 0) throw Error(`trocar_no_codigo: o trecho ${i + 1} não está no código atual (copie exato do código, com espaços; o código atual vem em ler). Nada foi mudado.`);
      if (vezes > 1) throw Error(`trocar_no_codigo: o trecho ${i + 1} aparece ${vezes} vezes; inclua mais linhas em volta para ele ficar único. Nada foi mudado.`);
      codigo = codigo.replace(de, () => para);
    });
    // cena de modelo pronto que vira código próprio: leva os campos inteiros (sem o modelo, a base sumiria)
    const campos = !e.parametros?.codigo && !resto.campos_motion ? { campos_motion: atual.campos } : {};
    return { ...o, parametros: { ...resto, ...campos, codigo } };
  });
}
/** acao salvar_modelo: a cena de um efeito motion do projeto vira modelo com nome. */
function acaoSalvarModelo(c, autor) {
  const p = lerP(c.projeto);
  const e = p.conteudo.efeitos.find((x) => x.id === c.efeito);
  if (!e || e.receita !== "motion") throw Error("efeito não encontrado ou não é cena animada (receita motion); os ids vêm em ler");
  const cena = cenaDoEfeito(e.parametros || {});
  const item = novoModeloMotion({ nome: c.nome, descricao: c.descricao, duracao: e.duracao, por_cima: !!(e.parametros?.por_cima ?? cena.modelo?.porCima), codigo: cena.codigo, campos: cena.campos }, autor);
  return { ok: true, modelo: { id: item.id, nome: item.nome }, proximo: `pronto: daqui para frente use operar → efeito com receita motion e parametros.modelo "${item.id}" (troque os textos em campos_motion). Aparece também no editor, em Motion → Modelos salvos.` };
}
/** Operação de preset dn.ia vinda de um agente (só o id): o serviço completa com o pacote salvo. */
function completarPresets(ops) {
  const lista = lerPresets();
  return ops.map((o) => {
    if (o?.tipo !== "estilo_de_video" || o.pacote || !String(o.estilo || "").startsWith("dn-")) return o;
    const p = lista.find((x) => x.id === o.estilo);
    if (!p) throw Error(`preset ${o.estilo} não existe (veja acao catalogo)`);
    return { ...o, pacote: p };
  });
}

/** Liga a música da biblioteca no projeto (como mídia de áudio) e devolve o id da mídia. */
async function musicaNoProjeto(id, musica, autor) {
  const item = lerBiblioteca().find((m) => m.id === musica);
  if (!item) throw Error(`música ${musica} não está na biblioteca`);
  const p = lerP(id);
  const ja = p.midias.find((m) => m.arquivo === item.arquivo);
  if (ja) return ja.id;
  const destino = join(pasta(id), "midias", item.arquivo);
  if (!existsSync(destino)) { try { linkSync(join(PASTA_DA_BIBLIOTECA, item.arquivo), destino); } catch { copyFileSync(join(PASTA_DA_BIBLIOTECA, item.arquivo), destino); } }
  return (await registrarMidia(id, destino, item.nome, autor)).id;
}
// ---------- biblioteca de b-roll (24/10): trechos curtos de vídeo da equipe, para reaproveitar em qualquer projeto.
// Cada trecho entra padronizado (sem som, até 30 s, lado maior até 1920), com miniatura, uma cópia leve para a
// grade, descrição, etiquetas, origem e link de onde veio. Usar num projeto liga o arquivo (como a música); a
// limpeza do projeto apaga só a ligação. Os links para a tela usam o id fixo abaixo, assinado como um projeto.
const PASTA_DO_BROLL = join(DADOS, "biblioteca", "broll");
const ARQ_DO_BROLL = join(DADOS, "biblioteca", "broll.json");
const ID_DO_BROLL = "biblioteca-broll";
export const ORIGENS_DO_BROLL = ["youtube", "instagram", "tiktok", "vimeo", "ia", "proprio", "dnos", "outro"];
const BROLL_MAX = 30;
const lerBroll = () => lerJson(ARQ_DO_BROLL, []);
const gravarBroll = (lista) => { mkdirSync(PASTA_DO_BROLL, { recursive: true }); writeFileSync(ARQ_DO_BROLL, JSON.stringify(lista, null, 1)); };
const minusculaSemAcento = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const etiquetasDe = (x) => [...new Set((Array.isArray(x) ? x : String(x || "").split(/[,;|]/)).map((e) => String(e).trim().toLowerCase()).filter(Boolean))].slice(0, 15).map((e) => e.slice(0, 40));
function origemDoLink(url) {
  const h = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
  if (/youtube\.com$|youtu\.be$/.test(h)) return "youtube";
  if (/instagram\.com$/.test(h)) return "instagram";
  if (/tiktok\.com$/.test(h)) return "tiktok";
  if (/vimeo\.com$/.test(h)) return "vimeo";
  if (/higgsfield|googleusercontent|veo/.test(h)) return "ia";
  return "outro";
}
const comLinks = (b, ass) => ({ ...b, video_url: `${ass}/broll/${b.arquivo}`, miniatura_url: `${ass}/broll/${b.miniatura}`, previa_url: `${ass}/broll/${b.previa}` });
/** Corta, padroniza e guarda um trecho; arq é apagado (é sempre uma cópia temporária). */
async function guardarBroll(arq, { de, ate, descricao, etiquetas, origem, fonte, licenca, por }) {
  const texto = String(descricao || "").trim();
  if (texto.length < 8) throw Error("descreva o trecho numa frase (o que aparece, o clima, o lugar): é por ela que a busca acha");
  const info = await sondar(arq);
  if (info.tipo !== "video") throw Error("o b-roll só aceita vídeo (mp4, mov, webm)");
  const ini = Math.max(0, Number(de) || 0);
  const fim = Math.min(info.duracao || 0, Number(ate) > ini ? Number(ate) : info.duracao || 0);
  const dur = Math.min(BROLL_MAX, fim - ini);
  if (!(dur >= 0.5)) throw Error(`trecho curto demais ou fora do vídeo (o vídeo tem ${(info.duracao || 0).toFixed(1)} s)`);
  mkdirSync(PASTA_DO_BROLL, { recursive: true });
  const id = `br-${randomUUID().slice(0, 8)}`;
  const arquivo = `${id}.mp4`, miniatura = `${id}.jpg`, previa = `${id}-p.mp4`;
  const destino = join(PASTA_DO_BROLL, arquivo);
  try {
    await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(ini), "-i", arq, "-t", String(dur), "-an",
      "-vf", "scale='if(gte(iw,ih),min(iw,1920),-2)':'if(gte(iw,ih),-2,min(ih,1920))',fps=fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
      "-pix_fmt", "yuv420p", "-movflags", "+faststart", destino], { tempoMax: 10 * 60_000 });
    await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(Math.min(1, dur / 2)), "-i", destino, "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", join(PASTA_DO_BROLL, miniatura)], { tempoMax: 60_000 });
    await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", destino, "-t", String(Math.min(dur, 6)), "-an", "-vf", "scale=360:-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "32",
      "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(PASTA_DO_BROLL, previa)], { tempoMax: 3 * 60_000 });
  } catch (e) { for (const f of [arquivo, miniatura, previa]) rmSync(join(PASTA_DO_BROLL, f), { force: true }); throw e; }
  finally { rmSync(arq, { force: true }); }
  const fim2 = await sondar(destino);
  const w = fim2.largura || 0, h = fim2.altura || 0;
  const orig = ORIGENS_DO_BROLL.includes(origem) ? origem : fonte ? origemDoLink(fonte) : "proprio";
  const item = { id, arquivo, miniatura, previa, descricao: texto.slice(0, 300), etiquetas: etiquetasDe(etiquetas), origem: orig,
    fonte: /^https?:\/\//.test(String(fonte || "")) ? String(fonte).slice(0, 400) : "", licenca: String(licenca || "").slice(0, 120),
    duracao: Math.round(fim2.duracao * 10) / 10, largura: w, altura: h, orientacao: h > w * 1.15 ? "vertical" : w > h * 1.15 ? "horizontal" : "quadrado",
    por: String(por || "").slice(0, 40), quando: new Date().toISOString() };
  gravarBroll([...lerBroll(), item]);
  return item;
}
/** Busca por palavras na descrição e nas etiquetas (etiqueta vale mais); sem busca, os mais novos. */
function buscarBroll({ busca, origem, orientacao, duracao_min } = {}) {
  const termos = minusculaSemAcento(busca).split(/[^a-z0-9]+/).filter((t) => t.length > 1);
  const min = Number(duracao_min) || 0;
  return lerBroll()
    .filter((b) => (!origem || b.origem === origem) && (!orientacao || b.orientacao === orientacao) && b.duracao >= min)
    .map((b) => {
      const d = minusculaSemAcento(b.descricao), e = b.etiquetas.map(minusculaSemAcento);
      const pontos = termos.reduce((n, t) => n + (e.some((x) => x.includes(t)) ? 2 : 0) + (d.includes(t) ? 1 : 0), 0);
      return { b, pontos };
    })
    .filter((x) => !termos.length || x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || b.b.quando.localeCompare(a.b.quando))
    .map((x) => x.b);
}
/** Baixa (link) ou copia (mídia do projeto, caixa de entrada) o vídeo de origem para um arquivo temporário. */
async function origemDoBroll(c) {
  mkdirSync(PASTA_DO_BROLL, { recursive: true });
  const tmpDir = join(PASTA_DO_BROLL, `.trazendo-${randomUUID().slice(0, 6)}`);
  mkdirSync(tmpDir, { recursive: true });
  const solto = join(PASTA_DO_BROLL, `.orig-${randomUUID().slice(0, 6)}`);
  try {
    if (c.projeto && c.midia) {
      const m = lerP(c.projeto).midias.find((x) => x.id === c.midia);
      if (!m) throw Error(`mídia ${c.midia} não está no projeto (ids em ler)`);
      const arq = join(pasta(c.projeto), "midias", m.arquivo);
      copyFileSync(arq, solto + extname(arq)); return { arq: solto + extname(arq), de: c.de, ate: c.ate, fonte: c.fonte || "" };
    }
    if (c.caminho) {
      // da caixa de entrada: copia e só apaga de lá depois de guardado (um erro não perde o arquivo do agente)
      if (!existsSync(c.caminho)) throw Error(`não consigo ler ${c.caminho}: copie o vídeo para a caixa de entrada do dn.estudio (${ENTRADA}/) e mande esse caminho`);
      copyFileSync(c.caminho, solto + extname(c.caminho)); return { arq: solto + extname(c.caminho), de: c.de, ate: c.ate, daEntrada: dirname(resolve(c.caminho)) === ENTRADA ? c.caminho : null };
    }
    const url = String(c.url || "");
    if (!/^https?:\/\//.test(url)) throw Error("diga de onde vem o trecho: projeto + midia (de/ate em segundos da mídia), url, ou caminho na caixa de entrada");
    const origem = origemDoLink(url);
    if (/\.(mp4|mov|m4v|webm)(\?|$)/i.test(url) || /drive\.google\.com/.test(url)) { // arquivo direto (Higgsfield, Drive, link de .mp4)
      const arq = await trazerMidia({ url, nome: "trecho.mp4" }, tmpDir); renameSync(arq, solto + extname(arq)); return { arq: solto + extname(arq), de: c.de, ate: c.ate, fonte: url, origem };
    }
    // página de vídeo (YouTube, Instagram, TikTok, Vimeo…): o yt-dlp baixa só o trecho pedido
    const ini = Math.max(0, Number(c.de) || 0), fim = Number(c.ate) > ini ? Math.min(Number(c.ate), ini + BROLL_MAX) : ini + BROLL_MAX;
    const args = ["-q", "--no-warnings", "--no-playlist", "-f", "bv*[height<=1080][ext=mp4]/bv*[height<=1080]/b[height<=1080]/b",
      "--download-sections", `*${ini}-${fim}`, "--force-keyframes-at-cuts", "-o", join(tmpDir, "trecho.%(ext)s"), url];
    try { await rodar("yt-dlp", args, { tempoMax: 4 * 60_000 }); }
    catch (e) {
      const msg = String(e?.message || e);
      if (/not a bot|Sign in to confirm/i.test(msg)) throw Error("o YouTube bloqueou o download a partir do servidor (pede para confirmar que não é robô). Peça à pessoa o arquivo do vídeo, ou baixe pelo computador dela e mande pela caixa de entrada.");
      throw Error(`não consegui baixar o trecho desse link: ${msg.split("\n").filter(Boolean).pop()?.slice(0, 200)}`);
    }
    const achado = readdirSync(tmpDir).find((f) => f.startsWith("trecho."));
    if (!achado) throw Error("o link não entregou vídeo");
    renameSync(join(tmpDir, achado), solto + extname(achado));
    return { arq: solto + extname(achado), de: 0, ate: fim - ini, fonte: url, origem };
  } finally { rmSync(tmpDir, { recursive: true, force: true }); }
}
async function acaoBrollGuardar(c, autor) {
  if (String(c.descricao || "").trim().length < 8) throw Error("descreva o trecho numa frase em descricao (o que aparece, o clima, o lugar): é por ela que a busca acha");
  const o = await origemDoBroll(c);
  try {
    const item = await guardarBroll(o.arq, { de: o.de, ate: o.ate, descricao: c.descricao, etiquetas: c.etiquetas, origem: c.origem || o.origem,
      fonte: o.fonte || c.fonte, licenca: c.licenca, por: autor });
    if (o.daEntrada) { try { rmSync(o.daEntrada, { force: true }); } catch { /* dono é outro: fica */ } }
    return { broll: { id: item.id, descricao: item.descricao, etiquetas: item.etiquetas, duracao: item.duracao, orientacao: item.orientacao, origem: item.origem },
      proximo: "guardado na biblioteca de b-roll (aparece no menu B-roll do dn.estudio). Para usar num vídeo: acao broll_usar com projeto e broll (id)." };
  } finally { rmSync(o.arq, { force: true }); }
}
/** Liga o trecho no projeto (mídia de vídeo; reaproveita se já está) e devolve o id da mídia. */
async function acaoBrollUsar(c, autor) {
  const item = lerBroll().find((b) => b.id === c.broll);
  if (!item) throw Error(`trecho ${c.broll} não está na biblioteca de b-roll (busque com acao broll)`);
  const p = lerP(c.projeto);
  const origem = `broll:${item.id}`;
  const ja = p.midias.find((m) => m.origem === origem);
  if (ja) return { midia: ja.id, ja_estava: true, proximo: `use a mídia ${ja.id} com operar → por_apoio (ancora, deslocamento, de/ate da mídia) ou efeito video` };
  const destino = join(pasta(c.projeto), "midias", nomeLivre(c.projeto, `broll-${item.id.slice(3)}.mp4`));
  try { linkSync(join(PASTA_DO_BROLL, item.arquivo), destino); } catch { copyFileSync(join(PASTA_DO_BROLL, item.arquivo), destino); }
  const m = await registrarMidia(c.projeto, destino, item.descricao.slice(0, 60), autor, origem);
  return { midia: m.id, duracao: item.duracao, proximo: `use a mídia ${m.id} com operar → por_apoio (ancora = pedaço, deslocamento, de/ate da mídia) ou efeito video` };
}
function acaoBrollEditar(c) {
  const lista = lerBroll(), b = lista.find((x) => x.id === c.broll);
  if (!b) throw Error("trecho não encontrado");
  if (typeof c.descricao === "string" && c.descricao.trim().length >= 8) b.descricao = c.descricao.trim().slice(0, 300);
  if (c.etiquetas !== undefined && c.etiquetas !== "") b.etiquetas = etiquetasDe(c.etiquetas);
  if (ORIGENS_DO_BROLL.includes(c.origem)) b.origem = c.origem;
  gravarBroll(lista);
  return { broll: b };
}
function acaoBrollApagar(c) {
  if (!c.pela_tela) throw Error("apagar trecho da biblioteca só pela tela do dn.estudio");
  const lista = lerBroll(), b = lista.find((x) => x.id === c.broll);
  if (!b) throw Error("trecho não encontrado");
  for (const f of [b.arquivo, b.miniatura, b.previa]) rmSync(join(PASTA_DO_BROLL, f), { force: true }); // nos projetos fica a ligação (o arquivo segue lá)
  gravarBroll(lista.filter((x) => x.id !== b.id));
  return { apagado: b.id };
}
// ---------- efeitos sonoros (06/10): sintetizados uma vez (lib/video/sons.ts) e guardados; no projeto viram mídia de áudio
const PASTA_DOS_EFEITOS = join(DADOS, "biblioteca", "efeitos");
const versaoDoSom = (s) => createHash("sha1").update(`${s.expressao}|${s.filtro}|${s.duracao}`).digest("hex").slice(0, 8);
async function arquivoDoSom(id) {
  const s = SONS_DE_EFEITO[id];
  if (!s) throw Error(`efeito sonoro ${id} não existe (lista em catalogo: efeitos_sonoros)`);
  // gravado (biblioteca Kenney, CC0, 07/10): o arquivo já vem pronto junto com o serviço
  if (s.arquivo) { const arq = join(AQUI, "sons", s.arquivo); if (!existsSync(arq)) throw Error(`arquivo do som ${id} não está no serviço`); return arq; }
  mkdirSync(PASTA_DOS_EFEITOS, { recursive: true });
  const arq = join(PASTA_DOS_EFEITOS, `${id}-${versaoDoSom(s)}.m4a`);
  if (!existsSync(arq)) { const tmp = `${arq}.tmp.m4a`; await rodar("ffmpeg", argumentosDoSom(s, tmp), { tempoMax: 60_000 }); renameSync(tmp, arq); }
  return arq;
}
/** Liga o efeito sonoro no projeto (uma mídia por som) e devolve o id da mídia. */
async function somNoProjeto(projeto, id, autor) {
  const arq = await arquivoDoSom(id), nome = `sfx-${basename(arq)}`;
  const ja = lerP(projeto).midias.find((m) => m.arquivo === nome);
  if (ja) return ja.id;
  const destino = join(pasta(projeto), "midias", nome);
  if (!existsSync(destino)) { try { linkSync(arq, destino); } catch { copyFileSync(arq, destino); } }
  return (await registrarMidia(projeto, destino, `Efeito sonoro · ${SONS_DE_EFEITO[id].nome}`, autor, `som:${id}`)).id;
}
/** Operação por_som de um efeito sonoro no segundo t do vídeo final. */
function opDoSom(linha, midia, id, t, volume, auto) {
  const p = linha.pedacos.find((x) => t >= x.inicio && t < x.fim) ?? linha.pedacos[linha.pedacos.length - 1];
  if (!p) throw Error("o projeto ainda não tem trechos na linha do tempo");
  return { tipo: "por_som", ancora: p.id, deslocamento: Math.max(0, +(t - p.inicio).toFixed(3)), midia, de: 0, ate: SONS_DE_EFEITO[id].duracao,
    volume: Math.max(0.02, Math.min(2, Number(volume) || SONS_DE_EFEITO[id].volume)), ...(auto ? { auto: true } : {}) };
}
async function acaoSom(c, autor) {
  // 19/11: vários sons numa chamada só (eram 7 chamadas para 7 sons no vídeo do experimento)
  const varios = (Array.isArray(c.sons) ? c.sons : []).filter((x) => x && x.som);
  if (varios.length) {
    if (varios.length > 20) throw Error("no máximo 20 sons por chamada");
    for (const x of varios) if (!SONS_DE_EFEITO[String(x.som)]) throw Error(`efeito sonoro "${x.som}" não existe; use um destes: ${Object.keys(SONS_DE_EFEITO).join(", ")}`);
    const midias = new Map();
    for (const x of varios) { const s = String(x.som); if (!midias.has(s)) midias.set(s, await somNoProjeto(c.projeto, s, autor)); }
    let p = lerP(c.projeto);
    const feito = [], criados = [];
    for (const x of varios) {
      const s = String(x.som), [r] = aplicarVarias(p, [opDoSom(linhaDoTempo(p), midias.get(s), s, Math.max(0, Number(x.tempo) || 0), x.volume, false)], autor);
      p = r.projeto; feito.push(r.passo.resumo); criados.push(r.criado);
    }
    gravarP(p);
    return { ...resumoDoProjeto(p), feito, sons: criados };
  }
  const id = String(c.som || "");
  if (!SONS_DE_EFEITO[id]) throw Error(`efeito sonoro "${id}" não existe; use um destes: ${Object.keys(SONS_DE_EFEITO).join(", ")}`);
  const midia = await somNoProjeto(c.projeto, id, autor);
  // trocar (07/10): o som que já está na linha vira outro, no mesmo lugar e volume
  if (c.trocar) {
    const [r] = aplicarVarias(lerP(c.projeto), [{ tipo: "ajustar_som", id: String(c.trocar), midia, de: 0, ate: SONS_DE_EFEITO[id].duracao }], autor);
    gravarP(r.projeto);
    return { ...resumoDoProjeto(r.projeto), feito: [`trocou o som por ${SONS_DE_EFEITO[id].nome.toLowerCase()}`], som: String(c.trocar) };
  }
  const p = lerP(c.projeto), t = Math.max(0, Number(c.tempo) || 0);
  const [r] = aplicarVarias(p, [opDoSom(linhaDoTempo(p), midia, id, t, c.volume, false)], autor);
  gravarP(r.projeto);
  return { ...resumoDoProjeto(r.projeto), feito: [r.passo.resumo], som: r.criado };
}
// ---------- ouvido (passo 4, 16/10): o volume da voz em volta de cada instante e as batidas da música, para os sons
// automáticos entrarem na medida da fala e não baterem por cima da música (sons.ts, sonsAutomaticos com ouvido)
const curvasDeSom = new Map();
/** Volume (dB RMS) de um arquivo a cada `passo` segundos, guardado enquanto o arquivo não muda. */
async function curvaDb(arq, passo) {
  const mtime = statSync(arq).mtimeMs, chave = `${arq}|${passo}`, c = curvasDeSom.get(chave);
  if (c && c.mtime === mtime) return c;
  const partes = [];
  await new Promise((ok, falhou) => {
    const f = spawn("ffmpeg", ["-v", "error", "-i", arq, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { stdio: ["ignore", "pipe", "ignore"] });
    f.stdout.on("data", (d) => partes.push(d));
    f.on("error", falhou); f.on("close", ok);
  });
  const buf = Buffer.concat(partes), s = new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2));
  const n = Math.max(1, Math.round(8000 * passo)), q = Math.floor(s.length / n), db = new Float32Array(q);
  for (let i = 0; i < q; i++) { let soma = 0; for (let j = i * n; j < (i + 1) * n; j++) soma += (s[j] / 32768) ** 2; db[i] = 10 * Math.log10(soma / n + 1e-10); }
  const out = { mtime, passo, db };
  curvasDeSom.set(chave, out);
  if (curvasDeSom.size > 40) curvasDeSom.delete(curvasDeSom.keys().next().value);
  return out;
}
/** Nível médio (dB) da curva entre os segundos a e b. */
function nivelEntre(c, a, b) {
  const i0 = Math.max(0, Math.floor(a / c.passo)), i1 = Math.min(c.db.length, Math.ceil(b / c.passo));
  if (i1 <= i0) return null;
  let soma = 0;
  for (let i = i0; i < i1; i++) soma += 10 ** (c.db[i] / 10);
  return 10 * Math.log10(soma / (i1 - i0));
}
async function ouvidoDoProjeto(p) {
  const linha = linhaDoTempo(p), midias = new Map(p.midias.map((m) => [m.id, m])), curvas = new Map();
  for (const ped of linha.pedacos) {
    const m = midias.get(ped.midia);
    if (!m || curvas.has(m.id) || !["video", "audio"].includes(m.tipo)) continue;
    const arq = join(pasta(p.id), "midias", m.arquivo);
    if (existsSync(arq)) curvas.set(m.id, await curvaDb(arq, 0.05));
  }
  const voz = (t) => {
    const ped = linha.pedacos.find((x) => t >= x.inicio && t < x.fim);
    const c = ped && (ped.volume ?? 1) > 0 ? curvas.get(ped.midia) : null;
    if (!c) return null;
    const mt = midiaEm(ped, t);
    return nivelEntre(c, mt - 0.25, mt + 0.25);
  };
  const amostras = [];
  for (let t = 0; t < linha.duracao; t += 0.25) { const v = voz(t); if (v !== null && v > -45) amostras.push(v); }
  amostras.sort((a, b) => a - b);
  const vozTipica = amostras.length >= 8 ? amostras[Math.floor(amostras.length / 2)] : null;
  // batidas da música: o volume salta 6 dB acima do que vinha (mediana dos 0,1 s antes) e passa de -30 dB
  const mus = p.conteudo.musica, mm = mus && mus.volume > 0 ? midias.get(mus.midia) : null;
  const batidas = [];
  let durMus = 0;
  if (mm && existsSync(join(pasta(p.id), "midias", mm.arquivo))) {
    const c = await curvaDb(join(pasta(p.id), "midias", mm.arquivo), 0.02);
    durMus = c.db.length * c.passo;
    for (let i = 5; i < c.db.length; i++) {
      const antes = Array.from(c.db.slice(i - 5, i)).sort((a, b) => a - b)[2];
      const t = i * c.passo;
      if (c.db[i] > -30 && c.db[i] - antes >= 6 && (!batidas.length || t - batidas[batidas.length - 1] >= 0.1)) batidas.push(t);
    }
  }
  const batida = (t) => {
    if (!batidas.length) return false;
    const mt = durMus > 0 ? (mus.de + t) % durMus : mus.de + t;
    return batidas.some((b) => Math.abs(b - mt) <= 0.08);
  };
  // as batidas no tempo do vídeo final (29/10, etapa 2 do motion de marca): a música começa no segundo mus.de e
  // repete quando acaba; o andamento sai da mediana do intervalo entre batidas
  const noVideo = [];
  if (mus && batidas.length) for (const b of batidas) for (let k = 0; k < 50; k++) {
    const t = b - (mus.de || 0) + k * (durMus || Infinity);
    if (t > linha.duracao || !Number.isFinite(t)) break;
    if (t >= 0) noVideo.push(Math.round(t * 100) / 100);
  }
  noVideo.sort((x, y) => x - y);
  const intervalos = noVideo.slice(1).map((t, i) => t - noVideo[i]).filter((d) => d >= 0.25 && d <= 1.2).sort((x, y) => x - y);
  const bpm = intervalos.length >= 4 ? Math.round(60 / intervalos[Math.floor(intervalos.length / 2)]) : null;
  return { voz, vozTipica, batida, batidas: batidas.length, lista: noVideo, bpm };
}

/** "batidas" (29/10): em que segundos do vídeo a música bate e o andamento, para a cena colar as viradas no ritmo. */
async function acaoBatidas(c) {
  const p = lerP(c.projeto);
  if (!p.conteudo.musica) return { ok: false, erro: "o projeto ainda não tem música: escolha com usar_musica e peça as batidas de novo" };
  const o = await ouvidoDoProjeto(p);
  const fortes = o.lista.filter((t, i, l) => !i || t - l[i - 1] >= 0.2);
  return { projeto: p.id, bpm: o.bpm, compasso_s: o.bpm ? Math.round(60 / o.bpm * 4 * 100) / 100 : null, batidas: fortes.slice(0, 200),
    proximo: "Cole os momentos fortes nas batidas: o golpe, cada mergulho e a entrada da frase num destes segundos (em tempo do vídeo final; dentro da cena, subtraia o início dela). Uma virada a cada 1 ou 2 compassos." };
}

async function acaoSonsAutomaticos(c, autor) {
  let p = lerP(c.projeto);
  // refaz do zero: os automáticos de antes saem (os que a pessoa pôs à mão ficam)
  if (p.conteudo.sons.some((x) => x.auto)) { const [r0] = aplicarVarias(p, [{ tipo: "tirar_sons_automaticos" }], autor); p = r0.projeto; gravarP(p); }
  // passo 4: com o ouvido, o volume segue a voz e o impacto não cai em cima da batida da música
  let ouvido;
  try { ouvido = await ouvidoDoProjeto(p); } catch (e) { console.error(`[sons] ouvido de ${p.id}: ${e.message}`); }
  const semOuvido = ouvido ? sonsAutomaticos(linhaDoTempo(p)).length : 0;
  const lista = sonsAutomaticos(linhaDoTempo(p), ouvido);
  const pulados = Math.max(0, semOuvido - lista.length);
  if (!lista.length) return { ...resumoDoProjeto(p), feito: [], aviso: "nenhum lugar pede som ainda: ponha efeitos ou transições e chame de novo" };
  const midias = {};
  for (const id of new Set(lista.map((x) => x.som))) midias[id] = await somNoProjeto(c.projeto, id, autor);
  p = lerP(c.projeto);
  const linha = linhaDoTempo(p);
  const r = aplicarVarias(p, lista.map((x) => opDoSom(linha, midias[x.som], x.som, x.t, x.volume, true)), autor);
  gravarP(r[r.length - 1].projeto);
  return { ...resumoDoProjeto(r[r.length - 1].projeto), feito: [`pôs ${lista.length} efeitos sonoros automáticos${ouvido?.vozTipica != null ? " na medida da voz" : ""}${pulados ? ` (${pulados} impacto${pulados > 1 ? "s" : ""} fora: a música já bate ali)` : ""}`],
    sons: lista.map((x) => `${x.t.toFixed(2)} s · ${x.som} · vol ${x.volume} · ${x.motivo}`) };
}
/** Estilo de edição (06/10): o pacote inteiro num passo. Os efeitos sonoros que ele vai pedir são ligados no
    projeto antes (um rascunho diz quais), para a operação achar as mídias. */
async function acaoEstiloDeEdicao(c, autor) {
  const estilo = String(c.estilo || "");
  if (estilo !== "livre" && !ESTILOS_DE_EDICAO[estilo]) throw Error(`estilo de edição "${estilo}" não existe; use um destes: ${Object.keys(ESTILOS_DE_EDICAO).join(", ")} ou livre`);
  let p = lerP(c.projeto);
  if (ESTILOS_DE_EDICAO[estilo]?.sons && p.conteudo.pedacos.length) {
    const [rascunho] = aplicarVarias(p, [{ tipo: "estilo_de_edicao", estilo }], autor);
    for (const id of new Set(sonsAutomaticos(linhaDoTempo(rascunho.projeto)).map((x) => x.som))) await somNoProjeto(c.projeto, id, autor);
    p = lerP(c.projeto);
  }
  const [r] = aplicarVarias(p, [{ tipo: "estilo_de_edicao", estilo }], autor);
  gravarP(r.projeto);
  // passo 4 (16/10): os sons do estilo são refeitos com o ouvido (volume na medida da voz, fora das batidas da música)
  if (ESTILOS_DE_EDICAO[estilo]?.sons && r.projeto.conteudo.sons.some((x) => x.auto)) {
    try { await acaoSonsAutomaticos({ projeto: c.projeto }, autor); } catch (e) { console.error(`[estilo] sons com ouvido: ${e.message}`); }
  }
  // 07/10 (Viral): a abertura cromada passa atrás da cabeça; o fundo é tirado já, só no trecho dela (~1 min de fila).
  // Enquanto não fica pronto, as letras aparecem inteiras por cima (o motor e a prévia caem nisso sozinhos).
  let recorte = false;
  if (ESTILOS_DE_EDICAO[estilo]?.cenas.abertura) {
    for (const m of r.projeto.midias.filter((x) => x.tipo === "video")) {
      try { if (trechosUsados(r.projeto.id, m.arquivo).length && pedirRecorte(r.projeto.id, m.arquivo).estado !== "pronto") recorte = true; }
      catch (e) { console.error(`[estilo] recorte de ${m.arquivo}: ${e.message}`); }
    }
  }
  const aviso = !p.conteudo.pedacos.length ? "ainda sem montagem: ficaram a legenda, a cor e o ritmo de corte; aplique de novo depois de montar para entrarem zooms, cenas e sons"
    : recorte ? "tirando o fundo do começo para as letras da abertura passarem atrás da cabeça (alguns minutos); até lá elas aparecem por cima" : undefined;
  return { ...resumoDoProjeto(lerP(c.projeto)), feito: [r.passo.resumo], ...(aviso ? { aviso } : {}) };
}
function acaoTirarSonsAutomaticos(c, autor) {
  const [r] = aplicarVarias(lerP(c.projeto), [{ tipo: "tirar_sons_automaticos" }], autor);
  gravarP(r.projeto);
  return { ...resumoDoProjeto(r.projeto), feito: [r.passo.resumo] };
}

// ---------- ver (03/10): o agente "olha" um vídeo — quadros espaçados numa folha só, devolvida como imagem
/** Segundos (da mídia) em que a imagem muda de verdade, a 4 quadros por segundo; mudanças a menos de 1 s se juntam. */
async function mudancasDaTela(arq, de, ate) {
  const saida = await new Promise((ok) => {
    const f = spawn("ffmpeg", ["-hide_banner", "-nostats", "-ss", String(de), "-t", String(Math.max(0.5, ate - de)), "-i", arq,
      "-vf", "fps=4,scale=360:-2,select='gt(scene,0.003)',metadata=print:key=lavfi.scene_score", "-an", "-f", "null", "-"]);
    let err = ""; f.stderr.on("data", (d) => { err += d; if (err.length > 4e6) err = err.slice(-2e6); });
    f.on("close", () => ok(err)); f.on("error", () => ok(""));
  });
  const lista = [];
  let t = null;
  for (const linha of saida.split("\n")) {
    const pt = linha.match(/pts_time:([\d.]+)/); if (pt) { t = Number(pt[1]); continue; }
    const sc = linha.match(/scene_score=([\d.]+)/);
    if (sc && t !== null) { const s = Number(sc[1]); const ultima = lista[lista.length - 1];
      if (ultima && t + de - ultima.segundo < 1) { if (s > ultima.forca) ultima.forca = +s.toFixed(3); } else lista.push({ segundo: +(t + de).toFixed(1), forca: +s.toFixed(3) }); t = null; }
  }
  return lista.slice(0, 60);
}
/** Onde a tela mudou (29/11): compara o quadro de antes com o de depois da mudança e devolve a caixa do que mudou
    (a mensagem nova, o aviso, o botão), com folga, em frações da gravação — pronta para virar área da câmera. */
async function areaDaMudanca(arq, t) {
  const [a, b] = await Promise.all([quadroCinza(arq, Math.max(0, t - 0.35), 480), quadroCinza(arq, t + 0.8, 480)]);
  if (a.h !== b.h) return null;
  let x0 = a.w, y0 = a.h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < a.h; y += 2) for (let x = 0; x < a.w; x += 2) {
    if (Math.abs(a.px[y * a.w + x] - b.px[y * a.w + x]) > 28) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (n < 6) return null;
  const r3 = (v) => Math.round(v * 1000) / 1000, folga = 0.03;
  const area = { x0: Math.max(0, x0 / a.w - folga), y0: Math.max(0, y0 / a.h - folga), x1: Math.min(1, (x1 + 1) / a.w + folga), y1: Math.min(1, (y1 + 1) / a.h + folga) };
  return `${r3(area.x0)} ${r3(area.y0)} ${r3(area.x1)} ${r3(area.y1)}`;
}

async function acaoVer(c) {
  const p = lerP(c.projeto);
  const m = p.midias.find((x) => x.id === c.midia);
  if (!m) throw Error(`mídia ${c.midia} não existe neste projeto (veja a lista em ler)`);
  const arqOriginal = join(pasta(p.id), "midias", m.arquivo), arq = existsSync(proxyDe(p.id, m.arquivo)) ? proxyDe(p.id, m.arquivo) : arqOriginal;
  // grade (29/11, vídeo de produto): quadros maiores com linhas a cada 10% e as frações escritas na borda, para escolher
  // as áreas da câmera da tela de produto ("x0 y0 x1 y1" em frações da gravação) sem chutar
  const grade = c.grade === true || c.grade === "sim";
  const n = Math.max(1, Math.min(grade ? 4 : 12, Math.round(Number(c.quadros) || (grade ? 2 : 6))));
  const de = Math.max(0, Number(c.de) || 0), ate = Math.min(m.duracao || 0, Number(c.ate) > de ? Number(c.ate) : (m.duracao || 0));
  // mudanças (29/11, vídeo de produto): em que segundos a tela muda (mensagem chegando, clique, tela nova). A Cora
  // pegava o trecho com a conversa já pronta; com a lista ela monta a tela com a coisa acontecendo.
  const mudancas = c.mudancas === true || c.mudancas === "sim" ? (m.tipo === "video" ? await mudancasDaTela(arq, de, ate) : []) : null;
  // onde cada mudança aconteceu (as 20 primeiras): a câmera vai para lá, não para a tela inteira
  if (mudancas?.length) for (const x of mudancas.slice(0, 20)) { try { const area = await areaDaMudanca(arq, x.segundo); if (area) x.area = area; } catch { /* sem área */ } }
  const tempos = m.tipo === "imagem" ? [0]
    : mudancas?.length ? mudancas.slice(0, n).map((x) => +Math.min(ate, x.segundo + 0.6).toFixed(2))
    : Array.from({ length: n }, (_, i) => +(de + ((ate - de) * (i + 0.5)) / n).toFixed(2));
  const tmp = join(pasta(p.id), `.ver-${randomUUID().slice(0, 6)}`);
  mkdirSync(tmp, { recursive: true });
  try {
    for (const [i, t] of tempos.entries()) {
      const saida = join(tmp, `q${String(i).padStart(2, "0")}.jpg`);
      const quadro = (vf) => rodar("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-i", arq, "-frames:v", "1", "-vf", vf, saida], { tempoMax: 60_000 });
      // com o segundo escrito no quadro; ffmpeg sem drawtext: sem o número (a ordem vem na resposta)
      if (grade) {
        const marcas = [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((k) => [
          `drawtext=text='.${k}':x=w*${(k / 10).toFixed(1)}+3:y=3:fontsize=14:fontcolor=white:box=1:boxcolor=red@0.75:boxborderw=2`,
          `drawtext=text='.${k}':x=3:y=h*${(k / 10).toFixed(1)}+3:fontsize=14:fontcolor=white:box=1:boxcolor=red@0.75:boxborderw=2`]).join(",");
        try { await quadro(`scale=900:-2,drawgrid=w=iw/10:h=ih/10:t=1:c=red@0.55,${marcas},drawtext=text='${t.toFixed(1)}s':x=w-tw-8:y=h-th-8:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=4`); }
        catch { await quadro("scale=900:-2,drawgrid=w=iw/10:h=ih/10:t=1:c=red@0.55"); }
        continue;
      }
      try { await quadro(`scale=260:-2,drawtext=text='${t.toFixed(1)}s':x=6:y=6:fontsize=17:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4`); }
      catch { await quadro("scale=260:-2"); }
    }
    const colunas = grade ? 1 : tempos.length <= 4 ? tempos.length : tempos.length <= 6 ? 3 : 4;
    const linhas = Math.ceil(tempos.length / colunas);
    const folha = join(pasta(p.id), "saidas", `ver-${m.id}-${Date.now().toString(36)}.jpg`);
    await rodar("ffmpeg", ["-v", "error", "-y", "-framerate", "1", "-i", join(tmp, "q%02d.jpg"), "-vf", `tile=${colunas}x${linhas}:padding=6:color=black`, "-frames:v", "1", "-q:v", "6", folha], { tempoMax: 60_000 });
    const nome = basename(folha);
    return { midia: m.id, nome: m.nome ?? m.arquivo, quadros: tempos.map((t) => ({ segundo_na_midia: t })),
      ...(mudancas ? { mudancas, sobre_as_mudancas: "Segundos da gravação em que a tela muda (forca maior = mudança maior: tela nova, mensagem chegando; pequena = digitação, clique). Os quadros acima são logo depois de cada mudança. Monte a tela de produto com trechos que mostram isso acontecendo: comece um pouco antes da mudança, deixe a mudança a 1× e acelere só a espera entre elas. `area` = onde a tela mudou (x0 y0 x1 y1): a câmera vai para ali naquele segundo (com um pouco do que veio antes, para dar contexto), nunca para a tela inteira." } : {}), leitura: grade ? "um quadro por linha, de cima para baixo; linhas vermelhas a cada 10% (frações .1 a .9 na borda de cima = x, na da esquerda = y); o segundo está no canto de baixo. Área da câmera = x0 y0 x1 y1 nessas frações" : "esquerda→direita, de cima para baixo; o segundo está no canto de cada quadro",
      imagem: `${base(p.id)}/saidas/${nome}`, _imagem_b64: readFileSync(folha).toString("base64") };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- olhar a edição (18/11): fotos do vídeo EDITADO (imagem com a cor, legenda, efeitos e cenas) nos segundos
// escolhidos, na mesma chamada, sem fila e sem gerar vídeo. O "ver" só mostra a mídia bruta; para conferir um ajuste
// a Cora gerava amostra ou final e esperava (em 278 turnos de vídeo, 11 de 25 horas foram espera de render, e 30%
// dos turnos tinham 4 esperas ou mais). Cada foto é o motor de sempre numa janela de 2 quadros, em meia resolução e
// com um navegador só (2 a 3 s no Mac): o que sai na foto é o que sai no vídeo, porque é o mesmo código.
// Movimento, som e passagem entre trechos não aparecem em foto: a amostra continua existindo para isso.
const FOTOS_AO_MESMO_TEMPO = Math.max(1, Math.min(4, Number(process.env.DNOS_FOTOS_JUNTAS) || 3));
const PRAZO_DO_OLHAR = 45_000; // a chamada do agente espera até ~55 s: o que não ficou pronto volta em "faltaram"
// quanto a 1ª tentativa de cada foto espera antes de desistir (a 2ª espera 10 s a mais); ajustável sem trocar o código
const ESPERA_DA_FOTO = Math.max(1000, Number(process.env.DNOS_FOTO_ESPERA) || 15_000);
let fotosRodando = 0;
const esperaDasFotos = [];
const vagaDeFoto = () => new Promise((ok) => {
  const tentar = () => { if (fotosRodando < FOTOS_AO_MESMO_TEMPO) { fotosRodando++; ok(); } else esperaDasFotos.push(tentar); };
  tentar();
});
const soltarVagaDeFoto = () => { fotosRodando--; esperaDasFotos.shift()?.(); };

async function fotoDaEdicao(id, projetoArq, m, fps, destino, largura, ateQuando, trabalho, tempoMax = 30_000, comTexto = false) {
  const dir = pasta(id), video = `${trabalho}.mp4`;
  let medida = null;
  await vagaDeFoto();
  try {
    const resta = ateQuando - Date.now();
    if (resta < 4000) throw Error("não deu tempo");
    const saida = await rodar(process.execPath, [join(AQUI, "motor.mjs"), "--projeto", projetoArq, "--midias", join(dir, "midias"), "--recortes", join(dir, "recortes"), "--limpas", join(dir, "limpas"),
      "--saida", video, "--modo", "previa", "--de", String(m.t), "--ate", String(+(m.t + 2 / fps).toFixed(3)), "--fontes", FONTES, "--threads", "1", "--abas", "1", "--nice", "0", "--sem-som", "--trabalho", trabalho],
      { tempoMax: Math.min(tempoMax, resta), env: comTexto ? { DNOS_TEXTO_BRUTO: "1" } : { DNOS_SEM_RAIO_X: "1" } });
    if (comTexto) {
      // a medida do texto desta foto, com o segundo do vídeo (o motor conta do começo da janela)
      try { const j = JSON.parse(saida.trim().split("\n").filter((l) => !l.startsWith("PROGRESSO ")).pop()); const a = j.texto_bruto?.[0]; if (a) medida = { amostra: { ...a, t: m.t }, linhas: j.linhas_da_legenda !== false }; } catch { /* sem a medida, a foto vale do mesmo jeito */ }
    }
    const letra = largura >= 360 ? 20 : 15;
    const quadro = (vf) => rodar("ffmpeg", ["-v", "error", "-y", "-i", video, "-frames:v", "1", "-vf", vf, "-q:v", "5", destino], { tempoMax: 20_000 });
    try { await quadro(`scale=${largura}:-2,drawtext=text='${m.rotulo}':x=5:y=5:fontsize=${letra}:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=4`); }
    catch { await quadro(`scale=${largura}:-2`); }
    return medida;
  } finally { soltarVagaDeFoto(); rmSync(video, { force: true }); rmSync(trabalho, { recursive: true, force: true }); }
}

/** A medida do texto de várias fotos soltas, no formato que a conferência usa (19/11): letras e cores do vídeo, texto em
 *  cima da legenda, legenda em 3 linhas — antes de gerar qualquer vídeo. */
function textoDasFotos(medidas) {
  const boas = medidas.filter(Boolean);
  if (!boas.length) return null;
  return resumirTexto(boas.map((x) => x.amostra), 2, { fotos: true, linhasDaLegenda: boas.every((x) => x.linhas) });
}

async function acaoOlhar(c, autor) {
  const id = lerP(c.projeto).id, inicio = Date.now();
  // onde está o rosto (a legenda desvia dele) e o rastreio (efeito que segue a pessoa): medidos uma vez e guardados.
  // Só com a fila parada e vídeo curto por medir, para a foto não demorar nem disputar com um render.
  if (!ocupado) {
    try {
      const p0 = lerP(id), usados = new Set([...p0.conteudo.pedacos.map((x) => x.midia), ...p0.conteudo.apoios.map((x) => x.midia)]);
      const porMedir = p0.midias.filter((m) => m.tipo === "video" && usados.has(m.id) && !Array.isArray(m.rostos)).reduce((s, m) => s + (m.duracao || 0), 0);
      if (porMedir <= 180) { await garantirRostos(id, null); await garantirRastreio(id, null); }
    } catch { /* sem a medida, a foto sai sem o desvio do rosto */ }
  }
  const p = lerP(id);
  // com operacoes: a foto é de uma CÓPIA com essas mudanças (testar antes de gravar, ou comparar duas ideias)
  const ops = Array.isArray(c.operacoes) && c.operacoes.length ? prepararOperacoes(p, c.operacoes) : [];
  let pv = p;
  if (ops.length) { try { const r = aplicarVarias(p, ops, autor); pv = r[r.length - 1].projeto; } catch (e) { throw Error(`olhar com mudanças: ${e?.message ?? e}`); } }
  const linha = linhaDoTempo(pv);
  const tempos = Array.isArray(c.tempos) && c.tempos.length ? c.tempos : Number(c.tempo) > 0 ? [Number(c.tempo)] : [];
  const automatico = !tempos.length && !c.efeito && !(Number(c.ate) > Number(c.de || 0));
  const momentos = momentosParaOlhar(linha, { tempos, efeito: c.efeito, de: c.de, ate: c.ate, quadros: c.quadros });
  const e0 = estiloDoPedaco(pv, linha.pedacos[0]?.id ?? ""), cenaDe = new Map(pv.conteudo.pedacos.map((x) => [x.id, x.cena]));
  const blocos = montarBlocos(linha.legenda, presetEfetivo(e0.preset, e0.propriedades).legenda, (x) => cenaDe.get(x) ?? x);
  const dir = pasta(id), tmp = join(dir, `.olhar-${randomUUID().slice(0, 6)}`);
  mkdirSync(tmp, { recursive: true });
  mkdirSync(join(dir, "saidas"), { recursive: true });
  try {
    // a foto é de um retrato parado do projeto: quem mexer no meio não muda as fotos que faltam
    const projetoArq = join(tmp, "projeto.json");
    writeFileSync(projetoArq, JSON.stringify(pv));
    const fps = pv.saida.fps || 30, largura = larguraDaFoto(momentos.length, pv.saida.largura > pv.saida.altura);
    const ateQuando = inicio + PRAZO_DO_OLHAR;
    const feitas = await Promise.all(momentos.map(async (m, i) => {
      const destino = join(tmp, `q${String(i).padStart(2, "0")}.jpg`);
      let erro = null;
      // navegador que trava na partida (visto no Mac sob carga) é derrubado pelo tempo máximo: tenta mais uma vez
      for (let tentativa = 0; tentativa < 2; tentativa++) {
        // uma foto leva poucos segundos: a 1ª tentativa desiste cedo, a 2ª espera mais
        try { const medida = await fotoDaEdicao(id, projetoArq, m, fps, destino, largura, ateQuando, join(tmp, `t${i}-${tentativa}`), ESPERA_DA_FOTO + (tentativa ? 10_000 : 0), automatico); return { ...m, arq: destino, medida }; }
        catch (e) { erro = e; if (ateQuando - Date.now() < 8000) break; }
      }
      return { ...m, erro: String(erro?.message ?? erro).slice(0, 160) };
    }));
    const boas = feitas.filter((x) => x.arq && existsSync(x.arq)), faltaram = feitas.filter((x) => !boas.includes(x));
    if (!boas.length) throw Error(`não consegui fotografar a edição (${faltaram[0]?.erro ?? "sem resposta do motor"}). Tente de novo com menos fotos; se repetir, gere uma amostra curta.`);
    boas.forEach((x, k) => renameSync(x.arq, join(tmp, `f${String(k).padStart(2, "0")}.jpg`)));
    const nome = `olhar-${Date.now().toString(36)}.jpg`, folha = join(dir, "saidas", nome);
    if (boas.length === 1) copyFileSync(join(tmp, "f00.jpg"), folha);
    else {
      const colunas = boas.length <= 4 ? boas.length : boas.length <= 6 ? 3 : 4, linhas = Math.ceil(boas.length / colunas);
      await rodar("ffmpeg", ["-v", "error", "-y", "-framerate", "1", "-i", join(tmp, "f%02d.jpg"), "-vf", `tile=${colunas}x${linhas}:padding=6:color=black`, "-frames:v", "1", "-q:v", "5", folha], { tempoMax: 30_000 });
    }
    // as folhas de olhar são de trabalho: as de mais de 2 dias saem
    try { for (const f of readdirSync(join(dir, "saidas"))) if (/^olhar-.*\.jpg$/.test(f) && Date.now() - statSync(join(dir, "saidas", f)).mtimeMs > 2 * 86_400_000) rmSync(join(dir, "saidas", f), { force: true }); } catch { /* limpeza não derruba a foto */ }
    // no olhar geral (sem pedir segundos), vão junto os avisos que não dependem de render
    let avisos = [];
    // 19/11: com a medida do texto de cada foto (letras e cores do vídeo, texto em cima da legenda), que antes só saía no render
    if (automatico) { try { avisos = conferenciaAutomatica(linha, null, pv.briefing?.roteiro_visual ?? null, { ritmo: ritmoDoEstilo(pv.conteudo.estilo?.edicao), kit: kitDoProjeto(pv), texto: textoDasFotos(boas.map((x) => x.medida)), legenda: { preset: pv.conteudo.estilo?.preset } }).avisos; } catch { /* aviso é extra */ } }
    try { avisos = [...avisos, ...await telasPequenas(pv)]; } catch { /* aviso é extra */ }
    if (c.__so_avisos) return { avisos, _imagem_b64: readFileSync(folha).toString("base64"), fotos: boas.length, faltaram: faltaram.length };
    return { projeto: id, duracao_do_video: +linha.duracao.toFixed(1), segundos: +((Date.now() - inicio) / 1000).toFixed(1),
      ...(ops.length ? { gravado: false, com_mudancas: "foto de uma CÓPIA com as operações que você mandou; o projeto NÃO mudou. Gostou: chame operar com as mesmas operações." } : {}),
      quadros: boas.map((x) => naTelaEm(linha, blocos, x.t)),
      ...(faltaram.length ? { faltaram: faltaram.map((x) => ({ segundo: x.t, motivo: x.erro })), aviso_faltaram: "nem todas as fotos saíram a tempo: peça de novo só esses segundos" } : {}),
      ...(avisos.length ? { avisos } : {}),
      leitura: "esquerda→direita, de cima para baixo; o segundo do vídeo está no canto de cada foto. É uma foto: movimento, som e passagem entre trechos só aparecem na amostra",
      proximo: "ajuste com operar e olhe de novo (efeito com o id = fotos ao longo dele). Gere amostra ou final só quando for mostrar à pessoa",
      imagem: `${base(id)}/saidas/${nome}`, _imagem_b64: readFileSync(folha).toString("base64") };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- estudar uma referência (15/10, ideia do Claude Creator Studio reescrita do nosso jeito): a pessoa mostra
// um vídeo que gosta (anexado ao projeto) e a Cora refaz AQUELE jeito nos vídeos dela. O serviço mede (cortes,
// ritmo, saltos de som, quanto e de que distância a pessoa aparece — analise/estudar.py) e monta folhas com um quadro
// em cada plano, para ela ver letra, cor, lugar da legenda e elementos. comparar põe a referência em cima e o nosso
// embaixo nos mesmos momentos; salvar_estilo guarda o jeito com nome, para os próximos vídeos (usar_estilo).

/** Folhas de quadros de uma mídia (até `porFolha` por folha), com o segundo escrito no canto. */
async function folhasDaMidia(p, m, tempos, prefixo, porFolha = 12) {
  const arqOriginal = join(pasta(p.id), "midias", m.arquivo), arq = existsSync(proxyDe(p.id, m.arquivo)) ? proxyDe(p.id, m.arquivo) : arqOriginal;
  const folhas = [];
  for (let k = 0; k < tempos.length; k += porFolha) {
    const parte = tempos.slice(k, k + porFolha);
    const tmp = join(pasta(p.id), `.estudo-${randomUUID().slice(0, 6)}`);
    mkdirSync(tmp, { recursive: true });
    try {
      for (const [i, t] of parte.entries()) {
        const saida = join(tmp, `q${String(i).padStart(2, "0")}.jpg`);
        const quadro = (vf) => rodar("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-i", arq, "-frames:v", "1", "-vf", vf, saida], { tempoMax: 60_000 });
        try { await quadro(`scale=230:-2,drawtext=text='${Number(t).toFixed(1)}s':x=5:y=5:fontsize=15:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=4`); }
        catch { await quadro("scale=230:-2"); }
      }
      const n = readdirSync(tmp).length;
      if (!n) continue;
      const colunas = n <= 4 ? n : 4, linhas = Math.ceil(n / colunas);
      const nome = `${prefixo}-${folhas.length + 1}-${Date.now().toString(36)}.jpg`, folha = join(pasta(p.id), "saidas", nome);
      await rodar("ffmpeg", ["-v", "error", "-y", "-framerate", "1", "-i", join(tmp, "q%02d.jpg"), "-vf", `tile=${colunas}x${linhas}:padding=6:color=black`, "-frames:v", "1", "-q:v", "6", folha], { tempoMax: 60_000 });
      folhas.push({ url: `${base(p.id)}/saidas/${nome}`, b64: readFileSync(folha).toString("base64"), segundos: parte });
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  }
  return folhas;
}

async function acaoEstudar(c) {
  const p = lerP(c.projeto);
  const m = p.midias.find((x) => x.id === c.midia);
  if (!m) throw Error(`mídia ${c.midia} não existe neste projeto: anexe o vídeo de referência (acao anexar) e use o id dele`);
  if (m.tipo !== "video") throw Error("a referência precisa ser um vídeo");
  const out = await rodar("nice", [...BAIXA, PYTHON, join(AQUI, "analise/estudar.py"), "--midia", join(pasta(p.id), "midias", m.arquivo)], { tempoMax: 20 * 60_000 });
  const medida = JSON.parse(out.trim().split("\n").pop());
  const folhas = await folhasDaMidia(p, m, medida.quadros, `estudo-${m.id}`);
  const { quadros: _q, ...medidas } = medida;
  return {
    referencia: { midia: m.id, nome: m.nome ?? m.arquivo }, medidas,
    folhas: folhas.map((f, i) => ({ imagem: f.url, segundos: f.segundos, ordem: i + 1 })),
    leitura: "um quadro no começo de cada plano, da esquerda para a direita, de cima para baixo; o segundo está no canto",
    o_que_anotar: ["tipo de letra da legenda (reta/serifa/manuscrita, grossa/fina, maiúsculas?) e a fonte livre mais parecida (catalogo)",
      "cores: legenda, palavra forte, fundos; um acento só ou vários?", "lugar da legenda (alto, meio, baixo, perto da boca) e quantas palavras por vez",
      "o que a palavra forte faz (cor, tamanho, caixa, sublinhado)", "ritmo: medidas.ritmo (plano médio, cortes por minuto) — copie o ritmo, não os tempos",
      "enquadramento e zoom (medidas.pessoa): muda a cada frase? zoom seco?", "elementos por cima: títulos, setas, prints, emojis, barra de progresso",
      "cor da imagem (quente, fria, lavada, contraste)", "som: saltos por minuto (medidas.som) = efeitos sonoros? música?"],
    proximo: "Escreva o estilo em uma linha por item e mostre à pessoa antes de aplicar. Depois aplique nos vídeos dela (trocar_preset, aplicar_estilo, estilo_de_video, transicao, efeitos), gere a amostra e chame comparar.",
    _imagens_b64: folhas.slice(0, 2).map((f) => f.b64),
  };
}

async function acaoComparar(c) {
  const p = lerP(c.projeto);
  const m = p.midias.find((x) => x.id === c.midia);
  if (!m) throw Error(`mídia ${c.midia} (a referência) não existe neste projeto`);
  const estado = lerJson(join(pasta(p.id), "estado-saidas.json"), {});
  // copiar estilo (03/12): o que se compara antes do final é a amostra (um final antigo do projeto não vale)
  const ceC = lerCE(p), noModo = !!ceC && !ceC.saiu;
  const rel = String(c.saida || (noModo ? estado.amostra?.arquivo || estado.final?.arquivo : estado.final?.arquivo || estado.amostra?.arquivo) || estado.previa?.arquivo || "").replace(/^\/+/, "");
  if (!rel || !rel.startsWith("saidas/") || rel.includes("..")) throw Error("gere a amostra ou o final antes de comparar (ou diga a saida: saidas/…mp4)");
  const nosso = join(pasta(p.id), rel);
  if (!existsSync(nosso)) throw Error(`não achei ${rel}`);
  const durNosso = (await sondar(nosso)).duracao, durRef = m.duracao || 0;
  const n = Math.max(3, Math.min(8, Math.round(Number(c.quadros) || 6)));
  const tmp = join(pasta(p.id), `.comparar-${randomUUID().slice(0, 6)}`);
  mkdirSync(tmp, { recursive: true });
  try {
    const arqRef = existsSync(proxyDe(p.id, m.arquivo)) ? proxyDe(p.id, m.arquivo) : join(pasta(p.id), "midias", m.arquivo);
    const linhas = [[arqRef, durRef, "referencia"], [nosso, durNosso, "nosso"]];
    let k = 0;
    for (const [arq, dur, rot] of linhas) for (let i = 0; i < n; i++) {
      const t = +((dur * (i + 0.5)) / n).toFixed(2);
      const saida = join(tmp, `q${String(k++).padStart(2, "0")}.jpg`);
      const quadro = (vf) => rodar("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-i", arq, "-frames:v", "1", "-vf", vf, saida], { tempoMax: 60_000 });
      // mesma caixa nas duas linhas, qualquer formato (03/12: com pad fixo de 170 px, referência mais larga que 9:16 —
      // imagem 3:4, vídeo deitado — quebrava o comparar); imagem de referência se repete em cima de cada ponto
      // format=yuvj420p (03/12, 4º teste): o quadro da imagem (PNG RGBA) saía em yuvj444p e o do vídeo em yuvj420p; o
      // tile reiniciava no meio da sequência e a linha da referência sumia da folha (só o nosso aparecia)
      const caixa = "scale=240:300:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=240:300:(ow-iw)/2:(oh-ih)/2:black,format=yuvj420p";
      try { await quadro(`${caixa},drawtext=text='${rot}${m.tipo === "imagem" && rot === "referencia" ? "" : ` ${t.toFixed(1)}s`}':x=4:y=4:fontsize=13:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=3`); }
      catch { await quadro(caixa); }
    }
    const nome = `comparar-${m.id}-${Date.now().toString(36)}.jpg`, folha = join(pasta(p.id), "saidas", nome);
    await rodar("ffmpeg", ["-v", "error", "-y", "-framerate", "1", "-i", join(tmp, "q%02d.jpg"), "-vf", `tile=${n}x2:padding=6:color=black`, "-frames:v", "1", "-q:v", "5", folha], { tempoMax: 60_000 });
    // registra a comparação da amostra mais recente com a referência: libera o cartão da etapa 3 e o final
    let registrou = false;
    if (noModo && ceC.aprovado && rel === estado.amostra?.arquivo && m.id === ceC.referencia?.midia && Date.parse(estado.amostra?.quando || "") > Date.parse(ceC.aprovado.em)) {
      gravarCE(p.id, { comparado: { em: new Date().toISOString(), amostra_em: estado.amostra.quando, saida: rel, turno: String(c.turn_id || "") || null } }); registrou = true;
    }
    return { referencia: m.id, nosso: rel, imagem: `${base(p.id)}/saidas/${nome}`,
      ...(noModo ? { copiar_estilo: registrou ? "comparação registrada: mostre a amostra e esta folha à pessoa e PARE. O cartão de som e acabamento (propor etapa 3) e o final só passam na resposta dela"
        : "esta comparação NÃO libera o final: compare a amostra mais recente (gerada depois da aprovação) com a mídia da referência (a da etapa referencia)" } : {}),
      leitura: "linha de cima = referência, linha de baixo = o nosso, nos mesmos pontos (proporcionais à duração de cada um)",
      proximo: "Diga à pessoa o que bateu e o que não deu para fazer (com o motivo). Corrija o que der numa rodada só; o que não der, deixe dito. Gostou? salvar_estilo.",
      _imagem_b64: readFileSync(folha).toString("base64") };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- modo COPIAR ESTILO com travas (03/12, depois do teste do Rodrigo): ver copiar-estilo.mjs.
// O projeto fica marcado em briefing.copiar_estilo (o schema do projeto guarda o briefing inteiro).
const turnosDoDnos = new Map(); // turno → { id, origem, de_mind, em, sessao, ate? } (vem do ferramenta_pode)
// 03/12 noite (2º teste): o gatilho é o SENTIDO da conversa, não palavras. O dn.os (executor-bridge, estudio_intencao)
// lê os pedidos recentes da conversa e um modelo decide se o pedido quer o estilo de uma referência mostrada (o
// original ou uma continuação: "refaça", "agora na identidade da dn.ia"…) e se a pessoa autorizou pular as aprovações.
const intencoes = new Map(); // "<turno>:<pular>:<ctx>" → { copiar_estilo, referencias, pular_aprovacao, motivo }
const conversasComEstilo = new Map(); // sessao → até quando (24 h): já há um vídeo em copiar estilo nesta conversa
async function intencaoDoTurno(turno, { pular = false } = {}) {
  const t = turnosDoDnos.get(String(turno || ""));
  if (!t || !t.sessao || !PONTE_LIGADA) return null;
  const ctx = (conversasComEstilo.get(t.sessao) ?? 0) > Date.now();
  const chave = `${t.id}:${pular ? 1 : 0}:${ctx ? 1 : 0}`;
  if (intencoes.has(chave)) return intencoes.get(chave);
  let r = null;
  try {
    const resp = await fetch(BRIDGE, { method: "POST", headers: cabecalhosDaPonte(),
      body: JSON.stringify({ action: "estudio_intencao", turn_id: t.id, pular, video_em_copiar_estilo: ctx }), signal: AbortSignal.timeout(20_000) });
    const j = await resp.json().catch(() => ({}));
    if (resp.ok && j.ok) r = { copiar_estilo: j.copiar_estilo ?? null, referencias: Array.isArray(j.referencias) ? j.referencias.slice(0, 4) : [], pular_aprovacao: j.pular_aprovacao === true, motivo: String(j.motivo || "") };
  } catch (e) { console.error("estudio_intencao falhou:", e?.message ?? e); }
  if (intencoes.size > 500) intencoes.clear();
  if (r) intencoes.set(chave, r);
  return r;
}
// só ação que mexe no projeto (ou gera) marca: ler, estado e olhar de vários projetos para escolher um não marcam
const ACOES_QUE_MARCAM = new Set(["novo", "montar", "operar", "anexar", "propor", "gerar", "versoes", "ganchos", "estilo_de_edicao", "usar_estilo", "copiar_estilo"]);
const turnoConhecido = (turno) => { const t = turnosDoDnos.get(turno); return !!t && (!t.ate || t.ate > Date.now()); };
const lerCE = (p) => (p.briefing?.copiar_estilo && typeof p.briefing.copiar_estilo === "object" ? p.briefing.copiar_estilo : null);
function gravarCE(id, mudar) {
  const p = lerP(id), ce = { ...(lerCE(p) ?? {}), ...mudar };
  gravarP({ ...p, briefing: { ...p.briefing, copiar_estilo: ce } });
  return ce;
}
/** O dn.os disse que o pedido deste turno é copiar estilo: marca o projeto em que o mind mexer. Devolve se marcou agora. */
function marcarCopiarEstilo(projetoId, turnoId, intencao) {
  const t = turnosDoDnos.get(String(turnoId || ""));
  if (!t || !projetoId || intencao?.copiar_estilo !== true) return false;
  let p;
  try { p = lerP(projetoId); } catch { return false; }
  const ce = lerCE(p);
  if (ce && !ce.saiu) return false;
  if (ce?.saiu && ce.saiu_turno === t.id) return false; // a pessoa tirou do modo neste mesmo pedido
  gravarCE(projetoId, { desde: new Date().toISOString(), turno: t.id, sessao: t.sessao || null, imagens: intencao.referencias.slice(0, 4),
    pedido: String(intencao.motivo || "").slice(0, 200), referencia: null, ficha: null, quadros: null, aprovado: null, saiu: null, saiu_turno: null });
  if (t.sessao) { if (conversasComEstilo.size > 300) conversasComEstilo.clear(); conversasComEstilo.set(t.sessao, Date.now() + 24 * 3600_000); }
  return true;
}
// hora da última amostra (estado-saidas): o final do copiar estilo pede uma amostra depois da aprovação, comparada
const amostraEmDe = (id) => { try { return lerJson(join(pasta(id), "estado-saidas.json"), {}).amostra?.quando ?? null; } catch { return null; } };
function resumoCE(ce, id = null) {
  if (!ce) return { ativo: false };
  return { ativo: !ce.saiu, referencia: ce.referencia?.midia ?? null, ficha: !!ce.ficha, quadros: ce.quadros ? { tempos: ce.quadros.tempos, em: ce.quadros.em } : null,
    aprovado: ce.aprovado ? { escolha: ce.aprovado.escolha, em: ce.aprovado.em } : null, comparado: ce.comparado?.em ?? null,
    falta: travaDoGerar(ce, "final", { amostraEm: id ? amostraEmDe(id) : null })?.copiar_estilo ?? null };
}

async function acaoCopiarEstilo(c, autor) {
  const id = lerP(c.projeto).id;
  const passo = String(c.passo || "ver");
  const turno = String(c.turn_id || "");
  const logada = c.__pessoa_logada === true;
  let ce = lerCE(lerP(id));
  if (passo === "ver") return { copiar_estilo: resumoCE(ce, id), metodo: METODO_COPIAR_ESTILO };

  if (passo === "referencia") {
    let p = lerP(id);
    let m = c.midia ? p.midias.find((x) => x.id === c.midia) : ce?.referencia ? p.midias.find((x) => x.id === ce.referencia.midia) : null;
    if (c.midia && !m) throw Error(`mídia ${c.midia} não existe neste projeto (anexe antes com acao anexar)`);
    let outrasImagens = 0;
    if (!m) {
      // a mais recente da conversa (03/12: na continuação das 18:51 vinham uma foto antiga e o post; a 1ª era a foto)
      const lista = ce?.imagens?.length ? ce.imagens : ((await intencaoDoTurno(turno))?.referencias ?? []);
      const url = lista.at(-1);
      if (lista.length > 1) outrasImagens = lista.length - 1;
      if (!url) throw Error("o pedido deste turno não trouxe imagem: anexe a referência (acao anexar com o arquivo ou o link) e mande midia = o id dela");
      const r = await acaoAnexar({ projeto: id, midias: [{ url }] }, autor);
      p = lerP(id);
      m = p.midias.find((x) => x.id === r.midias[0]?.id);
      if (!m) throw Error("não consegui trazer a imagem do pedido para o projeto");
    }
    if (m.tipo !== "imagem" && m.tipo !== "video") throw Error("a referência precisa ser imagem ou vídeo");
    let imagens = [], url = null;
    if (m.tipo === "imagem") {
      const nome = `referencia-${m.id}-${Date.now().toString(36)}.jpg`, saida = join(pasta(id), "saidas", nome);
      mkdirSync(join(pasta(id), "saidas"), { recursive: true });
      await rodar("ffmpeg", ["-v", "error", "-y", "-i", join(pasta(id), "midias", m.arquivo), "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "3", saida], { tempoMax: 60_000 });
      imagens = [readFileSync(saida).toString("base64")]; url = `${base(id)}/saidas/${nome}`;
    } else {
      const dur = m.duracao || 0, tempos = Array.from({ length: 8 }, (_, i) => +((dur * (i + 0.5)) / 8).toFixed(2));
      const folhas = await folhasDaMidia(p, m, tempos, `referencia-${m.id}`, 8);
      imagens = folhas.slice(0, 2).map((f) => f.b64); url = folhas[0]?.url ?? null;
    }
    const base0 = ce && !ce.saiu ? {} : { desde: new Date().toISOString(), turno, imagens: [], pedido: "", ficha: null, quadros: null, aprovado: null, saiu: null, saiu_turno: null };
    ce = gravarCE(id, { ...base0, imagens: [], referencia: { midia: m.id, tipo: m.tipo, vista_em: new Date().toISOString(), turno } }); // o link assinado não fica guardado
    return { referencia: { midia: m.id, tipo: m.tipo, imagem: url }, copiar_estilo: resumoCE(ce, id),
      leitura: m.tipo === "imagem" ? "esta é a referência que a pessoa mandou, em tamanho bom: olhe de verdade (letra, tamanhos, cores, margens, elementos)" : "quadros ao longo da referência (vídeo); para medir o ritmo, acao estudar",
      metodo: METODO_COPIAR_ESTILO, proximo: "Escreva a ficha com números olhando esta imagem e registre com acao copiar_estilo passo ficha. A descrição em texto da imagem não substitui olhar.",
      ...(outrasImagens ? { aviso_imagens: `a conversa tem mais ${outrasImagens} imagem(ns); usei a mais recente. Se a referência de estilo for outra, anexe a certa (acao anexar) e chame de novo com midia = o id dela.` } : {}),
      _imagens_b64: imagens };
  }
  if (!ce || ce.saiu) throw Error("este vídeo não está no modo copiar estilo: comece por acao copiar_estilo passo referencia");

  if (passo === "ficha") {
    if (!ce.referencia) throw Error("olhe a referência antes: acao copiar_estilo passo referencia");
    const problema = problemaDaFicha(c.ficha);
    if (problema) throw Error(`ficha: ${problema}`);
    ce = gravarCE(id, { ficha: { texto: String(c.ficha).trim().slice(0, 4000), turno, em: new Date().toISOString() }, quadros: null, aprovado: null });
    return { copiar_estilo: resumoCE(ce, id), proximo: "Mostre a ficha à pessoa (curta, em lista). Aplique-a em 2 ou 3 momentos do vídeo dela, nas duas versões de cor, e registre as fotos com acao copiar_estilo passo quadros (tempos = os segundos)." };
  }
  if (passo === "quadros") {
    if (!ce.ficha) throw Error("registre a ficha antes: acao copiar_estilo passo ficha");
    const tempos = (Array.isArray(c.tempos) ? c.tempos : []).map(Number).filter((t) => Number.isFinite(t) && t >= 0).slice(0, 6);
    if (!tempos.length) throw Error("mande tempos = os segundos do vídeo dos 2 ou 3 momentos com a ficha aplicada");
    const foto = await acaoOlhar({ projeto: id, tempos, operacoes: c.operacoes }, autor);
    ce = gravarCE(id, { quadros: { tempos, turno, em: new Date().toISOString(), imagem: foto.imagem ?? null }, aprovado: null });
    let semLogo = false;
    try { semLogo = !temLogo(lerP(id), RECEITAS); } catch { /* sem a medida, segue */ }
    return { ...foto, copiar_estilo: resumoCE(ce, id),
      ...(semLogo ? { aviso_logo: "SEM LOGO: não achei o logo da marca neste vídeo. As DUAS versões (cores da referência e cores da marca) levam o logo da H&S. Ponha e fotografe de novo antes de mostrar." } : {}),
      proximo: "Mostre estas fotos à pessoa junto com a ficha, diga qual é a versão A (cores da referência) e a B (cores da marca) e PARE. Amostra e final ficam travados até ela responder; com a resposta dela, registre com acao copiar_estilo passo aprovar (escolha = o que ela escolheu)." };
  }
  if (passo === "aprovar") {
    const escolha = String(c.escolha || "").trim().slice(0, 300);
    if (!escolha) throw Error("mande escolha = o quadro e a versão que a pessoa aprovou, com as palavras dela");
    if (!logada) {
      const t = turnosDoDnos.get(turno);
      const problema = problemaDaAprovacao(ce, t ? { id: t.id, origem: t.origem, de_mind: t.de_mind, em: t.em } : null);
      if (problema) throw Error(`aprovação: ${problema}`);
    }
    ce = gravarCE(id, { aprovado: { escolha, turno, em: new Date().toISOString(), por: logada ? autor : "pessoa (resposta no dn.os)" } });
    return { copiar_estilo: resumoCE(ce, id), proximo: "Aprovado. Agora anime seguindo a ficha e a versão escolhida, gere a AMOSTRA (acao gerar modo amostra) e chame comparar com midia = a referência; mostre a amostra e a comparação à pessoa e corrija o que destoar. Só depois o cartão de som e acabamento (propor etapa 3, com a capa num quadro em que o título do estilo está inteiro) e o final: o serviço trava antes. Gostou? salvar_estilo com a ficha na descrição." };
  }
  if (passo === "sair") {
    const motivo = String(c.motivo || "").trim().slice(0, 200);
    if (!motivo) throw Error("mande motivo (com as palavras da pessoa)");
    if (!logada) {
      const t = turnosDoDnos.get(turno);
      if (!t || t.id === ce.turno || !ORIGENS_DE_PESSOA.has(String(t.origem || "")) || t.de_mind)
        throw Error("só sai do modo copiar estilo se a pessoa pedir, numa resposta dela depois do pedido do estilo");
    }
    ce = gravarCE(id, { saiu: { motivo, em: new Date().toISOString() }, saiu_turno: turno });
    return { copiar_estilo: resumoCE(ce, id), proximo: "fora do modo copiar estilo: segue a edição comum" };
  }
  throw Error("passo: ver, referencia, ficha, quadros, aprovar ou sair");
}

// estilos próprios (15/10): o jeito de um vídeo (preset da legenda + mudanças do projeto inteiro: legenda, cor,
// som; transição das viradas; barra) com nome e a descrição escrita (uma linha por item), para usar de novo.
const ARQ_DOS_ESTILOS = join(DADOS, "estilos-proprios.json");
const lerEstilos = () => lerJson(ARQ_DOS_ESTILOS, []);
function acaoSalvarEstilo(c, autor) {
  const p = lerP(c.projeto);
  const nome = String(c.nome || "").trim().slice(0, 60);
  if (!nome) throw Error("dê um nome ao estilo (ex.: \"Estilo Rodrigo — reels de bastidor\")");
  const descricao = String(c.descricao || "").trim().slice(0, 2000);
  if (descricao.length < 20) throw Error("descreva o estilo (uma linha por item: letra, cores, legenda, palavra forte, ritmo, enquadramento, elementos, cor da imagem, som)");
  const projeto = p.conteudo.estilo.mudancas.filter((x) => x.alcance.tipo === "projeto");
  const propriedades = {};
  for (const x of projeto) for (const [g, v] of Object.entries(x.propriedades)) propriedades[g] = { ...propriedades[g], ...v };
  const viradas = p.conteudo.pedacos.map((x) => x.transicao?.tipo).filter(Boolean);
  const transicao = viradas.length ? Object.entries(viradas.reduce((a, t) => ({ ...a, [t]: (a[t] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1])[0][0] : "corte";
  const lista = lerEstilos().filter((x) => x.nome.toLowerCase() !== nome.toLowerCase()); // mesmo nome substitui
  const item = { id: `ep-${randomUUID().slice(0, 8)}`, nome, descricao, preset: p.conteudo.estilo.preset, propriedades, transicao,
    progresso: p.conteudo.efeitos.some((x) => x.receita === "progresso"), edicao: p.conteudo.estilo.edicao ?? null,
    referencia: c.midia ? (p.midias.find((x) => x.id === c.midia)?.nome ?? null) : null, por: String(autor || "").slice(0, 40), quando: new Date().toISOString() };
  writeFileSync(ARQ_DOS_ESTILOS, JSON.stringify([...lista, item], null, 1));
  return { estilo: { id: item.id, nome, preset: item.preset, transicao }, proximo: "nos próximos vídeos: acao usar_estilo com projeto e estilo (id ou nome); a descrição volta junto para você seguir o que não é ajuste (ritmo, efeitos, som)" };
}
function acaoUsarEstilo(c, autor) {
  const alvo = String(c.estilo || "").trim().toLowerCase();
  const e = lerEstilos().find((x) => x.id.toLowerCase() === alvo || x.nome.toLowerCase() === alvo);
  if (!e) throw Error(`não achei o estilo "${c.estilo}". Os que existem: ${lerEstilos().map((x) => x.nome).join(", ") || "nenhum ainda"}`);
  const p = lerP(c.projeto);
  const ops = [{ tipo: "trocar_preset", preset: e.preset }];
  if (Object.keys(e.propriedades || {}).length) ops.push({ tipo: "aplicar_estilo", alcance: { tipo: "projeto" }, propriedades: e.propriedades });
  ops.push({ tipo: "estilo_de_video", estilo: e.id, pacote: { id: e.id, nome: e.nome, look: e.propriedades?.imagem?.look ?? "natural", imagem: e.propriedades?.imagem ?? {}, transicao: e.transicao || "corte", progresso: !!e.progresso } });
  // cada parte num passo; a que já está igual (o projeto já tem esse preset, essa cor…) fica de fora
  let atual = p; const feito = [];
  for (const op of ops) {
    try { const [r] = aplicarVarias(atual, [op], autor); atual = r.projeto; feito.push(r.passo.resumo); }
    catch (err) { if (!/não mudou nada/i.test(String(err?.message))) throw err; }
  }
  if (feito.length) gravarP(atual);
  return { ...resumoDoProjeto(atual), feito: feito.length ? feito : ["o projeto já estava com esse estilo"], estilo: { nome: e.nome, descricao: e.descricao },
    proximo: "aplicado o que é ajuste (legenda, cor, som, transição, barra). Siga a descrição no que é direção: ritmo do corte, efeitos, enquadramento, som." };
}

async function acaoUsarMusica(c, autor) {
  const midia = await musicaNoProjeto(c.projeto, c.musica, autor);
  const p = lerP(c.projeto);
  // 16/10 (Rodrigo): sob a voz a música fica baixinha, 5% por padrão; acima de 10% ela disputa com a fala.
  // Sem fala (vídeo só de motion), a música é o som do vídeo e vai mais alta
  const temFala = p.conteudo.pedacos.some((x) => p.midias.find((m) => m.id === x.midia)?.transcricao.length);
  const teto = medidasDoGosto(pessoaEfetiva(c)).musica_max;
  const volume = Math.max(0.02, Math.min(1, Number(c.volume) || (temFala ? Math.min(0.05, teto ?? 1) : 0.6)));
  const [r] = aplicarVarias(p, [{ tipo: "musica", musica: { midia, de: Math.max(0, Number(c.de) || 0), volume, abaixa_na_voz: c.abaixa_na_voz !== "nao" } }], autor);
  gravarP(r.projeto);
  return { ...resumoDoProjeto(r.projeto), feito: [r.passo.resumo],
    ...(temFala && volume > 0.1 ? { aviso: `música em ${Math.round(volume * 100)}% com fala: costuma brigar com a voz. O padrão é 5%; só suba se a pessoa pediu.` } : {}) };
}

/** Nome livre na pasta de mídias (não sobrescreve o que já existe). */
// ---------- envio em pedaços (04/10): a Cloudflare (estudio.dnia.ai) barra corpo acima de 100 MB, e os vídeos
// brutos da equipe têm de 1 a 5 GB. A tela manda pedaços de 50 MB com ?offset=&total=; o arquivo cresce em
// <destino>.parcial e só vira mídia no último pedaço. Pedaço fora de ordem (conexão caiu no meio) volta 409 com
// quanto já chegou, e a tela continua dali. Sem offset, o corpo vem inteiro (arquivo pequeno, cliente antigo).
const PEDACO_MAX = 95_000_000, ARQUIVO_MAX = 8_000_000_000, FOLGA_DE_DISCO = Number(arg["folga-disco-gb"] ?? 15) * 1e9;
const erroComStatus = (msg, status) => Object.assign(Error(msg), { status });
function conferirEspaco(bytes) {
  try {
    const d = statfsSync(DADOS), livre = d.bavail * d.bsize;
    if (livre - bytes < FOLGA_DE_DISCO) throw erroComStatus(`sem espaço na máquina de vídeo para este arquivo (${(bytes / 1e9).toFixed(1)} GB; livres ${(livre / 1e9).toFixed(0)} GB, e ${FOLGA_DE_DISCO / 1e9} GB ficam de reserva). Apague vídeos antigos ou avise o administrador`, 507);
  } catch (e) { if (String(e?.message).startsWith("sem espaço")) throw e; }
}
async function receberArquivo(req, url, destino, limite = ARQUIVO_MAX) {
  const parcial = `${destino}.parcial`, gb = `${(limite / 1e9).toFixed(0)} GB`;
  const off = url.searchParams.get("offset");
  if (off === null) {
    let tam = 0;
    req.on("data", (p) => { tam += p.length; if (tam > Math.min(limite, PEDACO_MAX * 1.05)) req.destroy(Error(`arquivo grande demais para um envio só; envie em pedaços (até ${gb})`)); });
    try { await pipeline(req, createWriteStream(parcial)); } catch (e) { rmSync(parcial, { force: true }); throw e; }
    renameSync(parcial, destino);
    return { completo: true };
  }
  const offset = Number(off), total = Number(url.searchParams.get("total"));
  if (!(total > 0) || !(offset >= 0)) throw Error("pedaço sem offset/total");
  if (total > limite) throw erroComStatus(`arquivo grande demais (até ${gb})`, 413);
  if (offset === 0) { conferirEspaco(total); writeFileSync(parcial, ""); }
  const atual = existsSync(parcial) ? statSync(parcial).size : 0;
  if (atual !== offset) { req.resume(); return { completo: false, recebido: atual, fora: true }; }
  let tam = 0;
  req.on("data", (p) => { tam += p.length; if (tam > PEDACO_MAX) req.destroy(Error("pedaço grande demais")); });
  await pipeline(req, createWriteStream(parcial, { flags: "a" })); // se cair no meio, o que chegou fica e a tela continua dali
  const recebido = statSync(parcial).size;
  if (recebido < total) return { completo: false, recebido };
  if (recebido > total) { rmSync(parcial, { force: true }); throw Error("o arquivo chegou maior que o esperado; envie de novo"); }
  renameSync(parcial, destino);
  return { completo: true };
}
const respostaDoPedaco = (res, r) => responder(res, r.fora ? 409 : 200, r.fora ? { ok: false, erro: "pedaço fora de ordem", recebido: r.recebido } : { ok: true, parcial: true, recebido: r.recebido });

function nomeLivre(id, nome) {
  const limpo = String(nome || "midia").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "-").replace(/^-+/, "").slice(0, 80) || "midia";
  const ext = extname(limpo), raiz = limpo.slice(0, limpo.length - ext.length);
  let n = 0, final = limpo;
  while (existsSync(join(pasta(id), "midias", final))) final = `${raiz}-${++n}${ext}`;
  return final;
}
async function acaoAnexar(c, autor) {
  lerP(c.projeto);
  if (!Array.isArray(c.midias) || !c.midias.length) throw Error("mande as mídias (url ou caminho) em midias");
  const feitas = [];
  for (const item of c.midias) {
    // item da Biblioteca da marca (06/10): marca = id do item (marca_buscar); se já está no projeto, reaproveita
    const origem = item.marca ? `marca:${String(item.marca).replace(/[^\w-]/g, "").slice(0, 60)}` : undefined;
    const ja = origem && lerP(c.projeto).midias.find((m) => m.origem === origem);
    if (ja) { feitas.push({ id: ja.id, arquivo: ja.arquivo, tipo: ja.tipo, ja_estava: true }); continue; }
    const tmp = join(pasta(c.projeto), "midias", `.baixando-${randomUUID().slice(0, 6)}`);
    mkdirSync(tmp, { recursive: true });
    try {
      const arq = await trazerMidia(item, tmp);
      const destino = join(pasta(c.projeto), "midias", nomeLivre(c.projeto, basename(arq)));
      renameSync(arq, destino);
      feitas.push(await registrarMidia(c.projeto, destino, item.nome, autor, origem));
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  }
  return { midias: feitas, proximo: "use o id (m2…) no parâmetro midia ou foto do efeito" };
}

// Quem mexeu depois de você (06/10): a pessoa no editor (ou outro agente) pode ter mudado o projeto desde o
// último passo deste autor. Vai em toda resposta ao agente e trava o operar que mexeria no mesmo item.
function mudancasDosOutros(p, autor) {
  let desde = 0;
  for (const h of p.historico) if (h.autor === autor) desde = h.n;
  if (!desde) return []; // ainda não mexeu neste projeto: o ler/ultimos_passos já contam a história
  return p.historico.filter((h) => h.n > desde && h.autor !== autor);
}
const descreverPasso = (h) => `${h.n}. ${h.autor}: ${h.resumo}${h.desfeito ? " (desfeito depois)" : ""}`;

/** posicao_da_legenda (11/10): o agente aponta o bloco pelo segundo do vídeo (tempo); aqui vira a palavra que guarda
 *  o lugar do bloco (midia + de), como o editor faz. Bloco sem tempo nem palavra fica de fora. */
function blocosPeloTempo(p, ops) {
  if (!ops.some((o) => o.tipo === "posicao_da_legenda" && o.blocos?.some((b) => b.tempo !== undefined && !b.midia))) return ops;
  const linha = linhaDoTempo(p), e = estiloDoPedaco(p, linha.pedacos[0]?.id ?? "");
  const cena = new Map(p.conteudo.pedacos.map((x) => [x.id, x.cena]));
  const blocos = montarBlocos(linha.legenda, presetEfetivo(e.preset, e.propriedades).legenda, (id) => cena.get(id) ?? id);
  return ops.map((o) => o.tipo !== "posicao_da_legenda" ? o : { ...o, blocos: (o.blocos || []).map((b) => {
    if (b.midia || b.tempo === undefined) return b;
    const t = Number(b.tempo), bl = blocos.find((x) => t >= x.inicio && t < x.fim) ?? blocos.find((x) => x.inicio >= t);
    if (!bl) throw Error(`não há bloco de legenda em ${t} s`);
    const w = bl.palavras.find((x) => x.pos) ?? bl.palavras[0];
    const { tempo: _t, ...resto } = b;
    return { ...resto, midia: w.midia, de: w.de_midia };
  }) });
}

/** As operações como o agente manda, prontas para aplicar: campos vazios fora, modelos e presets completados,
 *  trocas pequenas no código da cena e blocos da legenda apontados pelo segundo. */
function prepararOperacoes(p, operacoes) {
  const ops = blocosPeloTempo(p, aplicarTrocasNoCodigo(p, completarModelos(completarPresets((operacoes || []).map((o) => {
    const x = limparOperacao(o);
    if (x.texto === "__esconder__") x.texto = ""; // corrigir_legenda: esconder a palavra (o som continua)
    return x;
  })))));
  for (const o of ops) if (typeof o.parametros?.codigo === "string" && o.parametros.codigo.length > 120_000) throw Error("cena animada grande demais (até 120 mil caracteres): simplifique o código");
  return ops;
}

// ---------- tela de produto: ajuste automático da área da câmera (29/11). Nas 4 versões do vídeo do dn.atendimento a
// Cora escolheu as áreas no olho e a borda caía em cima de texto. Quando um agente põe ou muda uma tela de produto, o
// serviço tira um quadro da gravação no segundo em que a câmera chega em cada área e empurra as bordas até a margem
// vazia mais próxima (lib/ajuste-de-area). Pessoa mexendo na tela pelo editor não passa por aqui.
async function quadroCinza(arq, t, largura = 960) {
  const buf = await new Promise((ok, falha) => {
    const f = spawn("ffmpeg", ["-v", "error", "-ss", String(Math.max(0, t)), "-i", arq, "-frames:v", "1", "-vf", `scale=${largura}:-2,format=gray`, "-f", "rawvideo", "-"]);
    const partes = []; f.stdout.on("data", (d) => partes.push(d)); f.on("error", falha);
    f.on("close", (code) => (code === 0 ? ok(Buffer.concat(partes)) : falha(Error(`ffmpeg ${code}`))));
  });
  if (!buf.length) throw Error("quadro vazio");
  return { w: largura, h: Math.floor(buf.length / largura), px: new Uint8Array(buf) };
}
/** Segundo da gravação em que está o segundo `te` da tela (trechos ou inicio_midia + velocidade). */
function segundoNaGravacao(q, te) {
  const tr = lerTrechos(q.trechos);
  if (!tr.length) return Number(q.inicio_midia || 0) + te * (Number(q.velocidade) > 0 ? Number(q.velocidade) : 1);
  let d = 0;
  for (const [i, t] of tr.entries()) { if (te < d + t.dur || i === tr.length - 1) return t.de + (te - d) * t.vel; d += t.dur; }
  return 0;
}
async function ajustarAreasDasTelas(p, ops) {
  const notas = [];
  for (const op of ops) {
    const antigo = op.tipo === "ajustar_efeito" ? p.conteudo.efeitos.find((x) => x.id === op.id) : null;
    const receita = op.tipo === "efeito" ? op.receita : antigo?.receita;
    if (receita !== "tela-de-produto" || !op.parametros?.areas) continue;
    const q = parametrosEfetivos(receita, { ...(antigo?.parametros ?? {}), ...op.parametros });
    if (q.ajustar_areas === false || q.ajustar_areas === "nao") continue;
    const m = p.midias.find((x) => x.id === q.midia && x.tipo === "video");
    if (!m) continue;
    const arq = join(pasta(p.id), "midias", m.arquivo);
    const dur = Number(op.duracao ?? antigo?.duracao ?? 6);
    const areas = lerAreas(q.areas), avisos = new Set(), imgs = [];
    const aspMidia = m.largura && m.altura ? m.largura / m.altura : 16 / 9;
    let novas = areas.map((a) => ({ ...a })), mudou = false;
    for (const [i, a] of areas.entries()) {
      try {
        const te = Math.max(0, Math.min(dur - 0.1, a.em + PASSAGEM + 0.4, (areas[i + 1]?.em ?? 1e9) - 0.05));
        imgs[i] = await quadroCinza(arq, Math.min(segundoNaGravacao(q, te), Math.max(0, (m.duracao || 0) - 0.1)));
      } catch { imgs[i] = null; }
    }
    // 1º a área marcada; depois o que a câmera mostra de fato (no formato do cartão a área pode crescer um pouco),
    // até parar de mudar: cada borda do que aparece cai numa margem vazia
    for (let volta = 0; volta < 3; volta++) {
      const asp = aspectoDoCartaoDaTela(q.formato, novas.map((a) => `${a.em}: ${a.x0} ${a.y0} ${a.x1} ${a.y1}`).join(" | "), aspMidia);
      let mexeu = false;
      novas = novas.map((a, i) => {
        if (!imgs[i]) return a;
        let alvo = a;
        if (volta > 0) {
          const e = enquadroDaArea(a, asp, aspMidia), lx = (e.h * asp) / aspMidia;
          alvo = { ...a, x0: e.cx - lx / 2, x1: e.cx + lx / 2, y0: e.cy - e.h / 2, y1: e.cy + e.h / 2 };
        }
        const r = ajustarArea(imgs[i], alvo);
        for (const av of r.avisos) avisos.add(`área de ${a.em} s: ${av}`);
        const mesma = r.mudou ? false : volta > 0;
        if (!r.mudou && volta === 0) return a;
        if (mesma) return a;
        mexeu = true; mudou = true;
        return { em: a.em, ...r.area };
      });
      if (!mexeu) break;
    }
    if (mudou) op.parametros.areas = novas.map((a) => `${a.em}: ${a.x0} ${a.y0} ${a.x1} ${a.y1}`).join(" | ");
    notas.push({ tela: q.titulo || op.id || "tela", areas: op.parametros.areas, ajustada: mudou, ...(avisos.size ? { avisos: [...avisos] } : {}) });
  }
  return notas;
}

/** Altura típica da letra (px da gravação) dentro de uma área, medida num quadro: as linhas com traço formam faixas
    (as linhas de texto); a mediana das alturas dessas faixas é o corpo da letra. */
async function alturaDaLetra(arq, t, area, m) {
  const L = Math.min(m.largura || 1600, 1600), k = L / (m.largura || L);
  const img = await quadroCinza(arq, t, L);
  const x0 = Math.floor(area.x0 * img.w), x1 = Math.ceil(area.x1 * img.w) - 2, y0 = Math.floor(area.y0 * img.h), y1 = Math.ceil(area.y1 * img.h) - 2;
  const linhaComTexto = (y) => { let n = 0; for (let x = x0; x < x1; x++) { const i = y * img.w + x; if (Math.abs(img.px[i] - img.px[i + 1]) > 40 && ++n > 3) return true; } return false; };
  const alturas = [];
  let ini = -1;
  for (let y = y0; y <= y1; y++) {
    const tem = linhaComTexto(y);
    if (tem && ini < 0) ini = y;
    if ((!tem || y === y1) && ini >= 0) { const h = y - ini; if (h >= 5 && h <= 90) alturas.push(h); ini = -1; }
  }
  if (alturas.length < 3) return null;
  alturas.sort((a, b) => a - b);
  return alturas[Math.floor(alturas.length / 2)] / k;
}

/** Texto pequeno demais (29/11): mede a letra da gravação dentro de cada área (num quadro) e, com o tamanho do cartão
    e o quanto a câmera aproximou, dá a altura da letra no vídeo final. Abaixo de 0,9% da largura do quadro não se lê
    no celular (o chat inteiro numa coluna estreita, a tela larga inteira). Vale no operar, no olhar e na conferência. */
async function telasPequenas(p) {
  const W = p.saida?.largura || 1920, H = p.saida?.altura || 1080, minimo = 0.009 * W, avisos = [];
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  for (const x of linhaDoTempo(p).efeitos.filter((e) => e.receita === "tela-de-produto")) {
    const q = parametrosEfetivos(x.receita, x.parametros), m = p.midias.find((y) => y.id === q.midia && y.tipo === "video");
    if (!m || !m.altura) continue;
    const arq = join(pasta(p.id), "midias", m.arquivo);
    const aspM = m.largura && m.altura ? m.largura / m.altura : 16 / 9;
    const bh = cartaoDaTela(q, aspM, H / W).h * H, asp = aspectoDoCartaoDaTela(q.formato, q.areas, aspM);
    const areas = lerAreas(q.areas), tam = (a) => (a.x1 - a.x0) * (a.y1 - a.y0);
    // a 1ª área é contexto (até 1,5 s) quando é bem maior que a 2ª: não conta
    const contam = areas.length > 1 && tam(areas[0]) > tam(areas[1]) * 1.3 ? areas.slice(1) : areas;
    const pequenas = [];
    let letraFinal = null;
    for (const a of contam) {
      const e = enquadroDaArea(a, asp, aspM), lx = (e.h * asp) / aspM;
      const vista = { x0: Math.max(0, e.cx - lx / 2), x1: Math.min(1, e.cx + lx / 2), y0: Math.max(0, e.cy - e.h / 2), y1: Math.min(1, e.cy + e.h / 2) };
      const dur = x.fim - x.inicio, te = Math.min(dur - 0.1, a.em + PASSAGEM + 0.4);
      let letra = null;
      try { letra = await alturaDaLetra(arq, Math.min(segundoNaGravacao(q, te), Math.max(0, (m.duracao || 0) - 0.1)), vista, m); } catch { /* sem quadro */ }
      if (!letra) continue;
      const noVideo = letra * (bh / (e.h * m.altura));
      letraFinal = noVideo;
      if (noVideo < minimo) pequenas.push({ a, noVideo, hMax: Math.max(0.15, (e.h * noVideo) / minimo) });
    }
    if (pequenas.length) {
      const pior = pequenas.reduce((u, v) => (v.noVideo < u.noVideo ? v : u));
      avisos.push(`texto pequeno demais na tela "${q.titulo || x.id}" em ${fmt(x.inicio)} (área${pequenas.length > 1 ? "s" : ""} de ${pequenas.map((v) => `${v.a.em} s`).join(", ")}): a letra fica com ${pior.noVideo.toFixed(1).replace(".", ",")} px no vídeo e não se lê no celular (mínimo ${minimo.toFixed(1).replace(".", ",")}). Aproxime: a área com até ~${Math.round(pior.hMax * 100)}% da altura da gravação (na conversa, só as últimas mensagens; na tela larga, só o painel que importa)`);
    }
    void letraFinal;
  }
  return avisos;
}

/** No vídeo gerado, em cada tela de produto: a câmera parada na área (60% da tela) e o fim dela. */
async function bordasDasTelas(p, arqVideo, janela) {
  const W = p.saida?.largura || 1920, H = p.saida?.altura || 1080, L = 960, k = L / W;
  const de = janela?.de ?? 0, ate = janela?.ate ?? 1e9, avisos = [];
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  for (const x of linhaDoTempo(p).efeitos.filter((e) => e.receita === "tela-de-produto")) {
    const q = parametrosEfetivos(x.receita, x.parametros), m = p.midias.find((y) => y.id === q.midia);
    if (!m) continue;
    const c = cartaoDaTela(q, m.largura && m.altura ? m.largura / m.altura : 16 / 9, H / W);
    const rect = { x0: (c.cx - c.w / 2) * W * k, x1: (c.cx + c.w / 2) * W * k, y0: (c.cy - c.h / 2) * H * k, y1: (c.cy + c.h / 2) * H * k };
    const lados = new Set();
    for (const t of [x.inicio + (x.fim - x.inicio) * 0.6, x.fim - 0.4]) {
      if (t < de || t > ate) continue;
      try { for (const l of bordasComTexto(await quadroCinza(arqVideo, t - de, L), rect)) lados.add(l); } catch { /* quadro faltou */ }
    }
    if (lados.size) avisos.push(`texto cortado na borda (${[...lados].join(", ")}) da tela "${q.titulo || x.id}" em ${fmt(x.inicio)}: abra a área até a margem ou troque a área`);
  }
  return avisos;
}

async function acaoOperar(c, autor) {
  const p = lerP(c.projeto);
  const ops = prepararOperacoes(p, c.operacoes);
  conferirAnimacoes(ops);
  const areasAjustadas = await ajustarAreasDasTelas(p, ops);
  const r = aplicarVarias(p, ops, autor);
  // mexe em item que outra pessoa mudou depois do seu último passo? não grava: confirme antes (06/10, um
  // ajuste antigo da Cora quase passou por cima do que o Rodrigo tinha feito no editor)
  const meus = new Set(r.flatMap((x) => Object.keys(x.passo.depois)));
  const dosOutros = mudancasDosOutros(p, autor);
  // fez e desfez: o item está como este autor deixou, e perguntar "posso passar por cima?" só confundia (#2801)
  const mudou = (k) => { const v = dosOutros.filter((h) => k in h.depois); return JSON.stringify(v[0].antes[k]) !== JSON.stringify(v[v.length - 1].depois[k]); };
  const choques = dosOutros.filter((h) => Object.keys(h.depois).some((k) => meus.has(k) && mudou(k)));
  if (choques.length && c.confirmar !== true && c.confirmar !== "sim") {
    return { gravado: false, pendente: "mexeram_depois_de_voce", mexeram: choques.map(descreverPasso),
      instrucao: "NÃO GRAVEI. Depois da sua última mudança, a pessoa (ou outro agente) mexeu nesses mesmos itens. Não passe por cima sem perguntar: diga à pessoa, numa linha, o que você ia mudar e o que ela tinha feito, e pergunte se pode. Se ela disser que pode, chame operar de novo com confirmar sim. Se não, ajuste sem mexer nesses itens." };
  }
  const novo = r[r.length - 1].projeto;
  gravarP(novo);
  let textoPequeno = [];
  if (areasAjustadas.length) { try { textoPequeno = await telasPequenas(novo); } catch { /* aviso é extra */ } }
  const nosTrechos = mudancasNosTrechos(p, novo), saiu = falaQueSaiu(p, novo);
  const ritmo = linhaDoTempo(novo).efeitos.filter((e) => e.receita === "cena-pronta" && meus.has(`efeitos:${e.id}`))
    .flatMap((e) => avisosDaCena(e.parametros?.cena, e.parametros?.props, e.fim - e.inicio, e.parametros?.arranjo === "cheia").map((aviso) => ({ efeito: e.id, aviso })));
  return { ...resumoDoProjeto(novo), feito: r.map((x) => x.passo.resumo), criados: r.map((x) => x.criado).filter(Boolean),
    ...(nosTrechos.length ? { voce_mudou_agora: nosTrechos } : {}),
    ...(saiu.length ? { fala_que_saiu: saiu, sobre_a_fala: "Isto a pessoa falava e NÃO está mais no vídeo. Se ela não pediu para tirar, desfaça agora. Para mostrar foto ou tela durante uma fala, use por_apoio com ancora no pedaço dela; remover apaga a fala." } : {}),
    ...(ritmo.length ? { ritmo_das_animacoes: ritmo, sobre_o_ritmo: "Arrume agora, antes de mostrar o vídeo à pessoa." } : {}),
    ...(textoPequeno.length ? { texto_pequeno: textoPequeno } : {}),
    ...(areasAjustadas.length ? { areas_das_telas: areasAjustadas, sobre_as_areas: "As bordas das áreas foram levadas até a margem vazia mais próxima da gravação (sem texto cortado). Aviso numa área = não havia margem perto: escolha outra área ou outro trecho." } : {}),
    para_conferir: "acao olhar (tempos, ou efeito com o id): fotos da edição na hora. Não gere vídeo só para conferir um ajuste." };
}

/** Esquema estrito manda todos os campos; os que vieram vazios saem antes da operação. */
function limparOperacao(o) {
  const limpo = {};
  for (const [k, v] of Object.entries(o || {})) {
    if (v === "" || v === null || v === undefined) continue;
    if (Array.isArray(v) && !v.length) continue;
    if (typeof v === "object" && !Array.isArray(v)) {
      const sub = limparOperacao(v);
      if (Object.keys(sub).length) limpo[k] = sub;
      continue;
    }
    limpo[k] = v;
  }
  return limpo;
}

/** Onde está o rosto (15/10): vídeo do projeto sem a trilha do rosto (analisado antes de 15/10, ou que entrou
    depois pela tela) é medido uma vez (analise/rostos.py, ~1 s por 15 s de vídeo) e a trilha vai para o projeto.
    A legenda usa para não cobrir o rosto. Falhar aqui não impede o vídeo: só fica sem o desvio. */
/** Rastreio (16/10): onde há efeito que segue a pessoa, o rosto é medido de novo só naquele trecho, 10 vezes por
    segundo (a medida comum é 2 por segundo, suavizada: a etiqueta ficava para trás de quem anda). As amostras finas
    entram no lugar das comuns daquele trecho. */
async function garantirRastreio(id, trab) {
  const p = lerP(id), linha = linhaDoTempo(p);
  const trechos = new Map(); // mídia → [[de, ate]] em segundos da mídia
  // "Segue a pessoa: não" não precisa da medida fina (o efeito fica onde a pessoa estava no começo)
  const segue = (x) => !["nao", "não", "false", false].includes(x.parametros?.segue);
  for (const e of linha.efeitos.filter((x) => RECEITAS[x.receita]?.rastreia && segue(x))) {
    for (const ped of linha.pedacos.filter((x) => x.fim > e.inicio && x.inicio < e.fim)) {
      const a = midiaEm(ped, Math.max(e.inicio, ped.inicio)), b = midiaEm(ped, Math.min(e.fim, ped.fim));
      (trechos.get(ped.midia) ?? trechos.set(ped.midia, []).get(ped.midia)).push([Math.max(0, a - 0.3), b + 0.3]);
    }
  }
  for (const [mid, lista] of trechos) {
    const m = p.midias.find((x) => x.id === mid);
    if (!m || m.tipo !== "video") continue;
    // já fino? (amostras a cada ~0,1 s dentro do trecho)
    const faltam = lista.filter(([a, b]) => (m.rostos ?? []).filter((r) => r[0] >= a && r[0] <= b).length < (b - a) / 0.2);
    if (!faltam.length) continue;
    let rostos = [...(m.rostos ?? [])];
    for (const [a, b] of faltam) {
      try {
        if (trab) trab.etapa = "seguindo a pessoa";
        const out = await rodar("nice", [...BAIXA, PYTHON, join(AQUI, "analise/rostos.py"), "--midia", join(pasta(id), "midias", m.arquivo), "--de", String(+a.toFixed(2)), "--ate", String(+b.toFixed(2)), "--passo", "0.1"], { tempoMax: 10 * 60_000 });
        const finos = JSON.parse(out.trim().split("\n").pop()).rostos;
        if (finos.length) rostos = [...rostos.filter((r) => r[0] < a || r[0] > b), ...finos].sort((x, y) => x[0] - y[0]);
      } catch (e) { trab?.avisos.push(`rastreio de ${m.nome ?? m.arquivo}: ${String(e?.message ?? e).slice(0, 120)}`); }
    }
    const [res] = aplicarVarias(lerP(id), [{ tipo: "rostos_da_midia", midia: m.id, rostos }], "estudio");
    gravarP(res.projeto);
  }
}
async function garantirRostos(id, trab) {
  const p = lerP(id);
  const usados = new Set([...p.conteudo.pedacos.map((x) => x.midia), ...p.conteudo.apoios.map((x) => x.midia)]);
  const faltam = p.midias.filter((m) => m.tipo === "video" && usados.has(m.id) && !Array.isArray(m.rostos));
  for (const m of faltam) {
    try {
      if (trab) trab.etapa = "olhando onde está o rosto";
      const out = await rodar("nice", [...BAIXA, PYTHON, join(AQUI, "analise/rostos.py"), "--midia", join(pasta(id), "midias", m.arquivo)], { tempoMax: 15 * 60_000 });
      const medida = JSON.parse(out.trim().split("\n").pop());
      // as medidas vêm já com o giro do celular: corrige a mídia antiga, que entrou com largura e altura trocadas
      const [res] = aplicarVarias(lerP(id), [{ tipo: "rostos_da_midia", midia: m.id, rostos: medida.rostos, largura: medida.largura, altura: medida.altura }], "estudio");
      gravarP(res.projeto);
    } catch (e) { trab?.avisos.push(`rosto de ${m.nome ?? m.arquivo}: ${String(e?.message ?? e).slice(0, 120)}`); }
  }
}

async function renderizar(id, modo, janela, trab, { projetoArq, prefixo, registrar = true, comTexto = false } = {}) {
  const dir = pasta(id);
  const nome = `${prefixo ?? modo}${janela ? `-${janela.de}-${janela.ate}` : ""}-${Date.now().toString(36)}.mp4`;
  const saida = join(dir, "saidas", nome);
  const versao = trab.etapa?.startsWith("versão");
  // voz limpa dos trechos que a montagem usa (só o que ainda falta; vídeo antigo, de antes de 09/10, é refeito)
  try {
    const p = lerP(id);
    // sempre (é feito uma vez e guardado): o "Tirar ruído" pode estar ligado só numa cena; o motor decide trecho a trecho
    for (const mid of new Set(p.conteudo.pedacos.map((x) => x.midia))) { const m = p.midias.find((x) => x.id === mid); if (m) await limparVoz(id, m.arquivo, versao ? null : trab); }
  } catch (e) { trab.avisos.push(`limpeza do som: ${String(e?.message ?? e).slice(0, 160)}`); }
  if (!projetoArq) await garantirRostos(id, versao ? null : trab);
  if (!projetoArq) await garantirRastreio(id, versao ? null : trab);
  if (!versao) { trab.etapa = `gerando ${modo}`; trab.pct = 0; }
  const args = [join(AQUI, "motor.mjs"), "--projeto", projetoArq ?? join(dir, "projeto.json"), "--midias", join(dir, "midias"), "--recortes", join(dir, "recortes"), "--limpas", join(dir, "limpas"), "--saida", saida,
    "--modo", modo, "--fontes", FONTES, "--threads", THREADS, "--nice", "0", "--trabalho", join(dir, `tmp-${trab.id}${prefixo ? `-${prefixo}` : ""}`)];
  if (janela) args.push("--de", String(janela.de), "--ate", String(janela.ate));
  // versões: o % do trabalho é o da lista (versão i de n), não o de cada render
  const out = await rodar(process.execPath, args, { tempoMax: 60 * 60_000, aoLer: versao ? undefined : lerProgresso(trab, { prefixo: `gerando ${modo}: ` }) });
  const medida = JSON.parse(out.trim().split("\n").filter((l) => !l.startsWith("PROGRESSO ")).pop());
  if (prefixo) rmSync(join(dir, `tmp-${trab.id}-${prefixo}`), { recursive: true, force: true }); // versões: cada uma na sua pasta, apagada no fim
  if (!registrar) return { arquivo: `saidas/${nome}`, url: `${base(id)}/saidas/${nome}`, segundos: medida.segundos_total };
  const estado = lerJson(join(dir, "estado-saidas.json"), {});
  const capa = medida.capa ? `saidas/${basename(medida.capa)}` : null; // capa (04/10): sai junto com a final
  // 08/10: o tempo de cada etapa do motor fica guardado (imagem, legenda, cenas, junção) para saber onde o render pesa
  estado[modo] = { arquivo: `saidas/${nome}`, quando: new Date().toISOString(), segundos: medida.segundos_total, janela: janela ?? null, ...(capa ? { capa } : {}),
    ...(Array.isArray(medida.etapas) ? { etapas: medida.etapas.map((e) => ({ etapa: e.etapa, segundos: e.segundos })) } : {}) };
  writeFileSync(join(dir, "estado-saidas.json"), JSON.stringify(estado));
  // comTexto (14/11): o que o motor mediu do texto na tela, só para quem vai conferir (não vai no resultado do trabalho)
  return { arquivo: `saidas/${nome}`, url: `${base(id)}/saidas/${nome}`, segundos: medida.segundos_total, ...(capa ? { capa: `${base(id)}/${capa}` } : {}), ...(comTexto ? { texto: medida.texto ?? null } : {}) };
}

/** Proposta da etapa 2 (preset + efeitos) ou 3 (som e acabamento): a pessoa escolhe no cartão antes de o agente aplicar. */
/** A trilha proposta por baixo da voz (19/11): os primeiros 10 s do vídeo, numa CÓPIA do projeto com a música no
 *  volume da casa. O projeto não muda; o trecho sai em segundo plano (meia resolução) e o cartão toca quando fica pronto. */
function misturaDaProposta(p, item, autor, pessoa) {
  try {
    const temFala = p.conteudo.pedacos.some((x) => p.midias.find((m) => m.id === x.midia)?.transcricao.length);
    const dir = pasta(p.id), origem = join(PASTA_DA_BIBLIOTECA, item.arquivo), duracao = linhaDoTempo(p).duracao;
    if (!temFala || !(duracao > 2) || !existsSync(origem)) return null;
    const destino = join(dir, "midias", item.arquivo);
    if (!existsSync(destino)) { try { linkSync(origem, destino); } catch { copyFileSync(origem, destino); } }
    let pv = p, midia = p.midias.find((m) => m.arquivo === item.arquivo)?.id;
    if (!midia) { const [r] = aplicarVarias(pv, [{ tipo: "adicionar_midia", midia: { arquivo: item.arquivo, nome: item.nome, tipo: "audio", duracao: item.duracao } }], autor); pv = r.projeto; midia = r.criado; }
    const volume = Math.min(0.05, medidasDoGosto(pessoa).musica_max ?? 1);
    pv = aplicarVarias(pv, [{ tipo: "musica", musica: { midia, de: 0, volume, abaixa_na_voz: true } }], autor).at(-1).projeto;
    const chave = Date.now().toString(36), arq = join(dir, `tmp-mistura-${chave}.json`), nome = `mistura-${chave}.mp4`;
    writeFileSync(arq, JSON.stringify(pv));
    mkdirSync(join(dir, "saidas"), { recursive: true });
    enfileirar(p.id, "mistura", async (trab) => {
      try {
        trab.etapa = "trilha por baixo da voz";
        const r = await renderizar(p.id, "previa", { de: 0, ate: +Math.min(duracao, 10).toFixed(2) }, trab, { projetoArq: arq, prefixo: "mistura", registrar: false });
        renameSync(join(dir, r.arquivo), join(dir, "saidas", nome));
        return { arquivo: `saidas/${nome}` };
      } finally { rmSync(arq, { force: true }); }
    });
    return `${base(p.id)}/saidas/${nome}`;
  } catch { return null; }
}

/** O quadro que vira a capa, para a pessoa VER no cartão da etapa 3 (18/11): o quadro da mídia naquele segundo do
 *  vídeo final, pequeno, sem legenda nem efeitos (como a capa de verdade; o título entra por cima no final).
 *  Sai em segundo plano: o cartão recebe o endereço na hora e a imagem aparece quando fica pronta (menos de 1 s). */
function quadroDaCapaProposta(p, linha, t) {
  try {
    const ped = linha.pedacos.find((x) => t >= x.inicio && t < x.fim) ?? linha.pedacos[linha.pedacos.length - 1];
    const m = ped && p.midias.find((x) => x.id === ped.midia);
    if (!m || (m.tipo !== "video" && m.tipo !== "imagem")) return null;
    const dir = pasta(p.id), original = join(dir, "midias", m.arquivo), arq = existsSync(proxyDe(p.id, m.arquivo)) ? proxyDe(p.id, m.arquivo) : original;
    if (!existsSync(arq)) return null;
    mkdirSync(join(dir, "saidas"), { recursive: true });
    const nome = `capa-proposta-${Date.now().toString(36)}.jpg`;
    void rodar("ffmpeg", ["-v", "error", "-y", ...(m.tipo === "video" ? ["-ss", String(Math.max(0, +midiaEm(ped, Math.max(ped.inicio, Math.min(t, ped.fim - 0.05))).toFixed(2)))] : []), "-i", arq, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", join(dir, "saidas", nome)], { tempoMax: 30_000 }).catch(() => {});
    return `${base(p.id)}/saidas/${nome}`;
  } catch { return null; }
}

/** Capa no copiar estilo (03/12, 3º teste: a capa do cartão era o quadro cru, sem o título do estilo que a pessoa
 *  aprovou). A foto do cartão é a edição de verdade naquele segundo (título, selo, logo), medida pelo raio-x do texto:
 *  sem texto grande de efeito na tela, a proposta volta pedindo outro segundo. O final usa esse mesmo quadro. */
async function capaComEfeitos(p, t) {
  const dir = pasta(p.id), tmp = join(dir, `.capa-${randomUUID().slice(0, 6)}`);
  mkdirSync(tmp, { recursive: true }); mkdirSync(join(dir, "saidas"), { recursive: true });
  try {
    const arq = join(tmp, "projeto.json"); writeFileSync(arq, JSON.stringify(p));
    const [m] = momentosParaOlhar(linhaDoTempo(p), { tempos: [t] });
    const nome = `capa-proposta-${Date.now().toString(36)}.jpg`;
    const medida = await fotoDaEdicao(p.id, arq, { ...m, rotulo: "" }, p.saida.fps || 30, join(dir, "saidas", nome), 360, Date.now() + 60_000, join(tmp, "t"), 45_000, true);
    return { url: `${base(p.id)}/saidas/${nome}`, titulo: capaTemTitulo(medida?.amostra ?? null, { aspecto: (p.saida.altura || 1920) / (p.saida.largura || 1080) }) };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
async function proporComCapa(c, autor) {
  const item = Number(c.etapa) === 3 && Array.isArray(c.propostas) ? c.propostas.find((x) => Number(x?.capa) > 0) : null;
  if (!item) return acaoPropor(c, autor);
  const p = lerP(c.projeto), ce = lerCE(p);
  if (!ce || ce.saiu) return acaoPropor(c, autor);
  // sem a foto da edição, não volta ao quadro cru calado (era o defeito): tenta mais uma vez e, se não der, recusa
  let foto = null, erro = null;
  for (let i = 0; i < 2 && !foto; i++) { try { foto = await capaComEfeitos(p, Number(item.capa)); } catch (e) { erro = e; console.error("capa com efeitos:", e?.message ?? e); } }
  if (!foto) throw Error(`não consegui fotografar a capa com o estilo (${String(erro?.message ?? erro).slice(0, 120)}). Chame propor de novo em instantes; se repetir, avise a pessoa.`);
  if (foto?.titulo === false) throw Error(`a capa em ${Number(item.capa)} s não tem o título do estilo na tela (o raio-x não achou texto grande de efeito nesse quadro). No copiar estilo a capa é um quadro com o título inteiro, como nos quadros aprovados: ache o segundo com acao olhar (tempos) e chame propor de novo com capa = esse segundo.`);
  return acaoPropor({ ...c, __capa_ver: foto.url }, autor);
}
/** No copiar estilo a capa do final é o quadro do próprio vídeo pronto (com o título no estilo), não o quadro cru com o
 *  título genérico por cima. Troca o arquivo da capa que o motor gerou. */
async function capaDoVideoFinal(id, arquivoFinal) {
  const p = lerP(id), ce = lerCE(p), capa = p.conteudo.capa;
  if (!ce || ce.saiu || !capa || capa.midia || !(Number(capa.tempo) >= 0)) return;
  const estado = lerJson(join(pasta(id), "estado-saidas.json"), {});
  if (!estado.final?.capa || estado.final.arquivo !== arquivoFinal) return;
  await rodar("ffmpeg", ["-v", "error", "-y", "-ss", String(capa.tempo), "-i", join(pasta(id), arquivoFinal), "-frames:v", "1", "-q:v", "2", join(pasta(id), estado.final.capa)], { tempoMax: 60_000 });
}

function acaoPropor(c, autor = "cora") {
  const etapa = Number(c.etapa);
  if (etapa !== 2 && etapa !== 3) throw Error("etapa: 2 (visual) ou 3 (som e acabamento)");
  const p = lerP(c.projeto);
  if (!p.conteudo.pedacos.length) throw Error("o projeto ainda não tem montagem: a etapa 1 (montar) vem antes");
  // etapa 2 (08/10): roteiro visual — cada item com funcao, recurso, visual e de (src/lib/video/roteiro-visual.ts)
  let itens, roteiro = null;
  if (etapa === 2) {
    const v = validarRoteiro(Array.isArray(c.propostas) ? c.propostas : [], linhaDoTempo(p));
    if (v.erros.length) throw Error(`roteiro visual com problema, corrija e chame propor de novo (critérios na skill dnos-estudio-direcao; acao momentos aponta os momentos fortes da fala): ${v.erros.join(" · ")}`);
    itens = v.itens; roteiro = { autor, itens: v.itens.map(({ n, funcao, recurso, modelo, visual, de }) => ({ n, funcao, recurso, ...(modelo ? { modelo } : {}), visual, de })) };
  } else {
    // 18/11 (pedido do Rodrigo: "fica muito ruim saber o que ela vai fazer sem exemplos ou visual ou áudio"): cada item
    // de som leva o que a pessoa pode OUVIR no cartão (a trilha escolhida, o efeito sonoro) e a capa leva o quadro.
    const bib = lerBiblioteca(), linha3 = linhaDoTempo(p);
    itens = (Array.isArray(c.propostas) ? c.propostas : []).map((x) => {
      const item = { texto: String(x?.texto ?? "").trim().slice(0, 160), onde: String(x?.onde ?? "").trim().slice(0, 60) };
      const mu = String(x?.musica ?? "").trim(), so = String(x?.som ?? "").trim(), capa = Number(x?.capa);
      if (mu) {
        const m = bib.find((y) => y.id === mu);
        if (!m) throw Error(`música ${mu} não está na biblioteca: escolha uma em acao musicas (filtre por humor) e mande o id dela no item da trilha`);
        item.ouvir = { tipo: "musica", nome: [m.nome, m.artista].filter(Boolean).join(" · ").slice(0, 80), url: `${base(p.id)}/biblioteca/${m.arquivo}` };
        // 19/11: e a faixa por baixo da voz, nos primeiros segundos do vídeo (a mistura, que é o que a pessoa vai ouvir)
        const mistura = misturaDaProposta(p, m, autor, pessoaEfetiva(c));
        if (mistura) item.mistura = mistura;
      } else if (so) {
        const s = SONS_DE_EFEITO[so];
        if (!s) throw Error(`efeito sonoro ${so} não existe: os ids vêm em acao catalogo (efeitos_sonoros)`);
        item.ouvir = { tipo: "som", nome: String(s.nome ?? so).slice(0, 60), url: `${base(p.id)}/efeito-sonoro/${so}.m4a` };
      }
      if (Number.isFinite(capa) && capa > 0) { const ver = c.__capa_ver ?? quadroDaCapaProposta(p, linha3, capa); if (ver) item.ver = ver; }
      return item;
    }).filter((x) => x.texto).slice(0, 12);
    if (!itens.length) throw Error("mande propostas: o que você quer fazer nesta etapa, um item por linha (texto e onde: cena e tempo)");
    // proposta de som só em texto não dá para aprovar: a trilha tem de vir escolhida, para a pessoa ouvir
    const falaDeTrilha = (t) => /trilha|m[uú]sica/i.test(t) && !/sem (trilha|m[uú]sica)/i.test(t);
    if (itens.some((x) => falaDeTrilha(x.texto)) && !itens.some((x) => x.ouvir?.tipo === "musica") && c.confirmar !== true && c.confirmar !== "sim")
      throw Error("a proposta fala de trilha mas não traz a música: escolha uma em acao musicas (pelo humor) e mande o id em musica no item da trilha, para a pessoa OUVIR no cartão antes de aprovar. Em cada item de efeito sonoro mande som = id do efeito (catalogo: efeitos_sonoros); no item da capa, capa = segundo do quadro. Se a pessoa já escolheu a trilha em texto, repita com confirmar sim.");
  }
  const pedido = p.briefing?.estilo_de_edicao;
  if (etapa === 2 && pedido && ESTILOS_DE_EDICAO[pedido] && p.conteudo.estilo.edicao !== pedido)
    throw Error(`a pessoa pediu o estilo de edição "${pedido}": aplique antes com acao estilo_de_edicao (estilo "${pedido}") e só então proponha a etapa 2; os presets do cartão viram ajuste fino por cima do estilo`);
  const ids = (Array.isArray(c.presets) ? c.presets : String(c.presets ?? "").split(",")).map((x) => String(x).trim()).filter(Boolean);
  const presets = etapa === 2 ? ids.map((id) => ESTILOS_DE_VIDEO[id]).filter(Boolean).slice(0, 3).map((e) => ({ id: e.id, nome: e.nome, descricao: e.descricao })) : [];
  if (etapa === 2 && ids.length && !presets.length) throw Error(`preset desconhecido: ${ids.join(", ")} (a lista vem em catalogo)`);
  let novo = comEtapa(p, etapa, etapa - 1);
  if (roteiro) novo = { ...novo, briefing: { ...(novo.briefing ?? {}), roteiro_visual: roteiro } };
  // kit do vídeo (14/11): declarado junto do roteiro, vale já (a amostra sai com a letra e a cor dele) e vai no cartão
  if (etapa === 2 && c.kit !== undefined) novo = aplicarVarias(novo, [{ tipo: "kit", kit: c.kit }], autor).at(-1).projeto;
  gravarP(novo);
  // miniatura de cada preset (05/10): um quadro do vídeo com o preset aplicado, num momento com legenda na tela.
  // Sai em segundo plano; o cartão mostra cada uma quando fica pronta (estado.json, "miniatura-<preset>").
  const desde = new Date().toISOString();
  if (presets.length) gerarMiniaturas(novo, presets.map((x) => x.id));
  return { ok: true, etapa,
    cartao: blocoDoCartao({ tipo: "proposta", projeto: p.id, nome: p.nome, presets, itens, editor: linkDoEditor(p.id), ...etapaDoCartao(novo),
      ...(etapa === 2 && kitParaOCartao(novo, roteiro) ? { kit: kitParaOCartao(novo, roteiro) } : {}),
      ...(presets.length ? { estado_url: `${base(p.id)}/estado.json`, miniaturas_desde: desde } : {}) }),
    instrucao: "cole o cartao na sua resposta, como está, e PARE: a pessoa escolhe no cartão (preset e itens marcados) e responde; só então aplique e gere " + (etapa === 2 ? "a amostra" : "o final")
      + (etapa === 2 && !p.conteudo.estilo.edicao ? ". Se a pessoa pediu um estilo de edição (documentario, aula, agressivo, viral) e você ainda não aplicou, aplique com acao estilo_de_edicao antes da amostra" : "") };
}

/** Transcreve de novo um trecho (05/10): o Whisper no arquivo inteiro às vezes engole uma repetição ou um
 *  tropeço e estica a palavra seguinte por cima. Troca as palavras do trecho no projeto (com desfazer) e devolve
 *  as novas; espera até ~50 s, depois disso o agente acompanha pelo estado. */
async function acaoRetranscrever(c, autor) {
  const p = lerP(c.projeto);
  const m = p.midias.find((x) => x.id === (c.midia || p.midias.find((y) => y.transcricao.length)?.id));
  if (!m) throw Error("mídia não encontrada (ids em ler)");
  const de = Math.max(0, Number(c.de)), ate = Math.min(m.duracao, Number(c.ate));
  if (!(ate > de) || ate - de > 90) throw Error("de e ate em segundos DA MÍDIA, de < ate, no máximo 90 s (pegue 1 s antes e depois do trecho suspeito)");
  const ped = lerJson(join(pasta(p.id), "pedido.json"), {}) ?? {};
  const t = enfileirar(p.id, "retranscricao", async (trab) => {
    trab.etapa = `transcrevendo ${de.toFixed(1)}–${ate.toFixed(1)} s`;
    const out = await rodar(PYTHON, [join(AQUI, "analise/retranscrever.py"), "--midia", join(pasta(p.id), "midias", m.arquivo), "--de", String(de), "--ate", String(ate),
      "--modelo", MODELO_FALA, "--termos", ped.termos || "Health & Safety", "--threads", THREADS], { tempoMax: 10 * 60_000 });
    const r = JSON.parse(out.trim().split("\n").pop());
    const atual = lerP(p.id); // pode ter mudado enquanto esperava na fila
    const [res] = aplicarVarias(atual, [{ tipo: "trocar_transcricao", midia: m.id, de, ate, palavras: r.palavras }], autor || "estudio");
    gravarP(res.projeto);
    return { midia: m.id, de, ate, resumo: res.resumo, palavras: res.projeto.midias.find((x) => x.id === m.id).transcricao.filter((w) => w.ate > de && w.de < ate) };
  });
  const limite = Date.now() + 50_000;
  while ((t.estado === "na_fila" || t.estado === "rodando") && Date.now() < limite) await new Promise((r) => setTimeout(r, 1000));
  if (t.estado === "pronto") return { ok: true, ...t.saida, proximo: "corte o que não deve ficar com operar → apagar_fala (midia, de, ate em segundos da mídia), usando estes tempos; a legenda já usa as palavras novas" };
  if (t.estado === "erro") throw Error(t.erro);
  return { trabalho: t.id, estado: t.estado, proximo: "chame estado com este trabalho e esperar 50" };
}

// ---------- revisor e exame de trecho (05/10): o que a transcrição sozinha não vê (lib/video/revisao.ts, analise/examinar.py)
/** Tudo o que muda o vídeo gerado: hashDaMontagem só vê os cortes. */
const edicaoDe = (p) => createHash("sha1").update(JSON.stringify([p.saida, p.conteudo])).digest("hex");
const hashDaMontagem = (p) => createHash("sha1").update(JSON.stringify(linhaDoTempo(p).pedacos.map((x) => [x.midia, x.de, x.ate, x.velocidade ?? 1]))).digest("hex").slice(0, 12);

/** Folha com um quadro por item (mídia + segundo da mídia), com o rótulo escrito no canto. */
// 08/10: quadros menores (230–260 px, -q:v 6): a folha ia inteira para o contexto do agente a cada olhada (até
// 680 KB) e encheu a conversa da Cora (185 mil tokens). Rosto, olhos e texto na tela continuam legíveis.
async function folhaDeQuadros(p, itens, prefixo) {
  if (!itens.length) return null;
  const tmp = join(pasta(p.id), `.folha-${randomUUID().slice(0, 6)}`);
  mkdirSync(tmp, { recursive: true });
  try {
    for (const [i, it] of itens.entries()) {
      const m = p.midias.find((x) => x.id === it.midia);
      if (!m) continue;
      const arq = existsSync(proxyDe(p.id, m.arquivo)) ? proxyDe(p.id, m.arquivo) : join(pasta(p.id), "midias", m.arquivo);
      const saida = join(tmp, `q${String(i).padStart(2, "0")}.jpg`);
      const rotulo = String(it.rotulo).replace(/[':\\%]/g, " ").slice(0, 40);
      const quadro = (vf) => rodar("ffmpeg", ["-v", "error", "-y", "-ss", String(it.t), "-i", arq, "-frames:v", "1", "-vf", vf, saida], { tempoMax: 60_000 });
      try { await quadro(`scale=230:-2,drawtext=text='${rotulo}':x=5:y=5:fontsize=15:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=4`); }
      catch { await quadro("scale=230:-2"); }
    }
    const n = readdirSync(tmp).length;
    if (!n) return null;
    const colunas = n <= 3 ? n : n <= 6 ? 3 : 4, linhas = Math.ceil(n / colunas);
    const nome = `${prefixo}-${Date.now().toString(36)}.jpg`, folha = join(pasta(p.id), "saidas", nome);
    await rodar("ffmpeg", ["-v", "error", "-y", "-framerate", "1", "-i", join(tmp, "q%02d.jpg"), "-vf", `tile=${colunas}x${linhas}:padding=6:color=black`, "-frames:v", "1", "-q:v", "6", folha], { tempoMax: 60_000 });
    return { url: `${base(p.id)}/saidas/${nome}`, b64: readFileSync(folha).toString("base64") };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/** Folha de quadros de um vídeo já gerado (saidas/…): o que a pessoa vai ver. Mesmo tamanho pequeno das outras folhas. */
async function folhaDoGerado(id, arquivoRel, itens, prefixo) {
  if (!itens.length) return null;
  const arq = join(pasta(id), arquivoRel), tmp = join(pasta(id), `.conf-${randomUUID().slice(0, 6)}`);
  // 29/10: cena animada longa manda até 24 quadros (um por segundo + trocas); acima de 12, quadro menor e 6 por linha,
  // para a folha não pesar mais na conversa do agente
  const largura = itens.length > 12 ? 170 : 230, letra = itens.length > 12 ? 13 : 15;
  mkdirSync(tmp, { recursive: true });
  try {
    for (const [i, it] of itens.entries()) {
      const saida = join(tmp, `q${String(i).padStart(2, "0")}.jpg`), rotulo = String(it.rotulo).replace(/[':\\%]/g, " ").slice(0, 30);
      const quadro = (vf) => rodar("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, it.t)), "-i", arq, "-frames:v", "1", "-vf", vf, saida], { tempoMax: 60_000 });
      try { await quadro(`scale=${largura}:-2,drawtext=text='${rotulo}':x=4:y=4:fontsize=${letra}:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=3`); }
      catch { await quadro(`scale=${largura}:-2`); }
    }
    const n = readdirSync(tmp).length;
    if (!n) return null;
    const colunas = n <= 3 ? n : n <= 6 ? 3 : n <= 12 ? 4 : 6, linhas = Math.ceil(n / colunas);
    const nome = `${prefixo}-${Date.now().toString(36)}.jpg`, folha = join(pasta(id), "saidas", nome);
    await rodar("ffmpeg", ["-v", "error", "-y", "-framerate", "1", "-i", join(tmp, "q%02d.jpg"), "-vf", `tile=${colunas}x${linhas}:padding=6:color=black`, "-frames:v", "1", "-q:v", "6", folha], { tempoMax: 60_000 });
    return { arquivo: `saidas/${nome}`, url: `${base(id)}/saidas/${nome}` };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/** Roda o examinar.py nas janelas de cada mídia (segundos da mídia). */
async function examinarJanelas(p, janelas, { retranscrever = false } = {}) {
  const ped = lerJson(join(pasta(p.id), "pedido.json"), {}) ?? {};
  const porMidia = new Map();
  for (const j of janelas) porMidia.set(j.midia, [...(porMidia.get(j.midia) ?? []), j]);
  const saida = [];
  for (const [midia, js] of porMidia) {
    const m = p.midias.find((x) => x.id === midia);
    if (!m || (m.tipo !== "video" && m.tipo !== "audio")) continue;
    const arq = join(pasta(p.id), `tmp-janelas-${randomUUID().slice(0, 6)}.json`);
    writeFileSync(arq, JSON.stringify(js.map((j, i) => ({ id: `j${i}`, de: j.de, ate: j.ate }))));
    try {
      const out = await rodar(PYTHON, [join(AQUI, "analise/examinar.py"), "--midia", join(pasta(p.id), "midias", m.arquivo), "--janelas", arq,
        ...(retranscrever ? ["--retranscrever", "--modelo", MODELO_FALA, "--termos", ped.termos || "Health & Safety"] : []), "--threads", THREADS], { tempoMax: 20 * 60_000 });
      for (const x of JSON.parse(out.trim().split("\n").pop())) saida.push({ ...x, midia });
    } finally { rmSync(arq, { force: true }); }
  }
  return saida;
}

const TIPOS_DA_REVISAO = { som_sem_fala: "som sem fala", rosto_virou: "rosto virou", olhos_fechados: "olhos fechados", corte_no_meio: "corte no meio", palavra_esticada: "fala engolida", silencio: "silêncio" };
/** Pente fino na montagem atual (cacheado por montagem): pontos + folha com um quadro de cada. */
async function revisarProjeto(id) {
  const p = lerP(id), hash = hashDaMontagem(p), arq = join(pasta(id), "revisao.json");
  const antes = lerJson(arq, null);
  if (antes?.hash === hash) return antes;
  const linha = linhaDoTempo(p);
  const sinais = await examinarJanelas(p, linha.pedacos.map((x) => ({ midia: x.midia, de: Math.max(0, x.de - 0.3), ate: x.ate + 0.3 })));
  const limiar = Object.fromEntries(analises(id).map((a) => [a.midia, a.limiares?.som_db ?? -40]));
  const transcricao = Object.fromEntries(p.midias.map((m) => [m.id, m.transcricao]));
  const pontos = revisarMontagem(linha, transcricao, sinais, limiar).slice(0, 24);
  const folha = await folhaDeQuadros(p, pontos.slice(0, 12).map((x, i) => ({ midia: x.midia, t: (x.de + x.ate) / 2, rotulo: `${i + 1} ${fmtTempo(x.tempo)} ${TIPOS_DA_REVISAO[x.tipo]}` })), "revisao");
  const r = { hash, quando: new Date().toISOString(), pontos, folha: folha?.url ?? null };
  writeFileSync(arq, JSON.stringify(r));
  return { ...r, _imagem_b64: folha?.b64 };
}
const fmtTempo = (t) => `${Math.floor(t / 60)}.${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Palavras da fala que estão no vídeo (o meio dela cai num trecho), por mídia. */
function palavrasNoVideo(p) {
  const vistas = new Set();
  for (const m of p.midias) for (const w of m.transcricao) {
    const meio = (w.de + w.ate) / 2;
    if (p.conteudo.pedacos.some((x) => x.midia === m.id && meio >= x.de && meio <= x.ate)) vistas.add(`${m.id}:${w.de}`);
  }
  return vistas;
}
/** As palavras que passam no filtro, com as vizinhas juntas numa frase só. */
const emFrases = (p, fica) => p.midias.flatMap((m) => m.transcricao.map((w) => (fica(m, w) ? w.texto : "\n")).join(" ").split("\n").map((x) => x.trim()).filter(Boolean));
/** A fala que esta mudança tirou. Em 24/12/2026 a Cora removeu um trecho para "pôr a foto no lugar" e não percebeu que a frase foi junto (#2801). */
function falaQueSaiu(antes, depois) {
  const a = palavrasNoVideo(antes), d = palavrasNoVideo(depois);
  return emFrases(antes, (m, w) => a.has(`${m.id}:${w.de}`) && !d.has(`${m.id}:${w.de}`));
}
/** Fala que ficou de fora com o antes e o depois dela dentro: ou foi pedido, ou é buraco. O que saiu por erro ou repetição já tem motivo no cartão. */
function buracosNaFala(p, fora = []) {
  const no = palavrasNoVideo(p), ditas = semAcento(fora.map((f) => f.texto).join(" "));
  const entre = new Map(p.midias.map((m) => { const dentro = m.transcricao.filter((w) => no.has(`${m.id}:${w.de}`)); return [m.id, [dentro[0]?.de ?? Infinity, dentro.at(-1)?.de ?? -Infinity]]; }));
  return emFrases(p, (m, w) => !no.has(`${m.id}:${w.de}`) && w.de > entre.get(m.id)[0] && w.de < entre.get(m.id)[1]).filter((t) => semAcento(t) && !ditas.includes(semAcento(t)));
}

/** Cartão da montagem do jeito que o projeto está agora (a revisão passou). */
/** Modo direto (19/11): a pessoa pediu o vídeo pronto, sem parar na proposta do visual, na amostra nem na de som
 *  (briefing.direto no novo). A única parada é o corte. */
const modoDireto = (p) => p?.briefing?.direto === true || p?.briefing?.direto === "sim";

function cartaoDaMontagem(p) {
  const resumo = resumoDoProjeto(p), extra = lerJson(join(pasta(p.id), "montagem-extra.json"), {}) ?? {};
  const buracos = buracosNaFala(p, extra.fora);
  return blocoDoCartao({ tipo: "montagem", projeto: p.id, nome: p.nome, duracao: resumo.duracao,
    cenas: resumo.cenas.filter((x) => x.fim > x.inicio).map((x) => ({ nome: x.nome, inicio: x.inicio, fim: x.fim })),
    apoios: resumo.apoios.map((a) => ({ inicio: a.inicio, fim: a.fim, motivo: a.motivo })),
    perguntas: extra.perguntas ?? [], avisos: buracos.slice(0, 5).map((t) => `Ficou de fora no meio da fala: "${t.length > 140 ? `${t.slice(0, 140)}…` : t}"`).concat(buracos.length > 5 ? [`E mais ${buracos.length - 5} trechos da fala.`] : []), fora: extra.fora ?? [],
    estado_url: `${base(p.id)}/estado.json`, editor: linkDoEditor(p.id), conferido: [...(extra.conferido ?? []), "revisão de cada corte (som, rosto, palavras)"], ...etapaDoCartao(p),
    // modo direto (19/11): a pessoa pediu para ir direto ao final; o cartão oferece isso como o botão principal
    ...(modoDireto(p) ? { direto: true } : {}) });
}

/** Roda (ou reaproveita) a revisão e diz o próximo passo: corrigir os pontos ou colar o cartão. Espera até ~50 s. */
async function respostaDaRevisao(id, { confirmar, autor } = {}) {
  const pular = confirmar === true || confirmar === "sim";
  let r = null, trabalho = null;
  const p0 = lerP(id), cache = lerJson(join(pasta(id), "revisao.json"), null);
  if (cache?.hash === hashDaMontagem(p0)) r = cache;
  else {
    const t = [...trabalhos.values()].find((x) => x.projeto === id && x.tipo === "revisao" && (x.estado === "na_fila" || x.estado === "rodando"))
      ?? enfileirar(id, "revisao", async (trab) => { trab.etapa = "revisando cada corte"; const x = await revisarProjeto(id); delete x._imagem_b64; return x; });
    const limite = Date.now() + 50_000;
    while ((t.estado === "na_fila" || t.estado === "rodando") && Date.now() < limite) await new Promise((ok) => setTimeout(ok, 1000));
    if (t.estado === "erro") throw Error(`a revisão falhou: ${t.erro}`);
    if (t.estado === "pronto") r = lerJson(join(pasta(id), "revisao.json"), null); else trabalho = t.id;
  }
  if (!r) return { pendente: true, trabalho, instrucao: "A revisão dos cortes ainda está rodando. Chame revisar com este projeto daqui a pouco (ela continua de onde está); não mostre a montagem antes." };
  const p = lerP(id);
  const etapa1 = !p.etapa || p.etapa.atual === 1;
  const img = r.folha && !r._imagem_b64 ? (() => { try { return readFileSync(join(pasta(id), "saidas", basename(r.folha))).toString("base64"); } catch { return undefined; } })() : r._imagem_b64;
  if (r.pontos.length && !pular) {
    return { pendente: true, revisao: { pontos: r.pontos.map((x, i) => ({ n: i + 1, ...x, tempo_no_video: fmtTempo(x.tempo) })), folha: r.folha }, ...(img ? { _imagem_b64: img } : {}),
      instrucao: "AINDA NÃO MOSTRE. O revisor achou estes pontos nos cortes (a imagem tem um quadro de cada, na ordem). Para cada um: olhe (examinar no trecho, se precisar) e corrija com a sugestão, ou mantenha se estiver bom. Depois chame revisar de novo; se algum ponto deve ficar, chame revisar com confirmar sim e diga à pessoa numa linha o que manteve e por quê." };
  }
  if (etapa1) {
    enfileirar(id, "previa", (trab) => renderizar(id, "previa", undefined, trab));
    return { revisao: { pontos: [], mantidos: pular ? r.pontos.length : 0 }, cartao: cartaoDaMontagem(p),
      instrucao: "Cole o campo cartao na sua resposta, como está; a prévia de cada cena aparece sozinha. Diga numa linha o que conferiu (ex.: tirei um pigarro, corrigi dn.ia)." };
  }
  return { revisao: { pontos: [], mantidos: pular ? r.pontos.length : 0 }, limpo: true, proximo: "os cortes estão limpos: siga a etapa (amostra ou final)" };
}

async function acaoRevisar(c, autor) {
  if (!c.projeto) throw Error("mande projeto");
  return { ok: true, ...(await respostaDaRevisao(c.projeto, { confirmar: c.confirmar, autor })) };
}

/** Os "olhos" do agente num trecho (até 30 s da mídia): volume, rosto e olhos, e as palavras (de novo, se pedir). */
async function acaoExaminar(c) {
  const p = lerP(c.projeto);
  const m = p.midias.find((x) => x.id === (c.midia || p.midias[0]?.id));
  if (!m) throw Error("mídia não encontrada (ids em ler)");
  const de = Math.max(0, Number(c.de)), ate = Math.min(m.duracao, Number(c.ate));
  if (!(ate > de) || ate - de > 30) throw Error("de e ate em segundos DA MÍDIA, de < ate, no máximo 30 s");
  const re = c.retranscrever === true || c.retranscrever === "sim";
  const [x] = await examinarJanelas(p, [{ midia: m.id, de, ate }], { retranscrever: re });
  if (!x) throw Error("não consegui examinar essa mídia");
  const pal = (re ? x.palavras : m.transcricao.filter((w) => w.ate > de && w.de < ate)) ?? [];
  const limiar = analises(p.id).find((a) => a.midia === m.id)?.limiares?.som_db ?? -40;
  // linha do tempo em 0,2 s: volume (· baixo, ▪ fala, █ forte), rosto (R de frente, P perfil, - sem), olhos e a palavra da hora
  const linhas = [];
  for (let t = de; t < ate - 0.05; t = Math.round((t + 0.2) * 100) / 100) {
    const som = x.som.filter((a) => a.t >= t && a.t < t + 0.2), db = som.length ? Math.max(...som.map((a) => a.db)) : -99;
    const r = x.rosto.find((a) => Math.abs(a.t - t) < 0.1);
    const w = pal.find((k) => t + 0.1 >= k.de && t + 0.1 < k.ate);
    linhas.push(`${t.toFixed(1)} ${db > limiar + 12 ? "█" : db > limiar + 4 ? "▪" : "·"} ${db.toFixed(0)}dB ${r ? (r.rosto ? `R olhos:${r.olhos}` : r.perfil ? "P" : "-") : "?"}${w ? ` "${w.texto}"` : ""}`);
  }
  const n = Math.min(12, Math.max(4, Math.round((ate - de) / 0.5)));
  const tempos = Array.from({ length: n }, (_, i) => +(de + ((ate - de) * (i + 0.5)) / n).toFixed(2));
  const folha = await folhaDeQuadros(p, tempos.map((t) => ({ midia: m.id, t, rotulo: `${t.toFixed(1)}s` })), `examinar-${m.id}`);
  return { ok: true, midia: m.id, de, ate, limiar_de_silencio_db: limiar, palavras: pal, ...(re ? { retranscrito: true } : {}),
    linha_do_tempo: linhas.join("\n"), leitura: "· silêncio, ▪ fala, █ som forte; R rosto de frente (olhos abertos detectados: 0–2; 0 fora da fala = olho fechado ou careta), P perfil, - sem rosto. Quadros na imagem, em ordem.",
    imagem: folha?.url, ...(folha ? { _imagem_b64: folha.b64 } : {}) };
}

function gerarMiniaturas(p, ids) {
  const linha = linhaDoTempo(p);
  // um momento com legenda: a primeira palavra depois de 1 s (o começo costuma ter o título de abertura)
  const w = linha.legenda.find((x) => x.inicio >= 1) ?? linha.legenda[0];
  const tempo = Math.min(Math.max(0, (w?.inicio ?? 1) + 0.15), Math.max(0, linha.duracao - 0.4));
  enfileirar(p.id, "miniaturas", async (trab) => {
    const dir = pasta(p.id);
    for (const [i, id] of ids.entries()) {
      trab.etapa = `miniatura ${i + 1} de ${ids.length}: ${id}`; trab.pct = Math.round((100 * i) / ids.length);
      const arq = join(dir, `tmp-mini-${trab.id}-${id}.json`);
      try {
        writeFileSync(arq, JSON.stringify(projetoDaVersao(p, [{ tipo: "estilo_de_video", estilo: id }], "estudio", id)));
        const r = await renderizar(p.id, "amostra", { de: tempo, ate: Math.min(linha.duracao, tempo + 0.4) }, trab, { projetoArq: arq, prefixo: `tmp-mini-${id}`, registrar: false });
        const video = join(dir, r.arquivo), nomeImg = `miniatura-${id}-${Date.now().toString(36)}.jpg`;
        await rodar("ffmpeg", ["-v", "error", "-y", "-i", video, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", join(dir, "saidas", nomeImg)], { tempoMax: 60_000 });
        rmSync(video, { force: true });
        const estado = lerJson(join(dir, "estado-saidas.json"), {});
        estado[`miniatura-${id}`] = { arquivo: `saidas/${nomeImg}`, quando: new Date().toISOString() };
        writeFileSync(join(dir, "estado-saidas.json"), JSON.stringify(estado));
      } catch (e) { trab.avisos.push(`${id}: ${String(e?.message ?? e).slice(0, 160)}`); }
      finally { rmSync(arq, { force: true }); }
    }
    return { miniaturas: ids.length };
  });
}

function acaoGerar(c) {
  const p = lerP(c.projeto);
  const modo = c.modo;
  if (modo === "cena") return gerarCena(p, c);
  if (!["previa", "amostra", "final"].includes(modo)) throw Error("modo: previa, amostra, final ou cena");
  // etapas (05/10): a proposta vem antes — amostra pede a da etapa 2, final pede a da 3. Projeto antigo (sem etapa)
  // e pedido de pular (confirmar sim) passam direto. A 1ª edição com etapas veio com a proposta escrita no texto.
  // vídeo só de motion (12/10): não há corte, fala nem preset de vídeo para escolher — gera direto, sem as
  // propostas das etapas 2 e 3 (o cartão de preset ficava preso em "gerando a imagem…" e o look mudava as cores da cena)
  const soMotion = lerJson(join(pasta(p.id), "pedido.json"), null)?.briefing?.so_motion === true;
  // 14/10: quem clica "Gerar final" no editor decidiu; as travas de proposta e revisão são o roteiro da Cora. Antes a
  // tela recebia "pendente" sem mostrar e ficava esperando um vídeo que nunca começava (o "loop" do Gerar final).
  const pular = c.confirmar === true || c.confirmar === "sim" || soMotion || c.da_tela === true || modoDireto(p);
  // copiar estilo (03/12): os quadros parados aprovados pela pessoa SÃO a aprovação do visual (etapa 2); sem isto a
  // amostra pedia o cartão da etapa 2 depois de ela já ter escolhido a versão
  const ceG = lerCE(p), visualAprovado = !!ceG && !ceG.saiu && !!ceG.aprovado;
  if (p.etapa && !pular && modo !== "previa") {
    const precisa = modo === "amostra" ? 2 : 3;
    if (p.etapa.atual < precisa && !(precisa === 2 && visualAprovado)) return { pendente: true, etapa: p.etapa.atual,
      instrucao: `Antes ${modo === "amostra" ? "da amostra" : "do final"}, a etapa ${precisa} pede a proposta no cartão: chame acao "propor" com etapa ${precisa}${precisa === 2 ? ", presets (2 ou 3 ids do catalogo)" : ""} e propostas (texto e onde), cole o cartao e espere a pessoa escolher. Não escreva a proposta em texto. Se a pessoa pediu para pular, chame gerar de novo com confirmar "sim".` };
  }
  if (p.etapa && !pular && modo === "final" && lerJson(join(pasta(p.id), "revisao.json"), null)?.hash !== hashDaMontagem(p))
    return { pendente: true, instrucao: "Os cortes mudaram desde a última revisão: chame revisar antes do final (ele vê tosse, careta, corte no meio de palavra). Com os pontos resolvidos, gere o final." };
  // 08/10: efeito com o texto de exemplo do modelo não vai para o vídeo; efeito que a Cora pôs fora do roteiro aprovado vira aviso
  const linhaAgora = modo !== "previa" ? linhaDoTempo(p) : null;
  const comPadrao = linhaAgora ? efeitosComTextoPadrao(linhaAgora) : [];
  if (comPadrao.length && !pular && !c.da_tela) return { pendente: true, texto_padrao: comPadrao,
    instrucao: `Estes efeitos estão com o texto de exemplo do modelo: ${comPadrao.join("; ")}. Troque pelo texto deste vídeo (ajustar_efeito → campos_motion, ou o campo do efeito) e gere de novo.` };
  const rv = p.briefing?.roteiro_visual;
  const fora = linhaAgora && rv?.itens?.length ? efeitosForaDoRoteiro(linhaAgora, rv.itens, rv.autor) : [];
  // "Exportar vídeo" do editor (14/10): o final pode ser só um trecho (de/até, em segundos)
  const trecho = modo === "final" && c.da_tela && Number.isFinite(Number(c.de)) && Number.isFinite(Number(c.ate)) && Number(c.ate) > Number(c.de)
    ? { de: Math.max(0, Number(c.de)), ate: Number(c.ate) } : undefined;
  const janela = modo === "amostra" ? { de: Number(c.de ?? 0), ate: Number(c.ate ?? 8) } : trecho;
  const leve = modo === "final" && c.da_tela && c.qualidade === "leve";
  // amostra = etapa 2 (o corte foi aprovado); final = etapa 3 entregue (as que foram puladas contam como aprovadas)
  // 14/10: final repetido não entra de novo na fila. A Dali pediu o mesmo final 4 vezes em 40 min porque não via o
  // andamento; da tela, qualquer final já na fila ou rodando devolve esse mesmo; do agente, só o que ainda espera
  // (o que já começou pode estar com a montagem antiga).
  if (modo === "final") {
    // rodando com a mesma edição também é o mesmo final (23/12/2026: o botão clicado duas vezes gerava duas vezes)
    const jaTem = [...trabalhos.values()].find((x) => x.projeto === p.id && x.tipo === "final" && (x.estado === "na_fila" || (x.estado === "rodando" && (c.da_tela || x.edicao === edicaoDe(p)))));
    if (jaTem) return { trabalho: jaTem.id, estado: jaTem.estado, ja_estava: true,
      na_fila_antes: jaTem.estado === "na_fila" ? fila.findIndex((x) => x.t.id === jaTem.id) + 1 : 0,
      proximo: "este final já estava na fila ou sendo gerado: acompanhe com estado; não peça de novo" };
  }
  // 14/10: exportar pelo editor (da_tela) não mexe nas etapas. Antes o final marcava as 3 como feitas e a régua do
  // "Organograma IA" mostrou "Som e acabamento ✓" sem a Cora ter feito; etapa feita é a aprovada no cartão.
  if (c.__ensaio) return { __ensaio_ok: true }; // as travas passaram: quem chamou confere por foto antes de gastar o render
  const comNova = c.da_tela ? null : modo === "amostra" ? comEtapa(p, Math.max(2, p.etapa?.atual ?? 1), 1) : modo === "final" ? comEtapa(p, 3, 3) : null;
  if (comNova) gravarP(comNova);
  const t = enfileirar(p.id, modo, async (trab) => {
    trab.edicao = edicaoDe(lerP(p.id));
    let r = await renderizar(p.id, modo, janela, trab, { comTexto: true });
    const { texto: textoMedido = null, ...semTexto } = r; r = semTexto;
    if (modo === "final" && !janela) { try { await capaDoVideoFinal(p.id, r.arquivo); } catch (e) { trab.avisos.push(`capa do copiar estilo: ${String(e?.message ?? e).slice(0, 160)}`); } }
    if (leve) r = await versaoLeve(p.id, r, trab);
    const dadosDoCartao = { tipo: modo === "final" ? "final" : "amostra", projeto: p.id, nome: p.nome, url: r.url,
      janela: janela ?? null, editor: linkDoEditor(p.id), ...etapaDoCartao(comNova ?? p) };
    // 08/10 (passo 4 da direção): amostra e final do agente passam pela conferência antes de virar cartão. O serviço
    // tira um quadro no meio de cada efeito do vídeo gerado e mede o que dá para medir; o cartão sai pelo acao conferir.
    if (modo !== "previa" && !c.da_tela) {
      try {
        const agora = lerP(p.id);
        const temFala = agora.conteudo.pedacos.some((x) => agora.midias.find((m) => m.id === x.midia)?.transcricao.length);
        const conf = conferenciaAutomatica(linhaDoTempo(agora), janela ?? null, agora.briefing?.roteiro_visual ?? null,
          { musica: agora.conteudo.musica?.volume ?? null, temFala, gosto: medidasDoGosto(pessoaDoVideo(agora) ?? c.pessoa),
            referencias: (() => { const f = faixasDasReferencias(pessoaDoVideo(agora) ?? c.pessoa); return f ? { ...f, atual: medidasDaEdicao(agora) } : undefined; })(),
            texto: textoMedido, ritmo: ritmoDoEstilo(agora.conteudo.estilo?.edicao), kit: kitDoProjeto(agora), legenda: { preset: agora.conteudo.estilo?.preset } });
        // tela de produto (29/11): texto encostando na borda do cartão = área cortando palavra; mede no vídeo gerado
        try { conf.avisos.push(...await bordasDasTelas(agora, join(pasta(p.id), r.arquivo), janela)); } catch { /* aviso é extra */ }
        try { conf.avisos.push(...await telasPequenas(agora)); } catch { /* aviso é extra */ }
        trab.etapa = "tirando os quadros da conferência";
        const folha = await folhaDoGerado(p.id, r.arquivo, conf.quadros.map((q) => ({ t: q.t - (janela?.de ?? 0), rotulo: q.rotulo })), `conferencia-${modo}`);
        return { ...r, conferencia: { folha: folha?.url ?? null, folha_arquivo: folha?.arquivo ?? null, quadros: conf.quadros, avisos: conf.avisos }, cartao_reservado: dadosDoCartao };
      } catch (e) { trab.avisos.push(`conferência: ${String(e?.message ?? e).slice(0, 160)}`); }
    }
    return { ...r, cartao: blocoDoCartao(dadosDoCartao) };
  });
  // vídeo longo: a Cora encerra dizendo que avisa, e só o motor sabe quando acabou. Quem pediu pela tela já vê o andamento.
  if ((modo === "final" || modo === "amostra") && !c.da_tela) t.avisar = true;
  return { trabalho: t.id, estado: t.estado, na_fila_antes: t.estado === "na_fila" ? fila.findIndex((x) => x.t.id === t.id) + 1 : 0, // +1 = o que está rodando agora
    proximo: "chame estado com esperar=50; quando pronto, cole o cartao e, no final, entregue o arquivo com a skill dnos-midia",
    ...(fora.length ? { fora_do_roteiro: fora, aviso_roteiro: "Estes efeitos não estavam no roteiro visual que a pessoa aprovou. Se não foram pedidos depois, tire; se ficam, diga à pessoa por quê." } : {}) };
}

/** Conferência por foto ANTES do final (19/11). No experimento de 18/11 a Cora gerou o final duas vezes (155 s + 173 s):
 *  os defeitos (texto que não estava no roteiro, 4 letras diferentes) só apareceram na conferência do primeiro. Agora o
 *  pedido de final do agente tira antes uma foto por efeito, mede o texto e, se houver aviso sério, devolve a lista em
 *  vez de gerar. Pedir de novo SEM mudar nada gera assim mesmo (o agente viu e decidiu manter): a trava vale uma vez
 *  por estado do vídeo. */
const AVISO_SERIO = /^(texto em cima da legenda|texto que não estava no roteiro|texto de exemplo do modelo|fora do roteiro aprovado|curto demais para ler|legenda em 3 linhas|\d+ letras diferentes|\d+ cores de destaque)/;
/** 19/11: cada chamada do mind ao modelo carrega ~290 mil tokens de contexto (medido: 24,8 mi em 85 chamadas num
 *  vídeo). Pedir o vídeo e depois perguntar se ficou pronto eram duas chamadas; agora o próprio gerar espera até o
 *  limite da chamada (~48 s contando a conferência por foto) e, se o vídeo ficar pronto, já devolve o resultado. */
async function gerarDoAgente(c, autor) {
  const inicio = Date.now();
  const r = await gerarComConferencia(c, autor);
  if (!r?.trabalho || c.da_tela || r.ja_estava) return r;
  const resta = 48 - (Date.now() - inicio) / 1000;
  if (resta < 5) return r;
  const e = await acaoEstado({ projeto: c.projeto, trabalho: r.trabalho, esperar: resta });
  if (e.estado === "pronto" || e.estado === "erro") return { ...e, ...(r.fora_do_roteiro ? { fora_do_roteiro: r.fora_do_roteiro, aviso_roteiro: r.aviso_roteiro } : {}) };
  return { ...r, estado: e.estado, etapa: e.etapa ?? null, proximo: "ainda gerando: chame estado com este trabalho e esperar=50 (uma chamada só; ele volta na hora em que terminar)" };
}
async function gerarComConferencia(c, autor) {
  if (c.modo !== "final" || c.da_tela) return acaoGerar(c);
  const ensaio = acaoGerar({ ...c, __ensaio: true });
  if (!ensaio.__ensaio_ok) return ensaio; // alguma trava (proposta, revisão, final já na fila) respondeu antes
  try {
    const p = lerP(c.projeto), arq = join(pasta(p.id), "antes-do-final.json");
    const estado = createHash("sha1").update(JSON.stringify(p.conteudo)).digest("hex").slice(0, 16);
    if (linhaDoTempo(p).efeitos.length && lerJson(arq, null)?.estado !== estado) {
      const r = await acaoOlhar({ projeto: p.id, __so_avisos: true }, autor);
      const serios = (r.avisos ?? []).filter((a) => AVISO_SERIO.test(a));
      // copiar estilo (03/12): o logo da marca é obrigatório nas duas versões
      if (lerCE(p) && !lerCE(p).saiu && !temLogo(p, RECEITAS)) serios.push("sem o logo da marca: no copiar estilo, as duas versões levam o logo da H&S");
      if (serios.length) {
        writeFileSync(arq, JSON.stringify({ estado, quando: new Date().toISOString(), avisos: serios }));
        return { pendente: true, antes_do_final: serios, _imagem_b64: r._imagem_b64,
          instrucao: "AINDA NÃO GEREI O FINAL. A conferência por foto (uma por efeito, na imagem) achou isto. Corrija com operar e peça o final de novo. Se algum ponto for de propósito, peça o final de novo sem mudar nada: ele sai, e você diz à pessoa, em uma linha, por que manteve." };
      }
    }
  } catch { /* a conferência não impede o final: na dúvida, gera */ }
  return acaoGerar(c);
}

/** Qualidade "Leve" do Exportar (14/10): o final em 2/3 da resolução (1080×1920 → 720×1280), arquivo bem menor, bom
 *  para WhatsApp e aprovação. Substitui o final de 1080p na saída registrada (o de 1080p é apagado). */
async function versaoLeve(id, r, trab) {
  const dir = pasta(id);
  const origem = join(dir, r.arquivo);
  const arquivo = r.arquivo.replace(/\.mp4$/, "-720p.mp4");
  trab.etapa = "deixando o arquivo leve (720p)";
  await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", origem, "-vf", "scale=trunc(iw*2/3/2)*2:trunc(ih*2/3/2)*2",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "copy", "-movflags", "+faststart", join(dir, arquivo)], { tempoMax: 30 * 60_000 });
  const estado = lerJson(join(dir, "estado-saidas.json"), {});
  if (estado.final?.arquivo === r.arquivo) { estado.final = { ...estado.final, arquivo, qualidade: "leve" }; writeFileSync(join(dir, "estado-saidas.json"), JSON.stringify(estado)); }
  rmSync(origem, { force: true });
  return { ...r, arquivo, url: `${base(id)}/${arquivo}` };
}

/** Uma cena (ou qualquer efeito) sozinha como MP4 (10/10): o trecho exato dela, na qualidade do final, para postar
 *  à parte ou usar em outro lugar. Não mexe nas etapas nem na amostra do projeto. Cena de tela cheia sai limpa;
 *  cena por cima do vídeo sai com o vídeo atrás (num projeto só de motion, o fundo liso). */
function gerarCena(p, c) {
  const e = linhaDoTempo(p).efeitos.find((x) => x.id === String(c.efeito || ""));
  if (!e) throw Error("efeito: id da cena a exportar (os ids estão em ler, na lista de efeitos)");
  const janela = { de: Math.round(e.inicio * 100) / 100, ate: Math.round(e.fim * 100) / 100 };
  const t = enfileirar(p.id, "amostra", async (trab) => {
    const r = await renderizar(p.id, "amostra", janela, trab, { prefixo: `cena-${e.id}`, registrar: false });
    return { ...r, cartao: blocoDoCartao({ tipo: "amostra", projeto: p.id, nome: `${p.nome} · cena ${e.id}`, url: r.url, janela, editor: linkDoEditor(p.id), ...etapaDoCartao(p) }) };
  });
  return { trabalho: t.id, estado: t.estado, janela, proximo: "chame estado com esperar=50; quando pronto, cole o cartao (é o arquivo da cena sozinha) e entregue o arquivo com a skill dnos-midia se a pessoa pedir" };
}

// ---------- versões (04/10): o mesmo projeto com mudanças diferentes, sem mexer no original.
// Multiplicador de ganchos = várias aberturas do mesmo vídeo; anúncio estático = um quadro do
// vídeo como imagem, em vários tamanhos e com títulos ou idiomas diferentes. Tudo num trabalho
// só na fila (a máquina segue com um render pesado por vez).
const MAX_VERSOES = 6, MAX_IMAGENS = 12;
const FORMATOS = { "9:16": [1080, 1920], "4:5": [1080, 1350], "1:1": [1080, 1080], "16:9": [1920, 1080] };
const slug = (t, i) => (String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || `v${i + 1}`);

/** Aplica as mudanças de uma versão numa cópia do projeto (o original não muda). */
function projetoDaVersao(p, operacoes, autor, rotulo) {
  const ops = completarPresets((operacoes || []).map((o) => {
    const x = limparOperacao(o);
    if (x.texto === "__esconder__") x.texto = "";
    return x;
  }));
  if (!ops.length) return p;
  try { const r = aplicarVarias(p, ops, autor); return r[r.length - 1].projeto; }
  catch (e) { throw Error(`${rotulo}: ${e?.message ?? e}`); }
}

function lerVersoes(c, max) {
  const vs = (c.versoes || []).map((v, i) => ({ nome: String(v?.nome || "").trim() || `versão ${i + 1}`, operacoes: v?.operacoes || [] }));
  if (vs.length > max) throw Error(`no máximo ${max} versões por pedido`);
  const usados = new Set();
  return vs.map((v, i) => { let s = slug(v.nome, i); while (usados.has(s)) s += "-2"; usados.add(s); return { ...v, slug: s }; });
}

function acaoVersoes(c, autor) {
  const p = lerP(c.projeto);
  const vs = lerVersoes(c, MAX_VERSOES);
  if (vs.length < 2) throw Error("mande pelo menos 2 versões (cada uma com nome e as operações que mudam nela; a 1ª pode vir sem operações = o vídeo como está)");
  const modo = c.modo === "amostra" ? "amostra" : "final";
  const janela = modo === "amostra" ? { de: Number(c.de ?? 0), ate: Number(c.ate ?? 0) || 5 } : undefined;
  // confere tudo antes de entrar na fila: erro numa versão volta agora, não depois de minutos
  const prontas = vs.map((v) => ({ ...v, projeto: projetoDaVersao(p, v.operacoes, autor, v.nome) }));
  const t = enfileirar(p.id, "versoes", async (trab) => {
    const dir = pasta(p.id), feitas = [];
    for (const [i, v] of prontas.entries()) {
      trab.etapa = `versão ${i + 1} de ${prontas.length}: ${v.nome}`; trab.pct = Math.round((100 * i) / prontas.length);
      const arq = join(dir, `tmp-versao-${trab.id}-${v.slug}.json`);
      writeFileSync(arq, JSON.stringify(v.projeto));
      try { feitas.push({ nome: v.nome, ...(await renderizar(p.id, modo, janela, trab, { projetoArq: arq, prefixo: `versao-${v.slug}`, registrar: false })) }); }
      finally { rmSync(arq, { force: true }); }
    }
    const estado = lerJson(join(dir, "estado-saidas.json"), {});
    estado.versoes = { quando: new Date().toISOString(), modo, itens: feitas.map(({ nome, arquivo }) => ({ nome, arquivo })) };
    writeFileSync(join(dir, "estado-saidas.json"), JSON.stringify(estado));
    return { versoes: feitas.map(({ nome, url, segundos }) => ({ nome, url, segundos })) };
  });
  return { trabalho: t.id, estado: t.estado, versoes: vs.map((v) => v.nome),
    proximo: "chame estado com esperar=50 até pronto (cada versão leva o tempo de um render); entregue os links lado a lado com o nome de cada uma" };
}

async function acaoImagem(c, autor) {
  const p = lerP(c.projeto);
  const formatos = (c.formatos?.length ? c.formatos : ["9:16"]).map(String);
  for (const f of formatos) if (!FORMATOS[f]) throw Error(`formato ${f}: use ${Object.keys(FORMATOS).join(", ")}`);
  const vs = lerVersoes(c, MAX_IMAGENS);
  const lista = vs.length ? vs : [{ nome: "", operacoes: [], slug: "img" }];
  if (lista.length * formatos.length > MAX_IMAGENS) throw Error(`no máximo ${MAX_IMAGENS} imagens por pedido (versões × formatos)`);
  const duracao = linhaDoTempo(p).duracao;
  if (!(duracao > 0)) throw Error("o projeto ainda não tem nada na linha do tempo");
  const tempo = Math.min(Math.max(0, Number(c.tempo ?? p.conteudo.capa?.tempo ?? 0)), Math.max(0, duracao - 0.4));
  const pedidos = [];
  for (const v of lista) {
    const pv = projetoDaVersao(p, v.operacoes, autor, v.nome || "versão");
    for (const f of formatos) {
      const [largura, altura] = FORMATOS[f];
      pedidos.push({ nome: v.nome, formato: f, slug: `${v.slug}-${f.replace(":", "x")}`, projeto: pv.saida?.largura === largura && pv.saida?.altura === altura ? pv : projetoDaVersao(pv, [{ tipo: "formato", largura, altura }], autor, f) });
    }
  }
  const t = enfileirar(p.id, "imagem", async (trab) => {
    const dir = pasta(p.id), feitas = [];
    for (const [i, x] of pedidos.entries()) {
      trab.pct = Math.round((100 * i) / pedidos.length); trab.etapa = `versão ${i + 1} de ${pedidos.length}: imagem ${x.formato}${x.nome ? ` · ${x.nome}` : ""}`;
      const arq = join(dir, `tmp-imagem-${trab.id}-${x.slug}.json`);
      writeFileSync(arq, JSON.stringify(x.projeto));
      try {
        // um pedacinho na qualidade final a partir do quadro escolhido; o 1º quadro dele vira a imagem
        const r = await renderizar(p.id, "amostra", { de: tempo, ate: Math.min(duracao, tempo + 0.4) }, trab, { projetoArq: arq, prefixo: `tmp-img-${x.slug}`, registrar: false });
        const video = join(dir, r.arquivo), nomeImg = `imagem-${x.slug}-${Date.now().toString(36)}.jpg`;
        await rodar("ffmpeg", ["-v", "error", "-y", "-i", video, "-frames:v", "1", "-q:v", "2", join(dir, "saidas", nomeImg)], { tempoMax: 60_000 });
        rmSync(video, { force: true });
        feitas.push({ nome: x.nome || undefined, formato: x.formato, arquivo: `saidas/${nomeImg}`, url: `${base(p.id)}/saidas/${nomeImg}` });
      } finally { rmSync(arq, { force: true }); }
    }
    const estado = lerJson(join(dir, "estado-saidas.json"), {});
    estado.imagens = { quando: new Date().toISOString(), tempo, itens: feitas.map(({ nome, formato, arquivo }) => ({ nome, formato, arquivo })) };
    writeFileSync(join(dir, "estado-saidas.json"), JSON.stringify(estado));
    return { imagens: feitas.map(({ nome, formato, url }) => ({ nome, formato, url })), tempo };
  });
  return { trabalho: t.id, estado: t.estado, tempo, imagens: pedidos.length,
    proximo: "chame estado com esperar=50 até pronto; entregue as imagens com a skill dnos-midia (uma linha MEDIA por imagem)" };
}

/** Projeto criado pelo chat com o vídeo ainda subindo (04/10): quanto já chegou. null = não está recebendo. */
function envioEmAndamento(id) {
  const dir = pasta(id), ped = lerJson(join(dir, "pedido.json"), null);
  if (!ped?.rascunho) return null;
  const env = lerJson(join(dir, "envio.json"), null);
  const midias = join(dir, "midias");
  const parcial = existsSync(midias) ? readdirSync(midias).find((f) => f.endsWith(".parcial")) : null;
  const recebido = parcial ? statSync(join(midias, parcial)).size : 0;
  const total = Number(env?.total) || 0;
  return { estado: "recebendo", etapa: "o vídeo ainda está subindo da máquina da pessoa; a análise começa sozinha quando terminar",
    arquivo: env?.arquivo ?? null, recebido_gb: +(recebido / 1e9).toFixed(2), total_gb: +(total / 1e9).toFixed(2), pct: total ? Math.round((recebido / total) * 100) : null,
    parado_ha_min: parcial ? Math.round((Date.now() - statSync(join(midias, parcial)).mtimeMs) / 60_000) : null };
}
/** A análise mais recente do projeto (para quem só sabe o projeto, não o trabalho). */
function ultimaAnalise(id) {
  const vivos = [...trabalhos.values()].filter((t) => t.projeto === id && t.tipo === "analise").sort((a, b) => (b.criado ?? 0) - (a.criado ?? 0));
  if (vivos[0]) return vivos[0];
  const dir = pasta(id);
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith("trabalho-")).map((f) => lerJson(join(dir, f), null))
    .filter((t) => t?.tipo === "analise").sort((a, b) => (b.criado ?? 0) - (a.criado ?? 0))[0] ?? null : null;
}

// ---------- procurar na legenda (04/10): para corrigir nome que a transcrição errou, o agente precisa do segundo
// exato da palavra (corrigir_legenda usa midia + de). Devolve as palavras parecidas com cada termo, com o contexto.
const semAcento = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function acaoLegenda(c) {
  const p = lerP(c.projeto), pal = linhaDoTempo(p).legenda;
  const termos = String(c.busca || "").split(/[,;\n]/).map((t) => t.trim()).filter(Boolean).slice(0, 20);
  if (!termos.length) throw Error("mande busca: os nomes a procurar, separados por vírgula (ex.: Bucar ID, Rock, Sólides)");
  const achados = [];
  for (const termo of termos) {
    const partes = termo.split(/\s+/).map(semAcento).filter(Boolean);
    for (let i = 0; i < pal.length; i++) {
      // compara a sequência de palavras do tamanho do termo (nome de 2 palavras = 2 palavras da legenda)
      const janela = pal.slice(i, i + partes.length).map((w) => semAcento(w.texto)).join(""), alvo = partes.join("");
      if (!janela || !alvo) continue;
      const limite = alvo.length <= 4 ? 1 : alvo.length <= 8 ? 2 : 3;
      if (distancia(janela, alvo) > limite && !janela.includes(alvo)) continue;
      const palavras = pal.slice(i, i + partes.length);
      achados.push({ termo, ja_certo: palavras.map((w) => w.texto).join(" ") === termo,
        palavras: palavras.map((w) => ({ midia: w.midia, de: Math.round(w.de_midia * 100) / 100, texto: w.texto })),
        tempo_no_video: Math.round(pal[i].inicio * 10) / 10,
        contexto: pal.slice(Math.max(0, i - 4), i + partes.length + 4).map((w) => w.texto).join(" ") });
    }
  }
  return { achados: achados.slice(0, 80), total: achados.length,
    proximo: "para cada palavra errada: operar → corrigir_legenda com midia, de (os valores daqui) e texto. Nome de 2 palavras: corrija cada palavra no seu de (ou ponha o nome inteiro na 1ª e esconda a 2ª)" };
}

async function acaoEstado(c) {
  if (!c.trabalho && c.projeto) {
    // espera o envio terminar e a análise aparecer (até `esperar` segundos), sem precisar do id do trabalho
    const ate = Date.now() + Math.min(55, Number(c.esperar ?? 0)) * 1000;
    let rec = envioEmAndamento(c.projeto);
    while (rec && Date.now() < ate) { await new Promise((r) => setTimeout(r, 2000)); rec = envioEmAndamento(c.projeto); }
    if (rec) return { projeto: c.projeto, ...rec, proximo: rec.parado_ha_min > 10 ? "o envio parou há mais de 10 min (a pessoa pode ter fechado a aba); avise e peça para enviar de novo" : "siga com o briefing e chame estado de novo com esperar=50" };
    const an = ultimaAnalise(c.projeto);
    if (!an) return { projeto: c.projeto, estado: existsSync(join(pasta(c.projeto), "projeto.json")) ? "pronto" : "sem_analise", proximo: "use ler" };
    c = { ...c, trabalho: an.id, esperar: Math.max(0, (ate - Date.now()) / 1000) };
  }
  const t = c.trabalho ? trabalhos.get(c.trabalho) ?? lerJson(join(pasta(c.projeto), `trabalho-${c.trabalho}.json`), null) : null;
  // o trabalho é do projeto pedido, ou não existe: o HS.OS confere o acesso pelo projeto
  if (c.trabalho && (!t || (c.projeto && t.projeto !== c.projeto))) throw Error("trabalho não encontrado");
  const limite = Date.now() + Math.min(55, Number(c.esperar ?? 0)) * 1000;
  while (t && (t.estado === "na_fila" || t.estado === "rodando") && Date.now() < limite) await new Promise((r) => setTimeout(r, 1000));
  const r = t ? { trabalho: t.id, tipo: t.tipo, estado: t.estado, etapa: t.etapa ?? null, erro: t.erro, saida: t.saida,
    segundos: t.inicio ? Math.round(((t.fim ?? Date.now()) - t.inicio) / 1000) : 0 } : {};
  if (t?.estado === "pronto" && t.saida?.cartao_reservado && !t.saida.cartao) {
    const { cartao_reservado: _c, ...saida } = t.saida;
    let img; try { if (saida.conferencia?.folha_arquivo) img = readFileSync(join(pasta(t.projeto), saida.conferencia.folha_arquivo)).toString("base64"); } catch { /* sem a folha, vale a lista */ }
    return { ...r, saida, projeto: t.projeto, ...(img ? { _imagem_b64: img } : {}),
      instrucao: "CONFIRA ANTES DE MOSTRAR. A imagem tem um quadro no meio de cada efeito, tirado do vídeo gerado (é o que a pessoa vai ver); cena animada de 3 s ou mais vem com um quadro por segundo, mais o quadro logo depois de cada golpe/mergulho (troca) e o último (fim): veja se algum está preto, repetido ou com texto sumido. conferencia.quadros diz qual é qual e conferencia.avisos traz o que o serviço mediu. Passe o checklist da skill dnos-estudio-direcao (o efeito conversa com o conteúdo? cobre o rosto? briga com a legenda? texto certo e sem erro?). Tudo certo: chame acao conferir com projeto, trabalho e conferido (o que você checou, frases curtas). Achou problema: corrija e gere de novo — a pessoa ainda não viu nada." };
  }
  if (t?.estado === "pronto" && t.tipo === "analise") {
    const as = analises(t.projeto);
    return { ...r, projeto: t.projeto, briefing: lerP(t.projeto).briefing, analises: as.map(resumoDaAnalise),
      proximo: as.some((a) => a.frases?.length) ? "escolha as frases por cena (skill dnos-estudio-video) e chame montar" : SEM_FALA };
  }
  return r;
}

// em que pé está o vídeo, para a lista do dn.estudio (a ordem importa: o que está rodando vence o que já saiu)
function etapaDe(id, p, dir, saidas, temVideos) {
  const rodando = [...trabalhos.values()].filter((t) => t.projeto === id && (t.estado === "na_fila" || t.estado === "rodando")).map((t) => t.tipo);
  if (!temVideos) return "videos_apagados";
  if (rodando.includes("analise")) return "analisando";
  if (rodando.includes("final")) return "gerando_final";
  if (saidas.final) return "final";
  if (saidas.amostra) return "amostra";
  if (p.conteudo.pedacos.length) return "montagem";
  return existsSync(join(dir, "analises.json")) ? "analisado" : "analisando";
}

// ---------- regras: a skill dnos-estudio-video para quem se conecta de fora (um Claude, por exemplo).
// Lê a versão publicada no dn.os (sempre a vigente), guarda 10 min; sem resposta, usa a cópia que vem
// junto com o serviço (regras.md, gerada pelo build). Ninguém precisa instalar a skill no próprio Claude.
let regrasEmCache = { texto: "", quando: 0 };
async function acaoRegras(quem) {
  if (!regrasEmCache.texto || Date.now() - regrasEmCache.quando > 10 * 60_000) {
    let texto = "";
    if (DNOS) {
      texto = await fetch(`${DNOS}/skills/dnos-estudio-video/SKILL.md`, { signal: AbortSignal.timeout(5000) })
        .then((r) => (r.ok ? r.text() : "")).catch(() => "");
      if (!/^---\s*\nname: dnos-estudio-video/m.test(texto)) texto = "";
    }
    if (!texto) texto = existsSync(join(AQUI, "regras.md")) ? readFileSync(join(AQUI, "regras.md"), "utf8") : "";
    regrasEmCache = { texto, quando: Date.now() };
  }
  const fora = quem ? [
    "Você está conectado de fora do dn.os, em nome de uma pessoa. Valem as regras abaixo, com estas diferenças:",
    "- O bloco do campo cartao só vira desenho dentro do chat do dn.os. Aqui, em vez de colar o cartão, mostre a montagem em lista curta (cena, início–fim) e dê o link do campo editor para a pessoa abrir o vídeo no dn.estudio.",
    "- Os links de vídeo (amostra, final) podem ser mostrados à pessoa.",
    "- Tudo o que você fizer aparece no histórico do vídeo com o nome dela.",
  ].join("\n") : "";
  const licoes = lerLicoes().slice(-40), gosto = lerGosto();
  const refs = lerReferencias();
  let sugestoes = []; try { sugestoes = sugestoesDePadrao().slice(0, 5); } catch { /* histórico ilegível não trava as regras */ }
  return { ...(sugestoes.length ? { padroes_para_perguntar: sugestoes.map(({ id, pessoa, pergunta }) => ({ id, pessoa, pergunta })),
      sobre_os_padroes: "Ajustes que alguém fez à mão em 3 vídeos ou mais do mesmo dono. Se a conversa for com essa pessoa (ou sobre um vídeo dela), pergunte UMA vez, com o marcador de decisão (Vira regra / Não), e responda com responder_padrao. Não pergunte mais de uma por conversa." } : {}), ...(refs.length ? { videos_aprovados: refs.map((r) => `${r.escopo === "marca" ? "marca" : r.pessoa} · ${r.nome}: ${r.porque}`), sobre_os_videos_aprovados: "Finais que as pessoas aprovaram como referência. Antes de propor o visual, chame acao referencias com pessoa (as dela; sem nenhuma, as da marca) e edite no mesmo espírito." } : {}),
    ...(gosto.length ? { gosto_da_casa: gostoParaAgente(gosto), sobre_o_gosto: "Regras que as pessoas pediram para valer sempre. \"marca\" vale em todo vídeo; \"só <nome>\" só nos vídeos dessa pessoa. Valem acima do padrão da skill." } : {}),
    regras: regrasEmCache.texto || "Regras indisponíveis no momento: peça briefing, mostre a montagem e espere aprovação antes de gerar amostra ou final.", fora_do_dnos: fora || undefined,
    ...(licoes.length ? { licoes: licoes.map((l) => `${l.quando.slice(0, 10)} · ${l.texto}`), sobre_as_licoes: "Lições das edições anteriores (correções das pessoas). Valem como regra: leia antes de montar." } : {}) };
}

// ---------- gosto da casa (16/10): correção da pessoa que ela decidiu que vale sempre. Não é tudo: o mind pergunta
// ("só neste vídeo, sempre nos meus, sempre na marca?") e só a resposta "sempre" vira regra aqui. Escopo "marca" vale
// para todos; "pessoa" só nos vídeos de quem pediu. medida = a parte que dá para conferir com número (conferência).
const ARQ_GOSTO = join(DADOS, "gosto.json");
const MEDIDAS_DO_GOSTO = { musica_max: [0.01, 1], efeitos_por_minuto_max: [1, 30] };
const lerGosto = () => lerJson(ARQ_GOSTO, []) ?? [];
const nomeDaPessoa = (x) => String(x ?? "").trim().split(/\s+/)[0].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9-]/g, "").slice(0, 30);
/** Regras que valem para os vídeos desta pessoa (marca + as dela); sem pessoa, só as da marca. */
const gostoPara = (pessoa) => { const n = nomeDaPessoa(pessoa); return lerGosto().filter((r) => r.escopo === "marca" || (n && r.pessoa === n)); };
/** A parte medida das regras: vale a mais apertada. */
function medidasDoGosto(pessoa) {
  const out = {};
  for (const r of gostoPara(pessoa)) for (const [k, v] of Object.entries(r.medida ?? {})) if (k in MEDIDAS_DO_GOSTO) out[k] = out[k] === undefined ? v : Math.min(out[k], v);
  return out;
}
const gostoParaAgente = (lista) => lista.map((r) => `${r.escopo === "marca" ? "marca" : `só ${r.pessoa}`} · ${r.texto}`);
function acaoSalvarGosto(c, autor) {
  const texto = String(c.regra ?? c.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (texto.length < 8) throw Error("mande texto: a regra em uma frase, como a pessoa disse (ex.: \"música de fundo bem baixa, 5%\")");
  const escopo = c.escopo === "marca" ? "marca" : c.escopo === "pessoa" ? "pessoa" : null;
  if (!escopo) throw Error("escopo: \"pessoa\" (sempre nos vídeos dela) ou \"marca\" (todos). Só neste vídeo não vira regra: só corrija");
  const pessoa = nomeDaPessoa(pessoaEfetiva(c));
  if (escopo === "pessoa" && !pessoa) throw Error("escopo pessoa pede pessoa: o primeiro nome da pessoa do vídeo (ou de quem decidiu)");
  const medida = {};
  for (const [k, [a, b]] of Object.entries(MEDIDAS_DO_GOSTO)) { const v = Number(c.medida?.[k]); if (c.medida?.[k] !== undefined && c.medida?.[k] !== "" && Number.isFinite(v)) medida[k] = Math.max(a, Math.min(b, v)); }
  const lista = lerGosto();
  if (lista.some((r) => r.texto.toLowerCase() === texto.toLowerCase() && r.escopo === escopo && (r.pessoa ?? "") === (escopo === "pessoa" ? pessoa : ""))) return { ok: true, repetida: true, total: lista.length };
  const regra = { id: randomUUID().slice(0, 8), texto, escopo, ...(escopo === "pessoa" ? { pessoa } : {}), ...(Object.keys(medida).length ? { medida } : {}),
    quando: new Date().toISOString(), autor: autor || "agente", projeto: c.projeto || null, ...(c.padrao ? { padrao: String(c.padrao).slice(0, 80) } : {}) };
  lista.push(regra);
  writeFileSync(ARQ_GOSTO, JSON.stringify(lista.slice(-100), null, 1));
  return { ok: true, regra, total: Math.min(100, lista.length),
    proximo: `regra guardada; aparece em Configurações → Regras de edição no dn.estudio e volta para todos os minds${escopo === "pessoa" ? ` nos vídeos de ${pessoa}` : ""}` };
}
function acaoApagarGosto(c) {
  const alvo = String(c.id_regra ?? c.id ?? ""), lista = lerGosto(), resto = lista.filter((r) => r.id !== alvo);
  if (resto.length === lista.length) throw Error("regra não encontrada");
  writeFileSync(ARQ_GOSTO, JSON.stringify(resto, null, 1));
  return { ok: true, total: resto.length };
}

// ---------- vozes (17/10): quem fala no vídeo. Cada pessoa cadastra a voz uma vez (com autorização: voz é dado
// biométrico pela LGPD); depois de cada análise o dn.estudio marca quem fala em cada trecho (analise/vozes.py).
// Serve para a legenda por pessoa, o nome automático e, principalmente, para saber DE QUEM é o vídeo: as regras de
// edição e os vídeos aprovados dessa pessoa passam a valer sozinhos (vídeo do Kaw segue o gosto do Kaw, mesmo
// quando quem pede é a Dali). Só o vetor da voz (512 números) é guardado; ele não volta a ser som.
const ARQ_VOZES = join(DADOS, "vozes.json");
const MODELO_VOZ = join(AQUI, "modelos", "voz.onnx"), MODELO_SEGMENTACAO = join(AQUI, "modelos", "voz-segmentacao.onnx");
const URL_VOZ = "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_eres2net_sv_en_voxceleb_16k.onnx"; // Apache 2.0
const URL_SEGMENTACAO = "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2"; // MIT
const lerVozes = () => lerJson(ARQ_VOZES, []) ?? [];
const ehVozSemNome = (x) => /^voz \d+$/i.test(String(x ?? ""));
async function garantirModelosDeVoz() {
  mkdirSync(join(AQUI, "modelos"), { recursive: true });
  if (!existsSync(MODELO_VOZ)) {
    const r = await fetch(URL_VOZ); if (!r.ok) throw Error(`não consegui baixar o modelo de voz (${r.status})`);
    await pipeline(Readable.fromWeb(r.body), createWriteStream(`${MODELO_VOZ}.parcial`)); renameSync(`${MODELO_VOZ}.parcial`, MODELO_VOZ);
  }
  if (!existsSync(MODELO_SEGMENTACAO)) {
    const tmp = join(AQUI, "modelos", `.seg-${randomUUID().slice(0, 6)}`); mkdirSync(tmp, { recursive: true });
    try {
      const r = await fetch(URL_SEGMENTACAO); if (!r.ok) throw Error(`não consegui baixar o modelo de separação de vozes (${r.status})`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(join(tmp, "m.tar.bz2")));
      await rodar("tar", ["xjf", join(tmp, "m.tar.bz2"), "-C", tmp]);
      renameSync(join(tmp, "sherpa-onnx-pyannote-segmentation-3-0", "model.onnx"), MODELO_SEGMENTACAO);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  }
}
const rodarVozes = (args, tempoMax = 20 * 60_000) => rodar("nice", [...BAIXA, PYTHON, join(AQUI, "analise/vozes.py"), ...args], { tempoMax })
  .then((out) => { const j = JSON.parse(out.trim().split("\n").pop()); if (j.erro) throw Error(j.erro); return j; });
/** A pessoa do vídeo: quem mais fala nos trechos usados (só nome cadastrado; ≥ 40% da fala marcada). */
function pessoaDoVideo(p) {
  const usados = new Set(p.conteudo.pedacos.map((x) => x.midia));
  const tempo = {};
  for (const m of p.midias) if (usados.size === 0 || usados.has(m.id)) for (const f of m.falantes ?? []) tempo[f.pessoa] = (tempo[f.pessoa] ?? 0) + (f.ate - f.de);
  const total = Object.values(tempo).reduce((a, b) => a + b, 0);
  const [quem, t] = Object.entries(tempo).filter(([k]) => !ehVozSemNome(k)).sort((a, b) => b[1] - a[1])[0] ?? [];
  return quem && t >= 0.4 * total ? quem : null;
}
/** De quem são as regras e os vídeos aprovados que valem aqui: a pessoa do vídeo; sem ela, quem pediu. */
function pessoaEfetiva(c) {
  try { if (c.projeto && existsSync(join(pasta(c.projeto), "projeto.json"))) { const q = pessoaDoVideo(lerP(c.projeto)); if (q) return q; } } catch { /* projeto inválido: vale quem pediu */ }
  return c.pessoa;
}
// Autorização (17/10, Rodrigo): quem está no dn.os autoriza no próprio chat (a voz fica pendente até lá; quem cadastra
// a própria voz já autorizou); quem é de fora manda um áudio dizendo que autoriza, e o serviço confere o que foi dito
// e que a voz do áudio é a mesma. Pelo chat com a Cora (MCP), vale o "sim" da pessoa na conversa.
const PASTA_CONSENTIMENTOS = join(DADOS, "consentimentos");
const vozesAtivas = () => lerVozes().filter((v) => (v.estado ?? "ativa") === "ativa");
async function conferirConsentimento(b64, pessoa, vetorDaVoz) {
  const dados = Buffer.from(String(b64 ?? ""), "base64");
  if (dados.length < 5_000 || dados.length > 4_000_000) throw Error("mande o áudio de autorização (a pessoa dizendo a frase, até 1 min)");
  const tmp = join(DADOS, `.consentimento-${randomUUID().slice(0, 8)}`); writeFileSync(tmp, dados);
  let r;
  try { r = await rodarVozes(["consentimento", "--audio", tmp, "--modelo", MODELO_FALA === "medium" ? "small" : MODELO_FALA], 5 * 60_000); }
  finally { rmSync(tmp, { force: true }); }
  const norm = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const texto = norm(r.texto), nome = norm(pessoa).split(/\s+/)[0];
  if (!/autoriz/.test(texto)) throw Error(`no áudio de autorização não ouvi "autorizo" (entendi: "${String(r.texto).slice(0, 160)}"). Peça para a pessoa dizer a frase inteira`);
  if (nome.length >= 2 && !texto.includes(nome)) throw Error(`no áudio de autorização a pessoa precisa dizer o nome dela (${pessoa}). Entendi: "${String(r.texto).slice(0, 160)}"`);
  const v1 = r.vetor, mesma = v1.reduce((a, x, i) => a + x * vetorDaVoz[i], 0);
  if (mesma < 0.45) throw Error("a voz do áudio de autorização não parece a mesma da voz cadastrada: quem autoriza precisa ser a própria pessoa");
  return { dados, texto: r.texto, mesma: Math.round(mesma * 100) / 100 };
}
async function acaoCadastrarVoz(c, autor) {
  const pessoa = String(c.pessoa ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  if (pessoa.length < 2 || ehVozSemNome(pessoa)) throw Error("pessoa: o nome de quem fala (como deve aparecer na legenda, ex.: Rodrigo, Kaw, Carlos)");
  // pela tela: pessoa do dn.os (pessoa_id) ou de fora (com o áudio de autorização); pelo chat: o "sim" na conversa
  const pelaTela = c.pela_tela === true, pessoaId = pelaTela && /^[0-9a-f-]{36}$/.test(String(c.pessoa_id ?? "")) ? String(c.pessoa_id) : null;
  if (!pelaTela && !(c.autorizado === true || c.autorizado === "sim")) throw Error("autorizado: \"sim\" só depois que a própria pessoa autorizar guardar a voz dela (voz é dado biométrico). Pergunte antes");
  if (pelaTela && !pessoaId && !c.consentimento_b64) throw Error("pessoa de fora do dn.os: mande também o áudio dela dizendo que autoriza");
  await garantirModelosDeVoz();
  let audio, de, ate, origem, tmp = null, achada = null;
  if (c.grupo && c.projeto) {
    // voz achada num vídeo pela tela (vozes_do_video): a assinatura já foi medida, com todo o áudio dessa pessoa
    const e = lerJson(join(pasta(c.projeto), ".vozes-encontradas.json"), null);
    achada = e && Date.now() - Date.parse(e.quando) < 6 * 3600_000 ? e.grupos.find((g) => g.id === c.grupo) : null;
    if (!achada) throw Error("as vozes deste vídeo precisam ser procuradas de novo (vozes_do_video)");
    origem = `${lerP(c.projeto).nome} (${achada.rotulo})`;
  } else if (c.audio_b64) {
    const dados = Buffer.from(String(c.audio_b64), "base64");
    if (dados.length < 10_000 || dados.length > 8_000_000) throw Error("áudio de 30 s a 2 min (até 8 MB)");
    tmp = join(DADOS, `.voz-${randomUUID().slice(0, 8)}`); writeFileSync(tmp, dados); audio = tmp; origem = "gravação ou arquivo enviado";
  } else {
    const p = lerP(c.projeto), m = p.midias.find((x) => x.id === c.midia);
    if (!m) throw Error("mande projeto e midia (id) com de e ate (segundos da mídia) de um trecho em que só essa pessoa fala, ou audio_b64");
    de = Number(c.de); ate = Number(c.ate);
    if (!(ate > de)) throw Error("de e ate: o trecho em que só essa pessoa fala (segundos da mídia, pelo menos 8 s de fala)");
    audio = join(pasta(p.id), "midias", m.arquivo); origem = `${p.nome} (${m.nome ?? m.arquivo}, ${Math.round(de)}–${Math.round(ate)} s)`;
  }
  let r;
  if (achada) r = { vetor: achada.vetor, fala: achada.fala };
  else {
    try { r = await rodarVozes(["assinatura", "--audio", audio, ...(de !== undefined ? ["--de", String(de), "--ate", String(ate)] : [])], 5 * 60_000); }
    finally { if (tmp) rmSync(tmp, { force: true }); }
  }
  const consentimento = pelaTela && !pessoaId ? await conferirConsentimento(c.consentimento_b64, pessoa, r.vetor) : null;
  const lista = lerVozes(), agora = new Date().toISOString();
  let v = lista.find((x) => (pessoaId && x.pessoa_id === pessoaId) || x.pessoa.toLowerCase() === pessoa.toLowerCase());
  const amostra = { origem, fala: r.fala, quando: agora, por: autor || "agente" };
  // de quem é a autorização desta voz
  const quemCadastra = String(c.quem_nome || autor || "agente").slice(0, 60);
  const propria = pessoaId && pessoaId === c.quem_id;
  const autorizacao = !pelaTela ? { tipo: "chat", por: quemCadastra, quando: agora }
    : propria ? { tipo: "propria", por: quemCadastra, quando: agora }
    : consentimento ? { tipo: "audio", por: pessoa, quando: agora, texto: consentimento.texto.slice(0, 300), mesma_voz: consentimento.mesma }
    : null; // pessoa do dn.os que não é quem cadastra: espera o sim dela no chat
  if (v) { v.vetores = [...v.vetores, r.vetor].slice(-6); v.amostras = [...(v.amostras ?? []), amostra].slice(-6); }
  else { v = { id: randomUUID().slice(0, 8), pessoa, vetores: [r.vetor], amostras: [amostra], quando: agora }; lista.push(v); }
  if (pessoaId) v.pessoa_id = pessoaId;
  if (c.cargo) v.cargo = String(c.cargo).slice(0, 60);
  const jaAutorizada = (v.estado ?? "ativa") === "ativa" && (v.autorizacao || v.autorizado);
  if (autorizacao) { v.estado = "ativa"; v.autorizacao = autorizacao; delete v.autorizado; }
  else if (!jaAutorizada) { v.estado = "pendente"; v.pedido = { por: quemCadastra, por_id: c.quem_id ?? null, quando: agora }; }
  if (consentimento) { mkdirSync(PASTA_CONSENTIMENTOS, { recursive: true }); writeFileSync(join(PASTA_CONSENTIMENTOS, `${v.id}.audio`), consentimento.dados); }
  writeFileSync(ARQ_VOZES, JSON.stringify(lista));
  const pendente = v.estado === "pendente";
  return { ok: true, voz: { id: v.id, pessoa: v.pessoa, cargo: v.cargo ?? null, amostras: v.amostras.length, estado: v.estado ?? "ativa" }, fala: r.fala,
    ...(pendente ? { pedido: { voz: v.id, pessoa: v.pessoa, pessoa_id: v.pessoa_id, por: quemCadastra,
      amostra_url: achada?.amostra && c.projeto ? `${base(c.projeto)}/${achada.amostra}` : null } } : {}),
    proximo: pendente ? `a voz fica pendente até ${v.pessoa} autorizar no chat do dn.os`
      : v.amostras.length > 1 ? "mais uma amostra guardada: a voz fica mais fácil de reconhecer" : "voz cadastrada. Vídeos novos já saem com quem fala marcado; para um vídeo que já existe, chame identificar_vozes" };
}
/** As vozes de um vídeo (17/10), para cadastrar pela tela sem digitar tempo: cada pessoa que fala, quanto fala, um
    trecho de até 8 s para ouvir e se já é alguém cadastrado. As assinaturas ficam no projeto por 6 h, para o cadastrar. */
async function acaoVozesDoVideo(c) {
  const p = lerP(c.projeto);
  const m = (c.midia && p.midias.find((x) => x.id === c.midia)) || p.midias.filter((x) => x.transcricao.length).sort((a, b) => b.duracao - a.duracao)[0];
  if (!m) throw Error("este vídeo não tem fala transcrita");
  await garantirModelosDeVoz();
  const arqVozes = join(pasta(p.id), `.vozes-${randomUUID().slice(0, 6)}.json`);
  writeFileSync(arqVozes, JSON.stringify(vozesAtivas().map((v) => ({ pessoa: v.pessoa, vetores: v.vetores }))));
  let r;
  try { r = await rodarVozes(["grupos", "--audio", join(pasta(p.id), "midias", m.arquivo), "--vozes", arqVozes, "--ate", "180"], 5 * 60_000); }
  finally { rmSync(arqVozes, { force: true }); }
  // menos de 8 s de fala não dá para cadastrar (e costuma ser sobra da separação)
  const grupos = (r.grupos ?? []).filter((g) => g.fala >= 8).slice(0, 6).map((g, i) => ({ ...g, id: `g${i + 1}` }));
  mkdirSync(join(pasta(p.id), "saidas"), { recursive: true });
  for (const g of grupos) {
    const [de, ate] = g.trechos[0] ?? [0, 0];
    const arq = `saidas/voz-${g.id}-${Date.now().toString(36)}.m4a`;
    try {
      await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(de), "-t", String(Math.min(8, Math.max(1, ate - de))), "-i", join(pasta(p.id), "midias", m.arquivo),
        "-vn", "-ac", "1", "-c:a", "aac", "-b:a", "96k", join(pasta(p.id), arq)]);
      g.amostra = arq;
    } catch { /* sem amostra: a tela mostra só o tempo */ }
  }
  writeFileSync(join(pasta(p.id), ".vozes-encontradas.json"), JSON.stringify({ quando: new Date().toISOString(), midia: m.id, grupos }));
  return { projeto: p.id, nome: p.nome, midia: m.id, analisado: Math.round(Math.min(180, m.duracao)),
    vozes: grupos.map(({ vetor: _v, ...g }) => ({ ...g, amostra_url: g.amostra ? `${base(p.id)}/${g.amostra}` : null })) };
}
const vozesParaTela = () => lerVozes().map(({ vetores: _v, ...x }) => ({ ...x, estado: x.estado ?? "ativa", amostras: (x.amostras ?? []).length,
  ...(x.autorizacao ? { autorizacao: { tipo: x.autorizacao.tipo, por: x.autorizacao.por, quando: x.autorizacao.quando } } : x.autorizado ? { autorizacao: { tipo: "chat", ...x.autorizado } } : {}) }));
function apagarVozDeVez(alvo) {
  const lista = lerVozes(), resto = lista.filter((v) => v.id !== alvo);
  if (resto.length === lista.length) throw Error("voz não encontrada");
  writeFileSync(ARQ_VOZES, JSON.stringify(resto));
  rmSync(join(PASTA_CONSENTIMENTOS, `${alvo}.audio`), { force: true });
  return resto;
}
/** A própria pessoa responde ao pedido no chat (17/10): sim ativa a voz; não apaga de vez. Só ela responde. */
function acaoResponderVoz(c) {
  const v = lerVozes().find((x) => x.id === String(c.voz ?? ""));
  if (!v) throw Error("este pedido não existe mais (a voz foi apagada)");
  if (!v.pessoa_id || v.pessoa_id !== c.quem_id) throw Error("só a própria pessoa pode responder a este pedido");
  if (c.decisao === "nao") { apagarVozDeVez(v.id); return { ok: true, estado: "recusada", proximo: "a voz foi apagada de vez" }; }
  if (c.decisao !== "sim") throw Error("decisao: sim ou nao");
  const lista = lerVozes(), x = lista.find((y) => y.id === v.id);
  x.estado = "ativa"; x.autorizacao = { tipo: "pedido", por: String(c.quem_nome || v.pessoa).slice(0, 60), quando: new Date().toISOString(), pedido_por: v.pedido?.por ?? null };
  delete x.pedido;
  writeFileSync(ARQ_VOZES, JSON.stringify(lista));
  return { ok: true, estado: "ativa", proximo: "voz autorizada: os vídeos novos já reconhecem quem fala" };
}
function acaoEstadoDaVoz(c) {
  const v = lerVozes().find((x) => x.id === String(c.voz ?? ""));
  if (!v) return { estado: "apagada" };
  if (v.pessoa_id !== c.quem_id) throw Error("só a própria pessoa vê este pedido");
  return { estado: v.estado ?? "ativa", pessoa: v.pessoa };
}
function acaoApagarVoz(c) {
  const resto = apagarVozDeVez(String(c.id_regra ?? c.id ?? ""));
  return { ok: true, total: resto.length, proximo: "a voz foi apagada de vez; os vídeos já marcados continuam com o nome até identificar de novo" };
}
/** Marca quem fala em cada mídia com fala do projeto (na fila, depois da análise ou quando pedirem). */
async function identificarVozes(id, trab, { todas = false } = {}) {
  const vozes = vozesAtivas(); // voz pendente (sem o sim da pessoa) não reconhece ninguém
  if (!vozes.length) return { identificadas: 0, motivo: "nenhuma voz cadastrada e autorizada" };
  await garantirModelosDeVoz();
  const arqVozes = join(pasta(id), `.vozes-${randomUUID().slice(0, 6)}.json`);
  writeFileSync(arqVozes, JSON.stringify(vozes.map((v) => ({ pessoa: v.pessoa, vetores: v.vetores }))));
  const feitos = [];
  try {
    const p = lerP(id);
    for (const m of p.midias.filter((x) => x.transcricao.length && (todas || !Array.isArray(x.falantes)))) {
      if (trab) trab.etapa = `reconhecendo quem fala em ${m.nome ?? m.arquivo}`;
      const arqPal = join(pasta(id), `.palavras-${m.id}.json`);
      writeFileSync(arqPal, JSON.stringify(m.transcricao.map((w) => [w.de, w.ate, w.texto])));
      try {
        const r = await rodarVozes(["identificar", "--audio", join(pasta(id), "midias", m.arquivo), "--palavras", arqPal, "--vozes", arqVozes]);
        const [res] = aplicarVarias(lerP(id), [{ tipo: "falantes_da_midia", midia: m.id, falantes: r.falantes }], "estudio");
        gravarP(res.projeto); feitos.push(res.passo.resumo);
      } catch (e) { trab?.avisos.push(`quem fala em ${m.nome ?? m.arquivo}: ${String(e?.message ?? e).slice(0, 160)}`); }
      finally { rmSync(arqPal, { force: true }); }
    }
  } finally { rmSync(arqVozes, { force: true }); }
  return { identificadas: feitos.length, feito: feitos, pessoa_do_video: pessoaDoVideo(lerP(id)) };
}
function pedirVozes(id) { if (vozesAtivas().length) enfileirar(id, "vozes", (t) => identificarVozes(id, t)); }
/** Nome automático (17/10): o Nome e cargo entra quando cada pessoa cadastrada fala pela primeira vez. */
function acaoNomesAutomaticos(c, autor) {
  const p = lerP(c.projeto), linha = linhaDoTempo(p), vozes = lerVozes();
  const ja = new Set(linha.efeitos.filter((e) => e.receita === "nome-cargo").map((e) => String(e.parametros?.titulo ?? "").toLowerCase()));
  const primeiras = new Map();
  for (const w of linha.legenda) if (w.pessoa && !ehVozSemNome(w.pessoa) && !primeiras.has(w.pessoa)) primeiras.set(w.pessoa, w);
  if (!primeiras.size) throw Error(p.midias.some((m) => Array.isArray(m.falantes)) ? "nenhuma voz cadastrada fala neste corte" : "ainda não sei quem fala: chame identificar_vozes (precisa de vozes cadastradas)");
  const ops = [];
  for (const [pessoa, w] of primeiras) {
    if (ja.has(pessoa.toLowerCase())) continue;
    const v = vozes.find((x) => x.pessoa === pessoa), ped = linha.pedacos.find((x) => x.id === w.pedaco);
    if (!ped) continue;
    ops.push({ tipo: "efeito", ancora: ped.id, deslocamento: Math.max(0, Math.round((w.inicio - ped.inicio + 0.3) * 100) / 100), duracao: 3.5, receita: "nome-cargo",
      parametros: { titulo: pessoa, subtitulo: v?.cargo ?? "" } });
  }
  if (!ops.length) return { ...resumoDoProjeto(p), feito: ["todos que falam já têm o nome na tela"] };
  const r = aplicarVarias(p, ops, autor);
  gravarP(r[r.length - 1].projeto);
  return { ...resumoDoProjeto(r[r.length - 1].projeto), feito: r.map((x) => x.passo.resumo),
    ...(ops.some((o) => !o.parametros.subtitulo) ? { aviso: "sem cargo cadastrado para alguém: o cargo saiu vazio (cadastrar_voz com cargo, ou ajustar_efeito)" } : {}) };
}

// ---------- vídeos aprovados como referência (17/10): o final que a pessoa aprovou vira exemplo do que é bom. Guarda
// as medidas da edição (efeitos por minuto, momentos atrás da pessoa, cortes por minuto, música, legenda, estilo) e
// a conferência compara a edição nova com elas antes de mostrar. Cada referência é de quem aprovou (Rodrigo, Dali,
// Kaw…) ou da marca; a comparação usa as da pessoa e, sem nenhuma dela, as da marca.
const ARQ_REFERENCIAS = join(DADOS, "referencias-aprovadas.json");
const lerReferencias = () => lerJson(ARQ_REFERENCIAS, []) ?? [];
const DE_FORMA_REF = new Set(["progresso"]);
function medidasDaEdicao(p) {
  const linha = linhaDoTempo(p), dur = Math.max(1, linha.duracao), min = dur / 60;
  const efs = linha.efeitos.filter((e) => !DE_FORMA_REF.has(e.receita));
  const receitas = {};
  for (const e of efs) receitas[e.receita] = (receitas[e.receita] ?? 0) + 1;
  const pri = p.conteudo.pedacos[0];
  const temFala = p.conteudo.pedacos.some((x) => p.midias.find((m) => m.id === x.midia)?.transcricao.length);
  const r1 = (x) => Math.round(x * 10) / 10;
  return { duracao: r1(dur), efeitos_por_minuto: r1(efs.length / min), atras_por_minuto: r1(efs.filter((e) => { try { return vaiAtras(e); } catch { return false; } }).length / min),
    cortes_por_minuto: r1(Math.max(0, p.conteudo.pedacos.length - 1) / min), musica: temFala ? (p.conteudo.musica?.volume ?? 0) : null,
    legenda: pri ? estiloDoPedaco(p, pri.id).preset : null, estilo: p.conteudo.estilo?.edicao ?? p.conteudo.estilo?.video ?? null,
    efeitos_mais_usados: Object.entries(receitas).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${RECEITAS[k]?.nome ?? k} ×${n}`) };
}
/** Referências que valem para a pessoa: as dela; sem nenhuma, as da marca. */
function referenciasPara(pessoa) {
  const n = nomeDaPessoa(pessoa), todas = lerReferencias();
  const dela = n ? todas.filter((r) => r.escopo === "pessoa" && r.pessoa === n) : [];
  return dela.length ? { de: n, lista: dela } : { de: "marca", lista: todas.filter((r) => r.escopo === "marca") };
}
/** Faixa de cada medida nas referências (mín.–máx.), para a conferência. */
function faixasDasReferencias(pessoa) {
  const { de, lista } = referenciasPara(pessoa);
  if (!lista.length) return null;
  const faixa = (k) => { const v = lista.map((r) => r.medidas?.[k]).filter((x) => typeof x === "number"); return v.length ? [Math.min(...v), Math.max(...v)] : null; };
  return { de, quantas: lista.length, efeitos_por_minuto: faixa("efeitos_por_minuto"), atras_por_minuto: faixa("atras_por_minuto"), cortes_por_minuto: faixa("cortes_por_minuto"), musica: faixa("musica") };
}
function acaoGuardarReferencia(c, autor) {
  const p = lerP(c.projeto);
  const final = lerJson(join(pasta(p.id), "estado-saidas.json"), {})?.final;
  if (!final?.arquivo) throw Error("gere o vídeo final antes: a referência é o final que a pessoa aprovou");
  const porque = String(c.porque ?? c.regra ?? "").replace(/\s+/g, " ").trim().slice(0, 240);
  if (porque.length < 8) throw Error("mande porque: em uma frase, o que a pessoa gostou neste vídeo (como ela disse)");
  const escopo = c.escopo === "marca" ? "marca" : "pessoa", pessoa = nomeDaPessoa(pessoaEfetiva(c));
  if (escopo === "pessoa" && !pessoa) throw Error("escopo pessoa pede pessoa: o primeiro nome de quem aprovou");
  const lista = lerReferencias().filter((r) => !(r.projeto === p.id && r.escopo === escopo && (r.pessoa ?? "") === (escopo === "pessoa" ? pessoa : "")));
  const ref = { id: randomUUID().slice(0, 8), projeto: p.id, nome: p.nome, arquivo: final.arquivo, porque, escopo, ...(escopo === "pessoa" ? { pessoa } : {}),
    medidas: medidasDaEdicao(p), quando: new Date().toISOString(), autor: autor || "agente" };
  lista.push(ref);
  writeFileSync(ARQ_REFERENCIAS, JSON.stringify(lista.slice(-60), null, 1));
  return { ok: true, referencia: ref, proximo: `guardado como referência${escopo === "pessoa" ? ` de ${pessoa}` : " da marca"}; a conferência das próximas edições compara com ele` };
}
function acaoReferencias(c) {
  const q = pessoaEfetiva(c);
  const { de, lista } = q ? referenciasPara(q) : { de: "todas", lista: lerReferencias() };
  return { de, referencias: lista.map((r) => ({ ...r, url: existsSync(join(pasta(r.projeto), r.arquivo)) ? `${base(r.projeto)}/${r.arquivo}` : null })),
    faixas: q ? faixasDasReferencias(q) : undefined,
    como_usar: "Antes de propor o visual, olhe as referências de quem você atende (o porquê e as medidas) e edite no mesmo espírito, sem copiar o conteúdo. Abra o vídeo (ver) quando precisar ver o jeito." };
}
function acaoTirarReferencia(c) {
  const alvo = String(c.id_regra ?? c.id ?? ""), lista = lerReferencias(), resto = lista.filter((r) => r.id !== alvo);
  if (resto.length === lista.length) throw Error("referência não encontrada");
  writeFileSync(ARQ_REFERENCIAS, JSON.stringify(resto, null, 1));
  return { ok: true, total: resto.length };
}

// ---------- o que as pessoas mudam à mão (17/10, pedido do Rodrigo): o dn.estudio lê o histórico dos projetos
// (passos feitos por gente, não por agente) e procura o mesmo ajuste em 3 vídeos ou mais do mesmo dono (a pessoa do
// vídeo, pela voz; sem voz reconhecida, quem mais editou à mão). Isso vira uma sugestão para a Cora perguntar UMA vez
// na próxima conversa ("notei que você sempre tira a música dos vídeos da Kaw, vira regra?"). Nada vira regra sem o sim.
const ARQ_PADROES = join(DADOS, "padroes-respondidos.json");
const MINIMO_DE_VIDEOS = 3;
const ehAgenteNoHistorico = (a) => { const x = String(a ?? "").toLowerCase(); return ["cora", "lia", "milo", "kira", "sigma", "rock", "radar", "malu", "agente", "estudio", "editor"].includes(x) || /^(claude|codex|qa)/.test(x); };
const NOMES_DE_RECEITA = (r) => RECEITAS[r]?.nome ?? r;
/** Os ajustes que um passo feito à mão mostra: [{id, regra}] */
function ajustesDoPasso(x, criador) {
  const op = x.operacao, r = String(x.resumo ?? ""), dep = x.depois ?? {}, ant = x.antes ?? {}, out = [];
  if ((op === "musica" && "musica" in dep && !dep.musica) || /silenciou a música/.test(r)) out.push({ id: "sem_musica", regra: "Sem música de fundo" });
  const pct = /pôs a música em (\d+)%/.exec(r);
  if (pct && Number(pct[1]) <= 10) out.push({ id: "musica_baixa", regra: `Música de fundo bem baixa (até ${pct[1]}%)` });
  if (op === "transicao" && /corte seco/.test(r)) out.push({ id: "corte_seco", regra: "Corte seco entre os trechos, sem transição" });
  const preset = op === "trocar_preset" && /preset para "([^"]+)"/.exec(r);
  if (preset) out.push({ id: `legenda:${preset[1]}`, regra: `Legenda no estilo ${PRESETS_DE_LEGENDA_NOME(preset[1])}` });
  if (op === "aplicar_estilo") {
    const a = (dep.estilo?.mudancas ?? []).at(-1)?.propriedades?.audio;
    if (a && (a.nivelar === true || a.voz_clara === true || a.reduzir_ruido === true)) out.push({ id: "audio_limpo", regra: "Volume igual, voz mais clara e tirar ruído ligados" });
  }
  for (const [k, v] of Object.entries(dep)) {
    if (!k.startsWith("efeitos:")) continue;
    const antes = ant[k];
    if (op === "ajustar_efeito" && v && antes && v.parametros?.atras_da_pessoa === true && antes.parametros?.atras_da_pessoa !== true)
      out.push({ id: `atras:${v.receita}`, regra: `${NOMES_DE_RECEITA(v.receita)} de preferência atrás da pessoa` });
    if (op === "remover" && !v && antes && ehAgenteNoHistorico(criador.get(k)))
      out.push({ id: `tira:${antes.receita}`, regra: `Não usar ${NOMES_DE_RECEITA(antes.receita)}` });
  }
  return out;
}
const PRESETS_DE_LEGENDA_NOME = (id) => { try { return presetEfetivo(id).nome ?? id; } catch { return id; } };
const padroesEmCache = { chave: "", valor: null };
/** Por dono: ajuste → vídeos em que apareceu (só projetos de verdade, sem os de teste). */
function padroesManuais() {
  const raiz = join(DADOS, "projetos");
  const ids = existsSync(raiz) ? readdirSync(raiz).filter((d) => !/^(teste-|qa-|comparacao-)/.test(d) && existsSync(join(raiz, d, "projeto.json"))) : [];
  const chave = ids.map((d) => `${d}:${statSync(join(raiz, d, "projeto.json")).mtimeMs}`).join("|");
  if (padroesEmCache.chave === chave && padroesEmCache.valor) return padroesEmCache.valor;
  const porDono = new Map(); // dono → Map(id → {regra, videos:Set})
  for (const d of ids) {
    let p; try { p = lerP(d); } catch { continue; }
    const criador = new Map(), quem = new Map(), achados = new Map();
    for (const x of p.historico ?? []) {
      for (const [k, v] of Object.entries(x.depois ?? {})) if (k.startsWith("efeitos:") && v && !criador.has(k)) criador.set(k, x.autor);
      if (x.desfeito || ehAgenteNoHistorico(x.autor)) continue;
      const a = nomeDaPessoa(x.autor); if (a) quem.set(a, (quem.get(a) ?? 0) + 1);
      for (const aj of ajustesDoPasso(x, criador)) achados.set(aj.id, aj);
    }
    if (!achados.size) continue;
    const pelaVoz = nomeDaPessoa(pessoaDoVideo(p));
    const dono = pelaVoz || [...quem].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!dono) continue;
    const m = porDono.get(dono) ?? new Map(); porDono.set(dono, m);
    if (!pelaVoz) (m.editados ??= new Set()).add(d); // sem voz reconhecida: o dono é quem editou
    for (const aj of achados.values()) { const e = m.get(aj.id) ?? { regra: aj.regra, videos: new Set() }; e.videos.add(p.nome || d); m.set(aj.id, e); }
  }
  padroesEmCache.chave = chave; padroesEmCache.valor = porDono;
  return porDono;
}
const semAcentoPadrao = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const lerRespondidos = () => lerJson(ARQ_PADROES, {}) ?? {};
/** Sugestões para perguntar: o mesmo ajuste em 3+ vídeos do mesmo dono, que ainda não é regra nem foi recusado. */
function sugestoesDePadrao(pessoa) {
  const resp = lerRespondidos(), regras = lerGosto(), filtro = pessoa ? nomeDaPessoa(pessoa) : null, out = [];
  for (const [dono, m] of padroesManuais()) {
    if (filtro && dono !== filtro) continue;
    for (const [id, e] of m) {
      if (e.videos.size < MINIMO_DE_VIDEOS) continue;
      const chave = `${dono}|${id}`;
      // já é regra (pela sugestão, ou escrita à mão com as mesmas primeiras palavras) ou já foi respondida: não pergunta
      const inicio = semAcentoPadrao(e.regra).split(" ").slice(0, 4).join(" ");
      if (resp[chave] || regras.some((r) => r.padrao === chave || (r.escopo === "marca" || r.pessoa === dono) && semAcentoPadrao(r.texto).includes(inicio))) continue;
      const nome = dono[0].toUpperCase() + dono.slice(1), deQuem = m.editados?.size ? `nos vídeos que ${nome} edita` : `nos vídeos de ${nome}`;
      out.push({ id: chave, pessoa: dono, regra: e.regra, videos: [...e.videos].slice(0, 6), quantos: e.videos.size, de_quem: deQuem,
        pergunta: `Notei que ${deQuem} sempre acontece isto: "${e.regra}" (em ${e.videos.size} vídeos). Vira regra?` });
    }
  }
  return out.sort((a, b) => b.quantos - a.quantos);
}
function acaoResponderPadrao(c, autor) {
  const id = String(c.padrao ?? ""), sug = sugestoesDePadrao().find((x) => x.id === id);
  if (!sug) throw Error("essa sugestão não existe mais (já virou regra ou foi respondida)");
  const resp = lerRespondidos();
  if (c.decisao === "regra") {
    const r = acaoSalvarGosto({ regra: c.regra || sug.regra, escopo: "pessoa", pessoa: sug.pessoa, padrao: id }, autor);
    resp[id] = { decisao: "regra", quando: new Date().toISOString(), por: autor || "agente" };
    writeFileSync(ARQ_PADROES, JSON.stringify(resp, null, 1));
    return { ok: true, regra: r.regra, proximo: "virou regra; aparece em Configurações → Regras de edição" };
  }
  if (c.decisao !== "nao") throw Error("decisao: regra ou nao");
  resp[id] = { decisao: "nao", quando: new Date().toISOString(), por: autor || "agente" };
  writeFileSync(ARQ_PADROES, JSON.stringify(resp, null, 1));
  return { ok: true, proximo: "não pergunto de novo sobre isso" };
}

// ---------- dois ganchos (16/10): antes de editar o resto, o começo de dois jeitos; a pessoa escolhe no cartão e o
// mind segue no clima escolhido. As escolhas ficam guardadas: quando o mesmo gosto aparece de novo, o mind pergunta
// se vira regra (gosto da casa).
const ARQ_ESCOLHAS = join(DADOS, "escolhas-de-gancho.json");
const lerEscolhas = () => lerJson(ARQ_ESCOLHAS, []) ?? [];
function acaoGanchos(c, autor) {
  const p = lerP(c.projeto);
  if (!p.conteudo.pedacos.length) throw Error("monte antes: os ganchos são o começo do corte aprovado");
  const vs = lerVersoes({ versoes: c.ganchos ?? c.versoes }, 2);
  c = { ...c, pessoa: pessoaEfetiva(c) };
  if (vs.length !== 2) throw Error("mande ganchos com 2 itens: {nome, descricao, operacoes}. Os dois jeitos devem ser bem diferentes (ex.: calmo × impacto)");
  const ate = Math.max(4, Math.min(10, Number(c.ate) || 6));
  const opcoes = vs.map((v, i) => ({ letra: "AB"[i], nome: v.nome, descricao: String((c.ganchos ?? c.versoes)[i]?.descricao ?? "").trim().slice(0, 120), operacoes: v.operacoes, slug: v.slug }));
  const prontas = opcoes.map((o) => ({ ...o, projeto: projetoDaVersao(p, o.operacoes, autor, `gancho ${o.letra}`) }));
  const t = enfileirar(p.id, "ganchos", async (trab) => {
    const dir = pasta(p.id), feitas = [];
    for (const [i, o] of prontas.entries()) {
      trab.etapa = `versão ${i + 1} de 2: gancho ${o.letra}`; trab.pct = i * 50;
      const arq = join(dir, `tmp-gancho-${trab.id}-${o.letra}.json`);
      writeFileSync(arq, JSON.stringify(o.projeto));
      try { feitas.push({ ...o, ...(await renderizar(p.id, "amostra", { de: 0, ate }, trab, { projetoArq: arq, prefixo: `gancho-${o.letra.toLowerCase()}`, registrar: false })) }); }
      finally { rmSync(arq, { force: true }); }
    }
    writeFileSync(join(dir, "ganchos.json"), JSON.stringify({ quando: new Date().toISOString(), ate, pessoa: nomeDaPessoa(c.pessoa) || null,
      opcoes: feitas.map(({ letra, nome, descricao, operacoes, arquivo }) => ({ letra, nome, descricao, operacoes, arquivo })) }));
    const cartao = blocoDoCartao({ tipo: "ganchos", projeto: p.id, nome: p.nome, ate, editor: linkDoEditor(p.id),
      opcoes: feitas.map(({ letra, nome, descricao, url }) => ({ letra, nome, descricao, url })) });
    return { ganchos: feitas.map(({ letra, nome, url }) => ({ letra, nome, url })), cartao,
      instrucao: "cole o cartao na resposta, como está, e pare: a pessoa escolhe A ou B no cartão. Depois chame escolher_gancho com a letra." };
  });
  return { trabalho: t.id, estado: t.estado, proximo: "chame estado com esperar=50 até pronto (dois renders curtos); cole o cartao que vier na saida e pare" };
}
function acaoEscolherGancho(c, autor) {
  const p = lerP(c.projeto);
  const g = lerJson(join(pasta(p.id), "ganchos.json"), null);
  const letra = String(c.letra ?? "").trim().toUpperCase().slice(0, 1);
  const o = g?.opcoes?.find((x) => x.letra === letra);
  if (!o) throw Error(g ? "letra: A ou B (as do cartão de ganchos)" : "este projeto não tem ganchos: chame ganchos antes");
  const outra = g.opcoes.find((x) => x.letra !== letra);
  let atual = p, feito = [];
  if (o.operacoes?.length) { const r = aplicarVarias(p, o.operacoes, autor); atual = r[r.length - 1].projeto; feito = r.map((x) => x.passo.resumo); gravarP(atual); }
  const pessoa = nomeDaPessoa(c.pessoa) || g.pessoa || null;
  const escolhas = lerEscolhas();
  escolhas.push({ quando: new Date().toISOString(), projeto: p.id, pessoa, escolhida: { nome: o.nome, descricao: o.descricao }, outra: outra ? { nome: outra.nome, descricao: outra.descricao } : null });
  writeFileSync(ARQ_ESCOLHAS, JSON.stringify(escolhas.slice(-300), null, 1));
  const dela = escolhas.filter((x) => !pessoa || x.pessoa === pessoa).slice(-6);
  return { ...resumoDoProjeto(atual), feito: feito.length ? feito : [`gancho ${letra} escolhido`], gancho: { letra, nome: o.nome, descricao: o.descricao },
    escolhas_anteriores: dela.length >= 3 ? dela.map((x) => `${x.escolhida.nome} (${x.escolhida.descricao}) em vez de ${x.outra?.nome ?? "?"}`) : undefined,
    proximo: `edite o resto no clima do gancho ${letra}.${dela.length >= 3 ? " Olhe as escolhas_anteriores: se a mesma preferência se repete, pergunte uma vez se vira regra (gosto da casa)." : ""}` };
}

// ---------- caderno de lições (05/10): cada correção que a pessoa faz vira uma linha que o agente lê antes de editar
const ARQ_LICOES = join(DADOS, "licoes.json");
const lerLicoes = () => lerJson(ARQ_LICOES, []) ?? [];
function acaoLicao(c, autor) {
  const texto = String(c.licao ?? c.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (texto.length < 15) throw Error("mande texto: a lição em uma frase (o que aconteceu, por que passou, como evitar)");
  const lista = lerLicoes();
  if (lista.some((l) => l.texto.toLowerCase() === texto.toLowerCase())) return { ok: true, repetida: true, total: lista.length };
  lista.push({ id: randomUUID().slice(0, 8), quando: new Date().toISOString(), autor: autor || "agente", projeto: c.projeto || null, texto });
  writeFileSync(ARQ_LICOES, JSON.stringify(lista.slice(-200), null, 1));
  return { ok: true, total: Math.min(200, lista.length), proximo: "lição guardada; ela volta para todos os agentes em acao regras" };
}

// ---------- vídeo-gabarito (05/10): o corte aprovado pela pessoa vira referência para medir uma edição nova do mesmo bruto
const PASTA_GABARITOS = join(DADOS, "gabaritos");
function trechosDaMontagem(p) {
  const linha = linhaDoTempo(p);
  return linha.pedacos.map((x) => {
    const m = p.midias.find((k) => k.id === x.midia);
    const fala = (m?.transcricao ?? []).filter((w) => (w.de + w.ate) / 2 >= x.de && (w.de + w.ate) / 2 < x.ate).map((w) => w.texto).join(" ");
    return { arquivo: m?.arquivo ?? x.midia, de: x.de, ate: x.ate, fala };
  });
}
function acaoGabarito(c) {
  const p = lerP(c.projeto);
  mkdirSync(PASTA_GABARITOS, { recursive: true });
  const nomeLivre = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  if (c.salvar === "sim" || c.salvar === true) {
    const nome = nomeLivre(c.nome || p.nome) || p.id;
    writeFileSync(join(PASTA_GABARITOS, `${nome}.json`), JSON.stringify({ nome, projeto: p.id, quando: new Date().toISOString(), trechos: trechosDaMontagem(p) }));
    return { ok: true, gabarito: nome, trechos: trechosDaMontagem(p).length };
  }
  const nome = nomeLivre(c.nome);
  const g = nome ? lerJson(join(PASTA_GABARITOS, `${nome}.json`), null) : null;
  if (!g) return { ok: true, gabaritos: existsSync(PASTA_GABARITOS) ? readdirSync(PASTA_GABARITOS).map((f) => f.replace(/\.json$/, "")) : [], proximo: "mande nome para comparar (ou salvar sim para guardar a montagem deste projeto como gabarito)" };
  // compara por arquivo do bruto: o que o gabarito tem e a montagem não (faltou) e o contrário (sobrou)
  const atual = trechosDaMontagem(p);
  const menos = (a, b) => a.flatMap((x) => {
    let partes = [{ de: x.de, ate: x.ate }];
    for (const y of b.filter((k) => k.arquivo === x.arquivo)) partes = partes.flatMap((q) => (y.ate <= q.de || y.de >= q.ate ? [q] : [{ de: q.de, ate: y.de }, { de: y.ate, ate: q.ate }].filter((r) => r.ate - r.de > 0.25)));
    return partes.map((q) => ({ arquivo: x.arquivo, de: +q.de.toFixed(2), ate: +q.ate.toFixed(2) }));
  });
  const soma = (l) => l.reduce((t, x) => t + x.ate - x.de, 0);
  const comFala = (l) => l.map((x) => {
    const m = p.midias.find((k) => k.arquivo === x.arquivo);
    return { ...x, fala: (m?.transcricao ?? []).filter((w) => (w.de + w.ate) / 2 >= x.de && (w.de + w.ate) / 2 < x.ate).map((w) => w.texto).join(" ") };
  });
  const faltou = comFala(menos(g.trechos, atual)), sobrou = comFala(menos(atual, g.trechos));
  const total = soma(g.trechos), igual = Math.max(0, total - soma(faltou));
  return { ok: true, gabarito: g.nome, acerto: `${Math.round((100 * igual) / Math.max(0.01, total))}% do gabarito está na montagem`,
    faltou, sobrou, duracao: { gabarito: +total.toFixed(1), montagem: +soma(atual).toFixed(1) } };
}


// tela inicial do dn.estudio: todos os projetos, do mais recente ao mais antigo, com links novos
/** O final deste projeto na fila ou sendo gerado: { pct, etapa, antes, desde }; nenhum: null. */
function exportandoDe(id) {
  const t = [...trabalhos.values()].find((x) => x.projeto === id && x.tipo === "final" && (x.estado === "na_fila" || x.estado === "rodando"));
  if (!t) return null;
  const antes = t.estado === "na_fila" ? fila.findIndex((x) => x.t.id === t.id) + (ocupado ? 1 : 0) : 0;
  return { estado: t.estado, pct: typeof t.pct === "number" ? t.pct : null, etapa: t.etapa ?? null, antes, desde: t.inicio ?? null, criado: t.criado };
}

// ---------- custo do vídeo (18/11): o dn.os mostrava tempo e tokens por mensagem; o total de um vídeo ninguém via.
// Cada chamada do mind fica anotada no projeto (uso.json): que ação, quanto demorou, quantas fotos da edição e de
// que turno veio. Os turnos são a ponte para o dn.os somar o tempo e os tokens do mind (agent_turn_metrics); o tempo
// de máquina e os vídeos gerados saem dos trabalhos, que já ficam guardados (valem também para vídeo antigo).
const arqDoUso = (id) => join(pasta(id), "uso.json");
function registrarUso(id, c, ms, resposta) {
  try {
    if (!id || c.acao === "regras" || c.acao === "catalogo" || !existsSync(pasta(id))) return;
    const u = lerJson(arqDoUso(id), null) ?? { turnos: {}, acoes: {}, fotos: 0 };
    const agora = new Date().toISOString(), acao = String(c.acao).slice(0, 40);
    const a = (u.acoes[acao] ??= { n: 0, ms: 0 }); a.n++; a.ms += Math.max(0, Math.round(ms));
    if (acao === "olhar" && resposta?.ok) u.fotos = (u.fotos ?? 0) + (resposta.quadros?.length ?? 0);
    const turno = String(c.turn_id ?? "");
    if (/^[0-9a-f-]{36}$/.test(turno)) { const t = (u.turnos[turno] ??= { desde: agora, chamadas: 0 }); t.chamadas++; t.ate = agora; }
    writeFileSync(`${arqDoUso(id)}.tmp`, JSON.stringify(u)); renameSync(`${arqDoUso(id)}.tmp`, arqDoUso(id));
  } catch { /* a anotação não derruba a chamada */ }
}
const TIPOS_DO_RESUMO = ["analise", "previa", "amostra", "final", "revisao", "versoes", "imagem", "ganchos"];
function resumoDoVideo(id, p, dir) {
  const feitos = readdirSync(dir).filter((f) => f.startsWith("trabalho-")).map((f) => lerJson(join(dir, f), null)).filter((t) => t?.inicio && t?.fim);
  const gerados = {}; let maquina = 0;
  for (const t of feitos) {
    const seg = Math.max(0, (t.fim - t.inicio) / 1000);
    maquina += seg;
    if (!TIPOS_DO_RESUMO.includes(t.tipo)) continue;
    const g = (gerados[t.tipo] ??= { n: 0, s: 0 }); g.n++; g.s = Math.round(g.s + seg);
  }
  const vivos = p.historico.filter((h) => !h.desfeito && h.autor !== "estudio");
  const doMind = vivos.filter((h) => ehAgenteNoHistorico(h.autor)).length;
  const u = lerJson(arqDoUso(id), null);
  return { maquina_s: Math.round(maquina), gerados, passos: { mind: doMind, pessoas: vivos.length - doMind },
    ...(u ? { fotos: u.fotos ?? 0, chamadas: Object.values(u.acoes ?? {}).reduce((s, x) => s + (x.n || 0), 0), turnos: Object.keys(u.turnos ?? {}).slice(-300) } : {}) };
}

function acaoListar() {
  const projetos = [];
  for (const id of readdirSync(join(DADOS, "projetos"))) {
    try {
      const dir = pasta(id);
      const st = statSync(join(dir, "projeto.json"));
      const p = lerP(id);
      const t = linhaDoTempo(p);
      const ultimo = p.historico[p.historico.length - 1];
      const saidas = lerJson(join(dir, "estado-saidas.json"), {});
      const capa = saidas.final ?? saidas.amostra ?? saidas.previa;
      const midias = join(dir, "midias");
      const temVideos = existsSync(midias) && readdirSync(midias).length > 0;
      projetos.push({
        projeto: id, nome: p.nome, duracao: t.duracao, cenas: t.cenas.length, atualizado: new Date(st.mtimeMs).toISOString(),
        criado: new Date((existsSync(join(dir, "pedido.json")) ? statSync(join(dir, "pedido.json")) : st).mtimeMs).toISOString(),
        autores: [...new Set(p.historico.map((h) => h.autor))],
        ultimo: ultimo ? { autor: ultimo.autor, resumo: ultimo.resumo, quando: ultimo.quando } : null,
        tem_videos: temVideos, final: (({ aqui, copia }) => aqui || !!copia)(finalDisponivel(dir, saidas.final)), etapa: etapaDe(id, p, dir, saidas, temVideos),
        // 14/10: o andamento do final vem da máquina (a lista mostra "Exportando 42%" mesmo para quem não pediu)
        exportando: exportandoDe(id),
        historico: p.historico.slice(-5).reverse().map((h) => ({ autor: h.autor, resumo: h.resumo, quando: h.quando, desfeito: !!h.desfeito })),
        capa: capa && existsSync(join(dir, capa.arquivo)) ? `${base(id)}/${capa.arquivo}` : null,
        editor: linkDoEditor(id), origem: lerJson(join(dir, "origem.json"), null),
        resumo: resumoDoVideo(id, p, dir),
        // endereço de leitura novo: o cartão no chat troca o do link vencido por este (mesmo arquivo)
        base: base(id),
        avisos: readdirSync(dir).filter((f) => f.startsWith("trabalho-")).map((f) => lerJson(join(dir, f), null))
          .filter((t) => t?.tipo === "analise" && t.estado === "pronto").sort((a, b) => (b.fim ?? 0) - (a.fim ?? 0))[0]?.avisos ?? [],
      });
    } catch {
      // ainda analisando (projeto criado pela tela ou pelo agente): aparece na lista com a etapa
      try {
        const dir = pasta(id), pedido = lerJson(join(dir, "pedido.json"), null);
        const analisando = [...trabalhos.values()].some((t) => t.projeto === id && t.tipo === "analise" && (t.estado === "na_fila" || t.estado === "rodando"));
        // análise que deu erro: aparece com o motivo (antes sumia da lista e parecia que nada tinha acontecido)
        const falhou = !analisando && pedido && !pedido.rascunho ? readdirSync(dir).filter((f) => f.startsWith("trabalho-")).map((f) => lerJson(join(dir, f), null))
          .filter((t) => t?.tipo === "analise" && t.estado === "erro").sort((a, b) => (b.fim ?? 0) - (a.fim ?? 0))[0] : null;
        if (pedido && (analisando || falhou)) {
          const quando = new Date(statSync(join(dir, "pedido.json")).mtimeMs).toISOString();
          projetos.push({ projeto: id, nome: pedido.nome || id, duracao: 0, cenas: 0, atualizado: quando, criado: quando, autores: [], historico: [],
            ultimo: falhou ? { autor: "estudio", resumo: `a análise não terminou: ${String(falhou.erro || "").slice(0, 200)}`, quando: new Date(falhou.fim ?? Date.now()).toISOString() } : null,
            tem_videos: !falhou, final: false, etapa: falhou ? "erro" : "analisando", capa: null, editor: linkDoEditor(id), origem: lerJson(join(dir, "origem.json"), null), base: base(id) });
        }
        // 30/11: projeto.json que existe mas não abre aparece com o motivo (antes sumia da lista sem aviso)
        else if (existsSync(join(dir, "projeto.json"))) {
          let motivo = "";
          try { lerP(id); } catch (e) { motivo = String(e?.message ?? e).slice(0, 200); }
          const quando = new Date(statSync(join(dir, "projeto.json")).mtimeMs).toISOString();
          projetos.push({ projeto: id, nome: pedido?.nome || id, duracao: 0, cenas: 0, atualizado: quando, criado: quando, autores: [], historico: [],
            ultimo: { autor: "estudio", resumo: `o projeto não abre: ${motivo}`, quando }, tem_videos: true, final: false, etapa: "erro", capa: null,
            editor: linkDoEditor(id), origem: lerJson(join(dir, "origem.json"), null), base: base(id) });
        }
      } catch { /* pasta sem projeto.json (análise que falhou) */ }
    }
  }
  projetos.sort((a, b) => b.atualizado.localeCompare(a.atualizado));
  // link de criação (vale 1 dia): a tela cria projeto e envia os vídeos direto ao dn.estudio, sem passar pelo chat
  // links assinados que a tela usa: criar vídeo e a biblioteca de b-roll (24/10; vão juntos em "novo" porque a função do
  // dn.os repassa este objeto inteiro)
  return { projetos, guardar_dias: GUARDAR_DIAS, novo: { url: `${PUBLICO}/a/${assinar("novo", "e", 1)}/novo`,
    broll: { leitura: `${PUBLICO}/a/${assinar(ID_DO_BROLL)}/${ID_DO_BROLL}`, edicao: `${PUBLICO}/a/${assinar(ID_DO_BROLL, "e", 1)}/${ID_DO_BROLL}` } } };
}

// login dos conectores: a tela de aprovação mora no dn.os (DNOS_URL)
const OAUTH = criarOAuth({ dados: DADOS, publico: PUBLICO, dnos: DNOS });
const doOAuth = (r) => { if (r.erro) throw Error(r.erro); return r; };

const ACOES = {
  som: (c, autor) => acaoSom(c, autor),
  sons_automaticos: (c, autor) => acaoSonsAutomaticos(c, autor),
  batidas: (c) => acaoBatidas(c),
  tirar_sons_automaticos: (c, autor) => acaoTirarSonsAutomaticos(c, autor),
  estilo_de_edicao: (c, autor) => acaoEstiloDeEdicao(c, autor),
  listar: () => acaoListar(),
  // endereço de leitura novo de um projeto; quem chama já conferiu quem pode ver
  link: (c) => {
    if (!existsSync(pasta(c.projeto))) throw Error("projeto não encontrado");
    const b = base(c.projeto);
    return { base: b, expira_em: new Date(Number(/\/a\/(\d+)\./.exec(b)[1]) * 1000).toISOString() };
  },
  rascunho: (c, autor) => acaoRascunho(c, autor),
  // continuar um envio que parou (#2801): endereço de escrita, só antes de a análise começar. A API confere o dono.
  retomar: (c) => {
    const ped = lerJson(join(pasta(c.projeto), "pedido.json"), null);
    if (!ped) throw Error("projeto não encontrado");
    return ped.rascunho ? { base: base(c.projeto, "e"), comecou: false } : { base: null, comecou: true };
  },
  // o editor da tela (#2801): endereço de escrita. A API já conferiu que a pessoa vê o vídeo. Rascunho não: a mesma chave
  // envia arquivo e começa a análise, e isso é de quem criou (`retomar`).
  abrir_edicao: (c) => {
    if (!existsSync(pasta(c.projeto))) throw Error("projeto não encontrado");
    if (lerJson(join(pasta(c.projeto), "pedido.json"), null)?.rascunho) return { base: null, enviando: true };
    return { base: base(c.projeto, "e") };
  },
  apagar: (c, autor) => acaoApagar(c, autor),
  lixeira: (c) => acaoLixeira(c),
  restaurar: (c, autor) => acaoRestaurar(c, autor),
  apagar_de_vez: (c, autor) => acaoApagarDeVez(c, autor),
  // chamadas pela função estudio-projetos, que já conferiu a sessão e o papel da pessoa no dn.os
  oauth_pedido: (c) => doOAuth(OAUTH.pedido(String(c.pedido || ""))),
  oauth_aprovar: (c) => doOAuth(OAUTH.aprovar(String(c.pedido || ""), c.usuario)),
  oauth_recusar: (c) => doOAuth(OAUTH.recusar(String(c.pedido || ""))),
  oauth_revogar: (c) => ({ revogados: OAUTH.revogarDe(String(c.usuario_id || "")) }),
  // 21/10: "Suas conexões" no dn.os — a função estudio-projetos manda o id de quem está logado (nunca o da tela)
  oauth_conexoes: (c) => ({ endereco: OAUTH.recurso, conexoes: c.usuario_id ? OAUTH.conexoesDe(String(c.usuario_id)) : [] }),
  oauth_desconectar: (c) => ({ revogados: c.usuario_id && c.cliente ? OAUTH.revogarCliente(String(c.usuario_id), String(c.cliente)) : 0 }),
  novo: (c) => acaoNovo(c),
  montar: (c, autor) => acaoMontar(c, autor),
  revisar: (c, autor) => acaoRevisar(c, autor),
  licao: (c, autor) => acaoLicao(c, autor),
  gabarito: (c) => acaoGabarito(c),
  examinar: (c) => acaoExaminar(c),
  operar: async (c, autor) => acaoOperar(c, autor),
  gerar: (c, autor) => gerarDoAgente(c, autor),
  estado: (c) => acaoEstado(c),
  // 24/11: o mind para o que roda no projeto, só quando a pessoa pede
  parar: (c, autor) => pararTrabalhos(c.projeto, nomeDoMind(autor)),
  // sem link do editor (05/10): o agente colava no chat; o cartão já tem o botão "Abrir no dn.estudio"
  ler: (c) => resumoDoProjeto(lerP(c.projeto)),
  anexar: (c, autor) => acaoAnexar(c, autor),
  musicas: (c) => {
    const h = humoresValidos(c.humor);
    return { humores: HUMORES, musicas: lerBiblioteca().filter((m) => !h.length || m.humor.some((x) => h.includes(x))).map(({ id, nome, artista, humor, duracao }) => ({ id, nome, artista, humor, duracao })),
      proximo: "acao usar_musica com projeto e musica (id); sob a voz deixe o volume vazio (5%, o padrão) — acima de 10% a música briga com a fala" };
  },
  usar_musica: (c, autor) => acaoUsarMusica(c, autor),
  // de onde baixar o final (#2801): só a API pergunta, depois de conferir quem pode ver
  final: (c) => {
    const id = String(c.projeto || ""), dir = pasta(id);
    if (!existsSync(join(dir, "projeto.json"))) throw Error("projeto não encontrado");
    const { final } = lerJson(join(dir, "estado-saidas.json"), {}), { aqui, copia } = finalDisponivel(dir, final);
    return { nome: lerP(id).nome, url: aqui ? `${base(id)}/${final.arquivo}` : null, copia: copia ? { sha256: copia.sha256, tamanho: copia.tamanho } : null };
  },
  // biblioteca de b-roll (24/10)
  broll: (c) => {
    const lista = buscarBroll(c), ass = `${PUBLICO}/a/${assinar(ID_DO_BROLL)}/${ID_DO_BROLL}`;
    const limite = Math.max(1, Math.min(200, Number(c.limite) || (c.pela_tela ? 200 : 12)));
    return { total: lista.length, origens: ORIGENS_DO_BROLL, trechos: lista.slice(0, limite).map((x) => comLinks(x, ass)),
      ...(c.pela_tela ? { envio: `${PUBLICO}/a/${assinar(ID_DO_BROLL, "e", 1)}/${ID_DO_BROLL}/broll` } : {}),
      proximo: lista.length ? "achou: acao broll_usar com projeto e broll (id). Confira a miniatura antes se a descrição for vaga." : "nada na biblioteca com isso: traga o trecho (broll_guardar com url e de/ate, ou de uma mídia do projeto) e guarde para a próxima vez" };
  },
  broll_guardar: (c, autor) => acaoBrollGuardar(c, autor),
  broll_usar: (c, autor) => acaoBrollUsar(c, autor),
  broll_editar: (c) => acaoBrollEditar(c),
  broll_apagar: (c) => acaoBrollApagar(c),
  // gosto da casa e dois ganchos (16/10)
  gosto: (c) => { const q = pessoaEfetiva(c); const l = q ? gostoPara(q) : lerGosto(); return { ...(q ? { de: q } : {}), regras: l, medidas: medidasDoGosto(q) }; },
  salvar_gosto: (c, autor) => acaoSalvarGosto(c, autor),
  apagar_gosto: (c) => acaoApagarGosto(c),
  // 17/10: o que as pessoas mudam à mão em vários vídeos vira sugestão de regra (a Cora pergunta; a tela também mostra)
  padroes: (c) => ({ sugestoes: sugestoesDePadrao(c.pessoa) }),
  responder_padrao: (c, autor) => acaoResponderPadrao(c, autor),
  ganchos: (c, autor) => acaoGanchos(c, autor),
  escolher_gancho: (c, autor) => acaoEscolherGancho(c, autor),
  // vozes (17/10): cadastro, identificação, nome automático
  vozes: () => ({ vozes: vozesParaTela() }),
  cadastrar_voz: (c, autor) => acaoCadastrarVoz(c, autor),
  apagar_voz: (c) => acaoApagarVoz(c),
  vozes_do_video: (c) => acaoVozesDoVideo(c),
  // só pela função estudio-projetos, que confere quem está logado (quem_id)
  responder_voz: (c) => { if (!c.pela_tela) throw Error("responder ao pedido só pelo cartão no chat"); return acaoResponderVoz(c); },
  estado_da_voz: (c) => { if (!c.pela_tela) throw Error("só pela tela"); return acaoEstadoDaVoz(c); },
  identificar_vozes: (c) => { lerP(c.projeto); const t = enfileirar(c.projeto, "vozes", (trab) => identificarVozes(c.projeto, trab, { todas: true }));
    return { trabalho: t.id, estado: t.estado, proximo: "chame estado com esperar=50 até pronto; a saida diz quem fala e a pessoa_do_video" }; },
  nomes_automaticos: (c, autor) => acaoNomesAutomaticos(c, autor),
  // vídeos aprovados como referência (17/10)
  guardar_referencia: (c, autor) => acaoGuardarReferencia(c, autor),
  referencias: (c) => acaoReferencias(c),
  tirar_referencia: (c) => acaoTirarReferencia(c),
  ver: (c) => acaoVer(c),
  olhar: (c, autor) => acaoOlhar(c, autor),
  // referência (15/10): estudar o vídeo que a pessoa gosta, comparar com o nosso e guardar o jeito com nome
  estudar: (c) => acaoEstudar(c),
  comparar: (c) => acaoComparar(c),
  copiar_estilo: (c, autor) => acaoCopiarEstilo(c, autor),
  salvar_estilo: (c, autor) => acaoSalvarEstilo(c, autor),
  usar_estilo: (c, autor) => acaoUsarEstilo(c, autor),
  tirar_fundo: (c) => acaoTirarFundo(c),
  versoes: (c, autor) => acaoVersoes(c, autor),
  legenda: (c) => acaoLegenda(c),
  // 08/10 (passo 4): o agente diz o que conferiu na amostra/final e recebe o cartão (com "Conferido antes de mostrar")
  conferir: (c) => {
    const arq = join(pasta(c.projeto), `trabalho-${c.trabalho}.json`);
    const t = trabalhos.get(c.trabalho) ?? lerJson(arq, null);
    if (!t || t.projeto !== c.projeto) throw Error("trabalho não encontrado neste projeto (use o trabalho da amostra ou do final)");
    if (!t.saida?.cartao_reservado) return { ok: true, cartao: t.saida?.cartao ?? null, proximo: "este trabalho não tem conferência pendente: cole o cartao, se houver" };
    const problemas = String(c.problemas ?? "").trim();
    if (problemas) return { ok: true, proximo: "corrija o que achou e gere de novo; a pessoa ainda não viu esta versão", problemas };
    const conferido = (Array.isArray(c.conferido) ? c.conferido : String(c.conferido ?? "").split(/[;\n]/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 8).map((x) => x.slice(0, 80));
    if (conferido.length < 2) throw Error("diga o que você conferiu (pelo menos 2 itens curtos: textos, rosto, legenda, ritmo…) olhando a folha de quadros");
    const cartao = blocoDoCartao({ ...t.saida.cartao_reservado, conferido });
    t.saida = { ...t.saida, cartao, conferido }; delete t.saida.cartao_reservado;
    writeFileSync(arq, JSON.stringify(t));
    return { ok: true, cartao, instrucao: "cole o cartao na sua resposta, como está; no final, entregue o arquivo com a skill dnos-midia" };
  },
  // 08/10 (passo 3 da direção): os momentos fortes que a fala do corte oferece, com função e recursos sugeridos
  momentos: (c) => {
    const p = lerP(c.projeto);
    if (!p.conteudo.pedacos.length) throw Error("o projeto ainda não tem montagem: monte antes (os momentos saem da fala do corte)");
    const termos = String(lerJson(join(pasta(p.id), "pedido.json"), {})?.termos ?? "").split(",");
    const linha = linhaDoTempo(p), momentos = momentosDaFala(linha, termos);
    return { ok: true, duracao: +linha.duracao.toFixed(1), momentos,
      como_usar: "Pontos de partida, não ordem: escolha pelo ritmo da duração (skill dnos-estudio-direcao) — nem todo momento vira efeito, e respiro também é direção. A mesma frase pode aparecer com mais de uma função; escolha uma. No roteiro visual (propor etapa 2), use o de deste momento e escreva o visual sem repetir a frase." };
  },
  propor: (c, autor) => proporComCapa(c, autor),
  retranscrever: (c, autor) => acaoRetranscrever(c, autor),
  imagem: (c, autor) => acaoImagem(c, autor),
  // cena animada (06/10): com receita motion, só o contrato e o código dos modelos (o catálogo inteiro é grande)
  salvar_modelo: (c, autor) => acaoSalvarModelo(c, autor),
  catalogo: (c) => c?.receita === "animacoes" ? buscarAnimacoes(c) : c?.receita === "motion" ? { cenas_animadas: catalogoDeMotion(true), modelos_salvos: lerModelos().map(({ id, nome, descricao, duracao, por_cima, campos }) => ({ id, nome, descricao, duracao, por_cima, campos: campos.map(({ chave, rotulo, tipo }) => ({ chave, rotulo, tipo })) })),
    como_usar_salvos: "modelo salvo pela equipe: operar → efeito com receita motion, duracao (vazio = a do modelo) e parametros {modelo: <id mm-…>, campos_motion: [{chave, valor}]}. Prefira um modelo salvo quando ele serve: foi aprovado." } : ({ ...catalogoParaAgentes(),
    estilos_proprios: lerEstilos().map(({ id, nome, descricao, referencia }) => ({ id, nome, resumo: descricao.split("\n").slice(0, 3).join(" / ").slice(0, 220), referencia })),
    animacoes_prontas: resumoDasAnimacoes(),
    presets_dnia: lerPresets().map(({ id, nome, descricao, quando, look, transicao, progresso, efeitos }) => ({ id, nome, descricao, quando, look, transicao, barra_de_progresso: progresso, efeitos_que_combinam: efeitos })), como_usar: "estilo de edição (pacote inteiro): acao estilo_de_edicao com estilo; estilo de vídeo (só cor/transição/barra): operar → {tipo: estilo_de_video, estilo}; efeito: operar → {tipo: efeito, receita, parametros}; legenda/look sozinhos: trocar_preset / aplicar_estilo imagem.look; transição: operar → transicao" }),
};

// ---------- projeto aberto pela tela (#2801): o endereço vem da API do HS.OS, que já gravou de quem ele é.
function acaoRascunho(c, autor) {
  const id = String(c.projeto || "");
  if (!/^[a-z0-9-]{3,64}$/.test(id)) throw Error("projeto inválido");
  if (existsSync(pasta(id))) throw erroComStatus("já existe um projeto com esse endereço", 409);
  conferirEspaco(Math.max(0, Number(c.bytes) || 0));
  mkdirSync(join(pasta(id), "midias"), { recursive: true }); mkdirSync(join(pasta(id), "saidas"), { recursive: true });
  writeFileSync(join(pasta(id), "pedido.json"), JSON.stringify({ nome: String(c.nome || "Vídeo").trim().slice(0, 80) || "Vídeo", origem: "estudio", autor, rascunho: true }));
  // é a Cora que recebe o aviso no fim da análise
  writeFileSync(join(pasta(id), "origem.json"), JSON.stringify({ chat: null, agente: "cora", quando: new Date().toISOString() }));
  return { projeto: id, base: base(id, "e") };
}

// ---------- apagar (13/10, pedido do Rodrigo): o projeto sai da lista na hora. A pasta vai para a lixeira
// (DADOS/lixeira) e some de vez em LIXEIRA_DIAS.
// Lixeira na tela (30/11, pedido do Rodrigo: "uma lixeira que armazena por 15 dias os vídeos apagados"): cada item
// guarda lixeira.json (nome, quando, quem, a pasta e o arquivado do dn.os) para a tela listar, restaurar ou apagar de vez.
// A função do dn.os esconde o que está em pasta que a pessoa não vê e devolve a pasta ao restaurar.
const LIXEIRA_DIAS = 15;
const ITEM_DA_LIXEIRA = /^([a-z0-9-]{3,64})--(\d{10,15})$/;
function mandarParaLixeira(id, info) {
  const dir = pasta(id), lixeira = join(DADOS, "lixeira");
  mkdirSync(lixeira, { recursive: true });
  let nome = id;
  try { nome = lerP(id).nome || lerJson(join(dir, "pedido.json"), null)?.nome || id; } catch { nome = lerJson(join(dir, "pedido.json"), null)?.nome || id; }
  const quando = Date.now(), item = `${id}--${quando}`;
  try { writeFileSync(join(dir, "lixeira.json"), JSON.stringify({ nome, apagado_em: new Date(quando).toISOString(), ...info })); } catch { /* sem o arquivo, a tela mostra o id */ }
  renameSync(dir, join(lixeira, item));
  return item;
}
function acaoApagar(c, autor) {
  if (!c.pela_tela) throw Error("apagar projeto só pela tela do dn.estudio");
  const id = String(c.projeto || ""), dir = pasta(id);
  if (!existsSync(dir)) throw Error("projeto não encontrado");
  if ([...trabalhos.values()].some((t) => t.projeto === id && (t.estado === "na_fila" || t.estado === "rodando")))
    throw Error("o vídeo ainda está sendo processado; espere terminar para apagar");
  if (c.so_rascunho && !lerJson(join(dir, "pedido.json"), null)?.rascunho) throw Error("a análise deste vídeo já começou; apague pela lista");
  const pastaId = /^[0-9a-f-]{36}$/.test(String(c.pasta_id || "")) ? String(c.pasta_id) : null;
  const item = mandarParaLixeira(id, { por: autor, pasta_id: pastaId, arquivado: c.arquivado === true });
  console.log(`[apagar] ${id} por ${autor} → lixeira/${item}`);
  return { apagado: id, item, lixeira_dias: LIXEIRA_DIAS };
}
function acaoLixeira(c) {
  if (!c.pela_tela) throw Error("a lixeira é só pela tela do dn.estudio");
  const lixeira = join(DADOS, "lixeira");
  const itens = [];
  if (existsSync(lixeira)) for (const f of readdirSync(lixeira)) {
    const m = ITEM_DA_LIXEIRA.exec(f);
    if (!m) continue;
    const dir = join(lixeira, f), info = lerJson(join(dir, "lixeira.json"), null) ?? {};
    const quando = Number(m[2]);
    let duracao = 0;
    try { duracao = linhaDoTempo(lerProjeto(JSON.parse(readFileSync(join(dir, "projeto.json"), "utf8")))).duracao; } catch { /* sem projeto.json: envio que não chegou a virar projeto */ }
    itens.push({ item: f, projeto: m[1], nome: info.nome || lerJson(join(dir, "pedido.json"), null)?.nome || m[1], duracao,
      apagado_em: info.apagado_em || new Date(quando).toISOString(), por: info.por || null, motivo: info.motivo || null,
      pasta_id: info.pasta_id || null, some_em: new Date(quando + LIXEIRA_DIAS * 86400_000).toISOString(),
      tem_videos: existsSync(join(dir, "midias")) && readdirSync(join(dir, "midias")).some((x) => !x.endsWith(".parcial")) });
  }
  itens.sort((a, b) => b.apagado_em.localeCompare(a.apagado_em));
  return { itens, lixeira_dias: LIXEIRA_DIAS };
}
function itemDaLixeira(c) {
  const item = String(c.item || ""), m = ITEM_DA_LIXEIRA.exec(item);
  if (!m) throw Error("item da lixeira inválido");
  const dir = join(DADOS, "lixeira", item);
  if (!existsSync(dir)) throw Error("esse vídeo não está mais na lixeira");
  return { item, id: m[1], dir };
}
function acaoRestaurar(c, autor) {
  if (!c.pela_tela) throw Error("restaurar só pela tela do dn.estudio");
  const { item, id, dir } = itemDaLixeira(c);
  if (existsSync(join(DADOS, "projetos", id))) throw Error("já existe um projeto com esse endereço na lista; apague ou renomeie o outro antes");
  const info = lerJson(join(dir, "lixeira.json"), null) ?? {};
  renameSync(dir, join(DADOS, "projetos", id));
  rmSync(join(DADOS, "projetos", id, "lixeira.json"), { force: true });
  console.log(`[restaurar] ${id} por ${autor} (de lixeira/${item})`);
  return { restaurado: id, nome: info.nome || id, pasta_id: info.pasta_id || null, arquivado: info.arquivado === true };
}
function acaoApagarDeVez(c, autor) {
  if (!c.pela_tela) throw Error("apagar de vez só pela tela do dn.estudio");
  const { item, dir } = itemDaLixeira(c);
  rmSync(dir, { recursive: true, force: true });
  console.log(`[apagar de vez] lixeira/${item} por ${autor}`);
  return { apagado_de_vez: item };
}

// ---------- limpeza: projeto parado há mais de GUARDAR_DIAS perde os vídeos (originais,
// saídas e temporários); fica o projeto.json, para o histórico continuar legível.
function limpar() {
  const limite = Date.now() - GUARDAR_DIAS * 86400_000;
  const lixeira = join(DADOS, "lixeira");
  if (existsSync(lixeira)) for (const f of readdirSync(lixeira)) {
    const quando = Number(f.split("--").pop());
    if (quando && quando < Date.now() - LIXEIRA_DIAS * 86400_000) rmSync(join(lixeira, f), { recursive: true, force: true });
  }
  for (const id of readdirSync(join(DADOS, "projetos"))) {
    try {
      const dir = join(DADOS, "projetos", id);
      const midias = join(dir, "midias");
      const pedidoArq = join(dir, "pedido.json"), rascunho = lerJson(pedidoArq, null)?.rascunho === true;
      // #2801: envio que ninguém terminou vai inteiro para a lixeira depois de 1 dia sem chegar nada, mesmo com vídeo já
      // completo: fora da lista, ninguém o via nem conseguia apagar, e cada um ocupa até 8 GB
      const parado = rascunho && Math.max(statSync(pedidoArq).mtimeMs, ...(existsSync(midias) ? readdirSync(midias).map((f) => statSync(join(midias, f)).mtimeMs) : [])) < Date.now() - 86400_000;
      let apagouEnvio = false;
      if (existsSync(midias)) for (const f of readdirSync(midias)) if (f.endsWith(".parcial") && statSync(join(midias, f)).mtimeMs < Date.now() - 86400_000) { rmSync(join(midias, f), { force: true }); apagouEnvio = true; }
      // 14/10 (pedido do Rodrigo): envio abandonado leva o projeto junto. Se, sem o pedaço parado, não sobra nenhum
      // vídeo completo e o projeto nunca foi analisado, ele vai para a lixeira (some em LIXEIRA_DIAS, recuperável).
      const sobrou = existsSync(midias) && readdirSync(midias).some((f) => !f.endsWith(".parcial"));
      if ((parado || (apagouEnvio && !sobrou)) && !existsSync(join(dir, "projeto.json"))
        && ![...trabalhos.values()].some((t) => t.projeto === id && t.estado !== "pronto" && t.estado !== "erro")) {
        mandarParaLixeira(id, { por: "estudio", motivo: "envio abandonado" });
        continue;
      }
      if (statSync(join(dir, "projeto.json")).mtimeMs > limite) continue;
      if ([...trabalhos.values()].some((t) => t.projeto === id && t.estado !== "pronto" && t.estado !== "erro")) continue;
      // #2801: final que ainda não subiu para a cópia fica, sozinho, até ela dar certo (no original ia junto)
      const { final } = lerJson(join(dir, "estado-saidas.json"), {}), { aqui, copia } = finalDisponivel(dir, final);
      if (aqui && !copia) {
        console.log(`[limpeza] ${id}: o final ainda não está na cópia de segurança e fica`);
        for (const f of readdirSync(join(dir, "saidas"))) if (`saidas/${f}` !== final.arquivo) rmSync(join(dir, "saidas", f), { recursive: true, force: true });
      }
      for (const sub of readdirSync(dir)) {
        if (sub === "saidas" && aqui && !copia) continue;
        if (sub === "midias" || sub === "saidas" || sub === "proxies" || sub.startsWith("tmp-")) rmSync(join(dir, sub), { recursive: true, force: true });
      }
    } catch { /* projeto sem projeto.json (análise que falhou): fica para a próxima */ }
  }
}
limpar();
setInterval(limpar, 6 * 3600_000).unref();

// ---------- ferramentas por time (28/10, pedido do Rodrigo): o time que desligou o dn.estudio não usa nem pelo mind
// nem pelo conector logado. Quem decide é o dn.os (executor-bridge, ferramenta_pode), pelo turno ou pela pessoa.
// ⚠️ HS.OS fora do ar ou sem resposta: RECUSA (#2801). No original seguia, e a queda da API virava porta aberta.
const ACESSO_NAO_CONFIRMADO = { ok: false, erro: "acesso_nao_confirmado", dica: "O HS.OS não confirmou agora se esta pessoa pode usar o HS.Estúdio. Tente de novo em um minuto; se repetir, avise que o estúdio está fora e que o administrador precisa olhar." };
const podeEmCache = new Map(); // "t:<turno>" | "u:<pessoa>" → { pode, ate }
async function estudioBarrado(c, quem) {
  if (c.acao === "regras" || c.acao === "catalogo") return null;
  const turno = String(c.turn_id ?? "").trim();
  const pessoa = quem?.usuario?.id ?? null;
  if (!quem && !/^[0-9a-f-]{36}$/.test(turno)) {
    return { ok: false, erro: "falta_turn_id", dica: "Mande turn_id = o do cabeçalho [dn.os · turno …] desta conversa e repita a mesma chamada." };
  }
  if (!PONTE_LIGADA || (quem && !pessoa)) return ACESSO_NAO_CONFIRMADO;
  const chave = pessoa ? `u:${pessoa}` : `t:${turno}`;
  const guardado = podeEmCache.get(chave);
  let pode = guardado && guardado.ate > Date.now() ? guardado.pode : null;
  if (pode === null || (!pessoa && !turnoConhecido(turno))) {
    try {
      const r = await fetch(BRIDGE, { method: "POST", headers: cabecalhosDaPonte(),
        body: JSON.stringify({ action: "ferramenta_pode", ferramenta: "estudio", ...(pessoa ? { user_id: pessoa } : { turn_id: turno }) }), signal: AbortSignal.timeout(8_000) });
      const j = await r.json().catch(() => ({}));
      // 03/12: o dn.os devolve também quem é o turno (origem, hora, conversa): base do copiar estilo e do pular etapa
      if (!pessoa && r.ok) {
        if (turnosDoDnos.size > 500) turnosDoDnos.clear();
        if (j.turno && typeof j.turno === "object") {
          turnosDoDnos.set(turno, { id: turno, origem: String(j.turno.origem || ""), de_mind: !!j.turno.de_mind, em: String(j.turno.em || ""), sessao: String(j.turno.sessao || "") });
        } else {
          // dn.os sem a resposta nova (ponte antiga, cliente congelado) ou turno desconhecido: não pergunta de novo a cada chamada
          turnosDoDnos.set(turno, { id: turno, origem: "", de_mind: false, em: "", sessao: "", ate: Date.now() + 5 * 60_000 });
        }
      }
      if (r.ok && typeof j.pode === "boolean") {
        pode = j.pode;
        if (podeEmCache.size > 500) podeEmCache.clear();
        podeEmCache.set(chave, { pode, ate: Date.now() + 60_000 });
      }
    } catch (e) { console.error("ferramenta_pode falhou:", e?.message ?? e); }
  }
  if (pode === null) return ACESSO_NAO_CONFIRMADO;
  return pode ? null : { ok: false, erro: "sem_acesso_ao_estudio",
    dica: "Esta pessoa não tem acesso ao HS.Estúdio. Não faça por outro caminho. Diga em uma linha que quem libera é o administrador do HS.OS." };
}

// ---------- MCP (Streamable HTTP, respostas em JSON): uma ferramenta, editar_video
const VERSOES_MCP = ["2025-06-18", "2025-03-26", "2024-11-05"];
async function mensagemMcp(m, quem) {
  const ok = (result) => ({ jsonrpc: "2.0", id: m.id, result });
  const erro = (code, message) => ({ jsonrpc: "2.0", id: m.id, error: { code, message } });
  if (m.id === undefined || m.id === null) return null; // notificação: não responde
  switch (m.method) {
    case "initialize":
      return ok({
        protocolVersion: VERSOES_MCP.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSOES_MCP[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "dnos-estudio", version: "1.0.0" },
        instructions: "dn.estudio. Antes da primeira edição numa conversa, chame editar_video com acao \"regras\" e siga o que vier (é a skill dnos-estudio-video: briefing, análise, montagem com aprovação, amostra com aprovação, final). Nunca gere amostra nem final sem a pessoa aprovar. Referência visual com pedido de aplicar o estilo (copiar estilo): acao \"copiar_estilo\" passo \"referencia\" antes de tudo, e releia a seção \"Modo COPIAR ESTILO\" da skill dnos-estudio-direcao.",
      });
    case "ping": return ok({});
    // anotações: sem elas, o OpenClaw pede aprovação a cada chamada em alguns modos de conversa
    // (visto no probe de 02/10). Nada aqui é destrutivo — toda mudança fica no histórico, com desfazer.
    case "tools/list": return ok({ tools: [{ name: "editar_video", title: "Editar vídeo (dn.estudio)", description: DESCRICAO, inputSchema: parametros,
      annotations: { title: "Editar vídeo (dn.estudio)", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } }] });
    case "tools/call": {
      if (m.params?.name !== "editar_video") return erro(-32602, `ferramenta desconhecida: ${m.params?.name}`);
      const c = montarPedido(m.params?.arguments ?? {});
      // 21/10: "veio da tela, logado como fulano" só a função do dn.os pode dizer (ela confere a sessão). Pelo MCP,
      // esses campos permitiam responder a autorização de voz de outra pessoa ou apagar projeto: saem aqui.
      for (const k of ["pela_tela", "quem_id", "quem_nome", "usuario", "usuario_id", "__ensaio", "__so_avisos", "__pessoa_logada", "__capa_ver", "da_tela", "agente_da_conversa"]) delete c[k]; // da_tela é só da tela (/api): pelo MCP pulava as etapas
      if (quem) c.__pessoa_logada = true; // copiar estilo (03/12): pessoa logada aprova direto
      // apagar projeto é só pela tela do dn.os (botão Apagar, com confirmação): agente nunca apaga
      // login dos conectores (oauth_*) é só pela função do dn.os, que confere quem está logado: pelo MCP, um app
      // conectado não lista nem corta a conexão de ninguém (21/10)
      const fazer = ["apagar", "rascunho", "retomar", "abrir_edicao", "final", "broll_apagar", "lixeira", "restaurar", "apagar_de_vez"].includes(c.acao) || /^oauth_/.test(String(c.acao)) ? null : ACOES[c.acao];
      const barrado = await estudioBarrado(c, quem);
      if (barrado) return ok({ content: [{ type: "text", text: JSON.stringify(barrado) }], isError: true });
      let resposta;
      const inicioDaChamada = Date.now();
      try {
        // pessoa conectada pelo login assina como "claude (rodrigo)"; agente com a chave do dn.estudio diz quem é
        const autor = quem?.autor ?? String(c.autor || "agente").toLowerCase().slice(0, 40);
        if (!quem) avisarTelaDoMind(c.projeto, autor, c.turn_id);
        if (!quem && c.acao === "novo" && /^[a-z0-9_-]{2,40}$/.test(autor) && autor !== "agente") c.agente_da_conversa = autor;
        // o que mudaram desde o seu último passo, olhado ANTES da ação (depois dela, o último passo é o seu)
        let mexeram = [];
        try { if (c.projeto && existsSync(join(pasta(c.projeto), "projeto.json"))) mexeram = mudancasDosOutros(lerP(c.projeto), autor); } catch { /* projeto inválido: a ação diz */ }
        // copiar estilo (03/12): pedido com imagem + "aplica este estilo" marca o projeto; amostra e final do mind travam
        // até a referência vista, a ficha, os quadros parados e a aprovação vinda de uma resposta nova da pessoa
        let marcou = false, trava = null, intencao = null, notaPular = null;
        if (!quem && ACOES_QUE_MARCAM.has(c.acao)) {
          // pular etapa (confirmar sim no gerar, direto no novo) só vale se a PESSOA pediu, pelo sentido do pedido dela
          const pedePular = (c.acao === "gerar" && (c.confirmar === true || c.confirmar === "sim"))
            || (c.acao === "novo" && c.briefing && typeof c.briefing === "object" && (c.briefing.direto === true || c.briefing.direto === "sim"));
          let jaMarcado = false;
          try { jaMarcado = !!c.projeto && !!lerCE(lerP(c.projeto)) && !lerCE(lerP(c.projeto)).saiu; } catch { /* projeto inválido: a ação diz */ }
          if (!jaMarcado || pedePular) intencao = await intencaoDoTurno(c.turn_id, { pular: pedePular });
          if (pedePular && intencao?.pular_aprovacao !== true) {
            if (c.acao === "gerar") delete c.confirmar; else delete c.briefing.direto;
            notaPular = intencao ? "Ignorei o pular etapa (confirmar/direto): a pessoa não pediu para pular neste pedido. Siga as etapas; se ela quiser direto, ela diz." : "Ignorei o pular etapa (confirmar/direto): não consegui confirmar no dn.os que a pessoa pediu para pular. Siga as etapas.";
          }
        }
        if (!quem && c.projeto && ACOES_QUE_MARCAM.has(c.acao)) {
          try { marcou = marcarCopiarEstilo(c.projeto, c.turn_id, intencao); } catch (e) { console.error("copiar estilo (marcar):", e?.message ?? e); }
          // o cartão de som e acabamento (propor etapa 3) leva ao final: no copiar estilo, só depois da amostra comparada
          const modoDoRender = c.acao === "gerar" ? c.modo : c.acao === "versoes" ? (c.modo === "amostra" ? "amostra" : "final") : c.acao === "ganchos" ? "amostra"
            : c.acao === "propor" && Number(c.etapa) === 3 ? "final" : null;
          if (modoDoRender) { try { const pp = lerP(c.projeto); const tt = turnosDoDnos.get(String(c.turn_id || "")); trava = travaDoGerar(lerCE(pp), modoDoRender, { amostraEm: amostraEmDe(pp.id), turno: tt && !tt.ate ? { ...tt, id: tt.id ?? String(c.turn_id) } : null }); } catch { /* projeto inválido: a ação diz */ } }
        }
        resposta = c.acao === "regras" ? { ok: true, ...(await acaoRegras(quem)) }
          : trava ? { ok: true, ...trava, metodo: METODO_COPIAR_ESTILO }
          : fazer ? { ok: true, ...(await fazer(c, autor)) }
          : { ok: false, erro: `ação desconhecida: ${c.acao}` };
        if (!quem && resposta.ok && ACOES_QUE_MARCAM.has(c.acao) && resposta.projeto && typeof resposta.projeto === "string" && resposta.projeto !== c.projeto) {
          try { marcou = marcarCopiarEstilo(resposta.projeto, c.turn_id, intencao) || marcou; } catch { /* segue */ }
        }
        if (notaPular) resposta.aviso_pular = notaPular;
        if (marcou) resposta.copiar_estilo_ativo = `${METODO_COPIAR_ESTILO}\nComece agora por acao copiar_estilo passo referencia. Amostra e final deste vídeo ficam travados até a pessoa aprovar os quadros parados.`;
        if (mexeram.length && resposta.ok && !resposta.mexeram) {
          resposta.mudou_desde_voce = mexeram.slice(-10).map(descreverPasso);
          resposta.aviso_mudancas = "A pessoa (ou outro agente) mudou o projeto desde a sua última ação (mudou_desde_voce). Leve isso em conta e não desfaça o que ela fez sem perguntar.";
        }
      } catch (e) { resposta = { ok: false, erro: String(e?.message ?? e).slice(0, 800) }; }
      registrarUso(c.projeto || resposta?.projeto, c, Date.now() - inicioDaChamada, resposta);
      // "ver": a folha de quadros vai como imagem, para o agente olhar de verdade
      const imagens = [resposta._imagem_b64, ...(resposta._imagens_b64 ?? [])].filter(Boolean); delete resposta._imagem_b64; delete resposta._imagens_b64;
      return ok({ content: [{ type: "text", text: JSON.stringify(resposta) }, ...imagens.map((data) => ({ type: "image", data, mimeType: "image/jpeg" }))], isError: !resposta.ok });
    }
    default: return erro(-32601, `método não suportado: ${m.method}`);
  }
}

// ---------- HTTP
function responder(res, status, corpo, extra = {}) {
  // 19/11: resposta em JSON nunca fica em cache. O "arquivo não encontrado" de um trecho ainda sendo gerado (a mistura
  // da etapa 3, o quadro da capa) ficava guardado uns 3 minutos na borda e o arquivo, já pronto, seguia dando 404.
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "no-store", ...extra });
  res.end(JSON.stringify(corpo));
}
/** Corpo de formulário (o /token do OAuth) ou JSON. */
async function corpoForm(req) {
  const partes = []; let tam = 0;
  for await (const p of req) { tam += p.length; if (tam > 100_000) throw Error("corpo grande demais"); partes.push(p); }
  const txt = Buffer.concat(partes).toString("utf8");
  if (/json/.test(req.headers["content-type"] || "")) return JSON.parse(txt || "{}");
  return Object.fromEntries(new URLSearchParams(txt));
}
async function corpoJson(req, limite = 20_000_000) {
  let tam = 0; const partes = [];
  for await (const p of req) { tam += p.length; if (tam > limite) throw Error("corpo grande demais"); partes.push(p); }
  return JSON.parse(Buffer.concat(partes).toString("utf8") || "{}");
}
const TIPOS = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".m4v": "video/mp4", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac", ".m4a": "audio/mp4" };

/** Tipo pelo conteúdo, para arquivo sem extensão (vídeo baixado do Drive). O app do Mac (WebKit, como o
    Safari) não toca mídia entregue como application/octet-stream; o Chrome adivinha (visto em 03/10). */
function tipoPeloConteudo(arq) {
  try {
    const fd = openSync(arq, "r"), b = Buffer.alloc(16);
    readSync(fd, b, 0, 16, 0); closeSync(fd);
    if (b.toString("latin1", 4, 8) === "ftyp") return b.toString("latin1", 8, 12) === "qt  " ? "video/quicktime" : "video/mp4";
    if (b.toString("latin1", 0, 4) === "\x1aE\xdf\xa3") return "video/webm";
    if (b.toString("latin1", 0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio/mpeg";
    if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WAVE") return "audio/wav";
    if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
    if (b.toString("latin1", 1, 4) === "PNG") return "image/png";
  } catch { /* sem leitura: fica o genérico */ }
  return "application/octet-stream";
}
const tiposPorArquivo = new Map();

function servirArquivo(req, res, arq) {
  const st = statSync(arq);
  let tipo = TIPOS[extname(arq).toLowerCase()];
  if (!tipo) { tipo = tiposPorArquivo.get(arq) ?? tipoPeloConteudo(arq); tiposPorArquivo.set(arq, tipo); }
  // o projeto muda a cada passo: nunca do cache (abrir o editor mostrava uma versão de até 5 min atrás)
  const cab = { "content-type": tipo, "accept-ranges": "bytes", "access-control-allow-origin": "*", "cache-control": arq.endsWith(".json") ? "no-store" : "private, max-age=300",
    // versão do arquivo (11/10): o editor guarda a cópia leve no computador e só baixa de novo quando ela muda
    "x-dnos-versao": `${Math.round(st.mtimeMs)}-${st.size}`, "access-control-expose-headers": "x-dnos-versao, content-length, content-range" };
  // botão "Baixar" do chat: desce com nome, em vez de abrir na aba (o <a download> não vale para outro domínio)
  const nome = (new URL(req.url, "http://x").searchParams.get("baixar") ?? "").replace(/[\u0000-\u001f"\\/:]/g, "").trim().slice(0, 120);
  if (nome) cab["content-disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`;
  if (req.method === "HEAD") { res.writeHead(200, { ...cab, "content-length": st.size }); return res.end(); }
  const faixa = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  // leitura que falha no meio (arquivo trocado, cliente saiu) só fecha a conexão
  const enviar = (opcoes) => { const r = createReadStream(arq, opcoes); r.on("error", () => res.destroy()); r.pipe(res); };
  if (faixa) {
    // "bytes=-N" = os últimos N bytes
    let ini = faixa[1] ? Number(faixa[1]) : Math.max(0, st.size - Number(faixa[2] || 0));
    let fim = faixa[1] && faixa[2] ? Math.min(Number(faixa[2]), st.size - 1) : st.size - 1;
    // pedaço fora do arquivo: 416, não erro (derrubava o serviço em 03/10 quando o arquivo mudava de tamanho)
    if (!Number.isFinite(ini) || ini >= st.size || ini > fim) {
      res.writeHead(416, { ...cab, "content-range": `bytes */${st.size}` });
      return res.end();
    }
    res.writeHead(206, { ...cab, "content-range": `bytes ${ini}-${fim}/${st.size}`, "content-length": fim - ini + 1 });
    enviar({ start: ini, end: fim });
  } else {
    res.writeHead(200, { ...cab, "content-length": st.size });
    enviar({});
  }
}

// rede de segurança: um erro solto não derruba o dn.estudio inteiro (trabalhos na fila e quem está editando)
process.on("unhandledRejection", (e) => console.error("promessa sem tratamento:", e?.stack ?? e));
process.on("uncaughtException", (e) => console.error("exceção sem tratamento:", e?.stack ?? e));

createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, PUT, POST, OPTIONS", "access-control-allow-headers": "content-type, authorization, range, mcp-session-id, mcp-protocol-version", "access-control-expose-headers": "www-authenticate, mcp-session-id" });
      return res.end();
    }
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/saude") return responder(res, 200, { ok: true, fila: fila.length, ocupado });

    // ---------- login dos conectores (OAuth do MCP)
    if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) return responder(res, 200, OAUTH.metadadosDoRecurso());
    if (url.pathname.startsWith("/.well-known/oauth-authorization-server") || url.pathname.startsWith("/.well-known/openid-configuration")) return responder(res, 200, OAUTH.metadadosDoServidor());
    if (url.pathname === "/register" && req.method === "POST") {
      const r = OAUTH.registrar(await corpoJson(req, 100_000));
      return r.erro ? responder(res, 400, { error: r.erro, error_description: r.descricao }) : responder(res, 201, r);
    }
    if (url.pathname === "/authorize" && req.method === "GET") {
      if (!DNOS) return responder(res, 500, { error: "server_error", error_description: "DNOS_URL não configurado no dn.estudio" });
      const r = OAUTH.autorizar(Object.fromEntries(url.searchParams));
      if (r.erro) return responder(res, 400, { error: "invalid_request", error_description: r.erro });
      res.writeHead(302, { location: r.redirecionar, "cache-control": "no-store" });
      return res.end();
    }
    if (url.pathname === "/token" && req.method === "POST") {
      const r = OAUTH.token(await corpoForm(req));
      return responder(res, r.status, r.corpo, { "cache-control": "no-store" });
    }

    if (url.pathname === "/mcp") {
      const auth = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      const chaveDoEstudio = auth.length === TOKEN.length && timingSafeEqual(Buffer.from(auth), Buffer.from(TOKEN));
      const quem = chaveDoEstudio ? null : OAUTH.validar(auth);
      if (!chaveDoEstudio && !quem) return responder(res, 401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: "faça login: conecte pelo endereço do dn.estudio e aprove no dn.os" } }, { "www-authenticate": OAUTH.cabecalho401 });
      if (req.method === "DELETE") return responder(res, 200, {});
      if (req.method !== "POST") return responder(res, 405, { jsonrpc: "2.0", id: null, error: { code: -32000, message: "use POST" } }, { allow: "POST, DELETE" });
      const corpo = await corpoJson(req);
      const lista = Array.isArray(corpo) ? corpo : [corpo];
      const respostas = (await Promise.all(lista.map((m) => mensagemMcp(m, quem)))).filter(Boolean);
      const sessao = req.headers["mcp-session-id"] || randomUUID();
      if (!respostas.length) { res.writeHead(202, { "mcp-session-id": sessao }); return res.end(); }
      return responder(res, 200, Array.isArray(corpo) ? respostas : respostas[0], { "mcp-session-id": sessao });
    }

    if (url.pathname === "/api" && req.method === "POST") {
      const auth = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      if (auth.length !== TOKEN.length || !timingSafeEqual(Buffer.from(auth), Buffer.from(TOKEN))) return responder(res, 401, { ok: false, erro: "token inválido" });
      const c = await corpoJson(req);
      const fazer = ACOES[c.acao];
      if (!fazer) return responder(res, 400, { ok: false, erro: `ação desconhecida: ${c.acao}. Use ${Object.keys(ACOES).join(", ")}` });
      const autor = String(c.autor || "cora").toLowerCase().slice(0, 40);
      return responder(res, 200, { ok: true, ...(await fazer(c, autor)) });
    }

    // /a/<assinatura>/<projeto>/<caminho...>
    const m = /^\/a\/([^/]+)\/([a-z0-9-]{3,64})\/(.+)$/.exec(url.pathname);
    if (m) {
      const [, ass, id, caminho] = m;
      const editar = req.method === "PUT";
      if (!conferirAssinatura(ass, id, editar)) return responder(res, 403, { ok: false, erro: "link vencido ou sem permissão" });
      // biblioteca de b-roll (24/10): arquivos com o link de leitura; envio pela tela com o de edição (?descricao=&etiquetas=…)
      if (id === ID_DO_BROLL) {
        const ler = `${PUBLICO}/a/${assinar(ID_DO_BROLL)}/${ID_DO_BROLL}`;
        if (caminho === "broll.json") {
          const q = Object.fromEntries(url.searchParams);
          return responder(res, 200, { ok: true, origens: ORIGENS_DO_BROLL, trechos: buscarBroll(q).map((x) => comLinks(x, ler)) }, { "cache-control": "no-store" });
        }
        if (caminho === "broll-editar" && req.method === "POST") {
          if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
          const c = await corpoJson(req, 20_000);
          if (c.apagar) return responder(res, 200, { ok: true, ...acaoBrollApagar({ broll: c.broll, pela_tela: true }) });
          return responder(res, 200, { ok: true, broll: comLinks(acaoBrollEditar(c).broll, ler) });
        }
        if (caminho.startsWith("broll/") && req.method === "GET") {
          const arquivo = caminho.slice(6);
          if (!/^br-[\w]+(-p)?\.(mp4|jpg)$/.test(arquivo) || !existsSync(join(PASTA_DO_BROLL, arquivo))) return responder(res, 404, { ok: false, erro: "arquivo não encontrado" });
          return servirArquivo(req, res, join(PASTA_DO_BROLL, arquivo));
        }
        if (caminho === "broll" && req.method === "POST") {
          if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
          const nome = String(url.searchParams.get("nome") || "video.mp4");
          const ext = (extname(nome).toLowerCase().match(/^\.(mp4|mov|m4v|webm)$/) || [])[0];
          if (!ext) return responder(res, 400, { ok: false, erro: "mande um vídeo (mp4, mov ou webm)" });
          mkdirSync(PASTA_DO_BROLL, { recursive: true });
          const tmp = join(PASTA_DO_BROLL, `.enviando-${String(url.searchParams.get("envio") || randomUUID()).replace(/[^\w-]/g, "").slice(0, 36)}${ext}`);
          const chegou = await receberArquivo(req, url, tmp, 2_000_000_000);
          if (!chegou.completo) return respostaDoPedaco(res, chegou);
          const q = (k) => url.searchParams.get(k) || "";
          try {
            const item = await guardarBroll(tmp, { de: Number(q("de")) || 0, ate: Number(q("ate")) || 0, descricao: q("descricao"), etiquetas: q("etiquetas"),
              origem: q("origem"), fonte: q("fonte"), licenca: q("licenca"), por: q("autor") });
            return responder(res, 200, { ok: true, broll: comLinks(item, `${PUBLICO}/a/${assinar(ID_DO_BROLL)}/${ID_DO_BROLL}`) });
          } catch (e) { rmSync(tmp, { force: true }); throw e; }
        }
        return responder(res, 404, { ok: false, erro: "não encontrado" });
      }
      if (caminho === "andamento.json") return responder(res, 200, { ok: true, ...andamentoDe(id) }, { "cache-control": "no-store" });
      if (caminho === "estado.json") {
        return responder(res, 200, { ok: true, saidas: Object.fromEntries(Object.entries(lerJson(join(pasta(id), "estado-saidas.json"), {}))
          .map(([k, v]) => [k, { ...v, url: `${base(id)}/${v.arquivo}`, ...(v.capa ? { capa_url: `${base(id)}/${v.capa}` } : {}) }])), fila: fila.length, ocupado });
      }
      // de que conversa o projeto veio: o primeiro cartão que aparecer num chat grava, os outros só leem
      // 24/11: o Parar da gaveta do chat (precisa do link de edição, como salvar o projeto)
      if (caminho === "parar" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req).catch(() => ({}));
        return responder(res, 200, { ok: true, ...pararTrabalhos(id, c?.quem) }, { "cache-control": "no-store" });
      }
      if (caminho === "origem" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const arq = join(pasta(id), "origem.json");
        if (!existsSync(join(pasta(id), "projeto.json"))) return responder(res, 404, { ok: false, erro: "projeto não encontrado" });
        if (!existsSync(arq)) {
          const c = await corpoJson(req);
          const chat = typeof c.chat === "string" && /^\/(chat|projetos)[\w\-/?=&%.]*$/.test(c.chat) ? c.chat.slice(0, 300) : null;
          const agente = typeof c.agente === "string" && /^[\w-]{1,40}$/.test(c.agente) ? c.agente : null;
          if (chat) writeFileSync(arq, JSON.stringify({ chat, agente, quando: new Date().toISOString() }));
        }
        return responder(res, 200, { ok: true, origem: lerJson(arq, null) });
      }
      // o editor envia uma imagem ou vídeo para os efeitos (POST /a/<assinatura e>/<projeto>/midia?nome=…, corpo = o arquivo)
      if (caminho === "midia" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        if (!existsSync(join(pasta(id), "projeto.json"))) return responder(res, 404, { ok: false, erro: "projeto não encontrado" });
        const nome = nomeLivre(id, url.searchParams.get("nome"));
        if (!/\.(jpe?g|png|webp|mp4|mov|m4v|webm|m4a|mp3|wav|ogg|aac)$/i.test(nome)) return responder(res, 400, { ok: false, erro: "mande imagem (jpg, png, webp), vídeo (mp4, mov) ou áudio (m4a, mp3, wav)" });
        const destino = join(pasta(id), "midias", nome);
        const chegou = await receberArquivo(req, url, destino);
        if (!chegou.completo) return respostaDoPedaco(res, chegou);
        // narração gravada no navegador (04/10): webm/ogg só de áudio vira m4a (AAC), que toca e decodifica em todo lugar (WebKit inclusive)
        let final = destino;
        if (/\.(webm|ogg)$/i.test(destino) && (await sondar(destino).catch(() => null))?.tipo === "audio") {
          const m4a = join(pasta(id), "midias", nomeLivre(id, basename(destino).replace(/\.(webm|ogg)$/i, ".m4a")));
          try { await rodar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", destino, "-vn", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", m4a], { tempoMax: 10 * 60_000 }); rmSync(destino, { force: true }); final = m4a; }
          catch { rmSync(m4a, { force: true }); }
        }
        const autor = String(url.searchParams.get("autor") || "editor").toLowerCase().slice(0, 40);
        try { return responder(res, 200, { ok: true, midia: await registrarMidia(id, final, final === destino ? url.searchParams.get("nome") : basename(final), autor), projeto: lerP(id) }); }
        catch (e) { rmSync(final, { force: true }); throw e; }
      }
      // biblioteca da marca (06/10): o editor manda o link assinado do item (bucket "marca" do dn.os); só aceita
      // link do próprio Supabase do dn.os. O mesmo item já no projeto é reaproveitado (origem marca:<id>).
      if (caminho === "midia-da-marca" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 20_000);
        const base = String(process.env.DNOS_SUPABASE_URL || "").replace(/\/$/, "");
        if (!base || typeof c.url !== "string" || !c.url.startsWith(`${base}/storage/v1/object/sign/marca/`)) return responder(res, 400, { ok: false, erro: "link da biblioteca da marca inválido" });
        const item = String(c.item || "").replace(/[^\w-]/g, "").slice(0, 60);
        const p0 = lerP(id), marca = `marca:${item}`;
        const ja = item && p0.midias.find((m) => m.origem === marca);
        if (ja) return responder(res, 200, { ok: true, midia: { id: ja.id, arquivo: ja.arquivo, tipo: ja.tipo }, projeto: p0 });
        const ext = (extname(String(c.caminho || "").split("?")[0]) || ".png").toLowerCase();
        if (!/^\.(jpe?g|png|webp|mp4|mov|m4v|webm)$/.test(ext)) return responder(res, 400, { ok: false, erro: "a biblioteca só entra com imagem (jpg, png, webp) ou vídeo (mp4, mov)" });
        const titulo = String(c.titulo || "marca").slice(0, 60);
        const destino = join(pasta(id), "midias", nomeLivre(id, `${titulo}${ext}`));
        const r = await fetch(c.url, { signal: AbortSignal.timeout(10 * 60_000) });
        if (!r.ok || !r.body) return responder(res, 502, { ok: false, erro: `não consegui baixar da biblioteca (${r.status})` });
        await pipeline(Readable.fromWeb(r.body), createWriteStream(destino));
        const autor = String(c.autor || "editor").toLowerCase().slice(0, 40);
        try { return responder(res, 200, { ok: true, midia: await registrarMidia(id, destino, titulo, autor, item ? marca : undefined), projeto: lerP(id) }); }
        catch (e) { rmSync(destino, { force: true }); throw e; }
      }
      // diagnóstico da prévia (03/10): o editor manda o registro da reprodução ao parar; guarda os 15 últimos
      if (caminho === "diagnostico" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 600_000);
        const dir = join(pasta(id), "diagnosticos");
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`), JSON.stringify(c));
        for (const velho of readdirSync(dir).sort().slice(0, -15)) rmSync(join(dir, velho), { force: true });
        return responder(res, 200, { ok: true });
      }
      // ---------- projeto novo pela tela (03/10): criar (link "novo"), enviar arquivos, iniciar a análise
      if (id === "novo" && caminho === "criar" && req.method === "POST") {
        if (!conferirAssinatura(ass, "novo", true)) return responder(res, 403, { ok: false, erro: "link de criação vencido: atualize a lista" });
        const c = await corpoJson(req, 20_000);
        const nome = String(c.nome || "Vídeo").trim().slice(0, 80) || "Vídeo";
        const novoId = idDoNome(nome);
        mkdirSync(join(pasta(novoId), "midias"), { recursive: true }); mkdirSync(join(pasta(novoId), "saidas"), { recursive: true });
        // do chat (04/10): auto = a análise começa sozinha quando o último pedaço chegar; termos para a transcrição
        const auto = c.auto === true, termos = typeof c.termos === "string" ? c.termos.slice(0, 600) : undefined;
        writeFileSync(join(pasta(novoId), "pedido.json"), JSON.stringify({ nome, origem: auto ? "chat" : "estudio", autor: String(c.autor || "").slice(0, 40), rascunho: true, ...(auto ? { auto: true } : {}), ...(termos ? { termos } : {}) }));
        const conversa = c.origem && typeof c.origem.chat === "string" && /^\/(chat|projetos)[\w\-/?=&%.]*$/.test(c.origem.chat) ? c.origem : null;
        if (conversa) writeFileSync(join(pasta(novoId), "origem.json"), JSON.stringify({ chat: conversa.chat.slice(0, 300), agente: typeof conversa.agente === "string" && /^[\w-]{1,40}$/.test(conversa.agente) ? conversa.agente : null, quando: new Date().toISOString() }));
        return responder(res, 200, { ok: true, projeto: novoId, base: base(novoId, "e") });
      }
      if (caminho === "upload" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const ped = lerJson(join(pasta(id), "pedido.json"), null);
        if (!ped?.rascunho) return responder(res, 409, { ok: false, erro: "este projeto já começou; para mais mídias use o + em Mídia no editor" });
        // #2801: `n` é o lugar do arquivo no pedido. Resposta perdida no último pedaço fazia o reenvio cair num nome novo
        // ("a-1.mp4"): subia tudo outra vez e o vídeo entrava duas vezes na montagem
        const n = url.searchParams.get("n"), arqEnvios = join(pasta(id), "envios.json"), envios = lerJson(arqEnvios, {});
        const total = Number(url.searchParams.get("total") ?? req.headers["content-length"]) || 0;
        const ja = n !== null && envios[n]?.total === total && envios[n]?.pedido === url.searchParams.get("nome") ? envios[n].nome : null;
        if (ja && existsSync(join(pasta(id), "midias", ja))) { req.resume(); return responder(res, 200, { ok: true, arquivo: ja }); }
        const nome = ja ?? nomeLivre(id, url.searchParams.get("nome"));
        if (!EXT_DE_MIDIA.test(nome)) return responder(res, 400, { ok: false, erro: "mande vídeo (mp4, mov…), imagem ou áudio" });
        const destino = join(pasta(id), "midias", nome);
        if (n !== null && !ja) writeFileSync(arqEnvios, JSON.stringify({ ...envios, [n]: { pedido: url.searchParams.get("nome"), total, nome } }));
        if (url.searchParams.get("offset") === "0") writeFileSync(join(pasta(id), "envio.json"), JSON.stringify({ arquivo: nome, total: Number(url.searchParams.get("total")) || 0, inicio: Date.now() }));
        const chegou = await receberArquivo(req, url, destino);
        if (!chegou.completo) return respostaDoPedaco(res, chegou);
        if (ped.auto) {
          // vídeo enviado pelo chat: a pessoa já está conversando com o agente; a análise começa aqui, sem esperar a tela
          const locais = readdirSync(join(pasta(id), "midias")).filter((f) => !f.startsWith(".") && !f.endsWith(".parcial")).map((f) => ({ caminho: join(pasta(id), "midias", f), nome: f }));
          try { const r = await acaoNovo({ id, nome: ped.nome, midias: locais, termos: ped.termos, montar_tudo: true, autor: ped.autor }); return responder(res, 200, { ok: true, arquivo: nome, analise: r.trabalho ?? null }); }
          catch (e) { return responder(res, 200, { ok: true, arquivo: nome, erro_da_analise: String(e?.message ?? e).slice(0, 300) }); }
        }
        return responder(res, 200, { ok: true, arquivo: nome });
      }
      if (caminho === "iniciar" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const ped = lerJson(join(pasta(id), "pedido.json"), null);
        if (!ped?.rascunho) return responder(res, 409, { ok: false, erro: "este projeto já começou" });
        const c = await corpoJson(req, 50_000);
        const locais = readdirSync(join(pasta(id), "midias")).filter((f) => !f.startsWith(".") && !f.endsWith(".parcial")).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }))
          .map((f) => ({ caminho: join(pasta(id), "midias", f), nome: f }));
        const links = (Array.isArray(c.links) ? c.links : []).map((u) => String(u).trim()).filter((u) => /^https?:\/\//.test(u)).slice(0, 50).map((u) => ({ url: u }));
        if (!locais.length && !links.length) return responder(res, 400, { ok: false, erro: "envie pelo menos um vídeo ou cole um link" });
        const r = await acaoNovo({ id, nome: ped.nome, midias: [...locais, ...links], termos: c.termos, montar_tudo: true, autor: ped.autor });
        return responder(res, 200, { ok: true, ...r });
      }
      // avisos da última análise (vídeo sem som, que não baixou…): o editor mostra ao abrir
      if (caminho === "avisos.json") {
        const dir = pasta(id);
        const t = existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith("trabalho-")).map((f) => lerJson(join(dir, f), null))
          .filter((x) => x?.tipo === "analise" && x.estado === "pronto").sort((a, b) => (b.fim ?? 0) - (a.fim ?? 0))[0] : null;
        return responder(res, 200, { ok: true, avisos: t?.avisos ?? [] });
      }
      // presets dn.ia: lista com qualquer link do projeto; criar e tirar com o de edição
      if (caminho === "presets.json") return responder(res, 200, { ok: true, presets: lerPresets() });
      if (caminho === "presets" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 50_000);
        if (c.remover) { gravarPresets(lerPresets().filter((x) => x.id !== c.remover)); return responder(res, 200, { ok: true }); }
        return responder(res, 200, { ok: true, preset: novoPreset(c, c.autor) });
      }
      // modelos de motion salvos (12/10): lista com qualquer link do projeto; salvar e tirar com o de edição
      if (caminho === "modelos-motion.json") return responder(res, 200, { ok: true, modelos: lerModelos() }, { "cache-control": "no-store" });
      if (caminho === "modelos-motion" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 400_000);
        if (c.remover) { gravarModelos(lerModelos().filter((x) => x.id !== c.remover)); return responder(res, 200, { ok: true }); }
        return responder(res, 200, { ok: true, modelo: novoModeloMotion(c, c.autor) });
      }
      // biblioteca de música: lista e arquivos com qualquer link do projeto; enviar e usar com o de edição
      if (caminho === "biblioteca.json") {
        return responder(res, 200, { ok: true, humores: HUMORES, musicas: lerBiblioteca().map((m) => ({ ...m, url: `${base(id)}/biblioteca/${m.arquivo}` })) });
      }
      if (caminho.startsWith("biblioteca/") && req.method === "GET") {
        const arquivo = caminho.slice(11);
        if (!/^mu-[\w]+\.[a-z0-9]{2,4}$/.test(arquivo) || !existsSync(join(PASTA_DA_BIBLIOTECA, arquivo))) return responder(res, 404, { ok: false, erro: "arquivo não encontrado" });
        return servirArquivo(req, res, join(PASTA_DA_BIBLIOTECA, arquivo));
      }
      if (caminho === "biblioteca" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const nome = String(url.searchParams.get("nome") || "musica.mp3");
        const ext = (extname(nome).toLowerCase().match(/^\.(mp3|wav|m4a|aac|ogg|flac)$/) || [])[0];
        if (!ext) return responder(res, 400, { ok: false, erro: "mande um áudio (mp3, wav, m4a, aac, ogg ou flac)" });
        mkdirSync(PASTA_DA_BIBLIOTECA, { recursive: true });
        const tmp = join(PASTA_DA_BIBLIOTECA, `.enviando-${randomUUID().slice(0, 6)}${ext}`);
        let tam = 0;
        req.on("data", (p) => { tam += p.length; if (tam > 200_000_000) req.destroy(Error("áudio grande demais (até 200 MB)")); });
        try { await pipeline(req, createWriteStream(tmp)); } catch (e) { rmSync(tmp, { force: true }); throw e; }
        try {
          const item = await guardarNaBiblioteca(tmp, { nome, artista: url.searchParams.get("artista"), humor: url.searchParams.get("humor"),
            licenca: url.searchParams.get("licenca"), por: url.searchParams.get("autor") });
          return responder(res, 200, { ok: true, musica: { ...item, url: `${base(id)}/biblioteca/${item.arquivo}` } });
        } catch (e) { rmSync(tmp, { force: true }); throw e; }
      }
      // efeitos sonoros (06/10): ouvir, pôr um na agulha, pôr/tirar os automáticos
      if (caminho.startsWith("efeito-sonoro/")) {
        const sid = caminho.slice(14).replace(/\.m4a$/, "");
        if (!SONS_DE_EFEITO[sid]) return responder(res, 404, { ok: false, erro: "efeito sonoro não existe" });
        return servirArquivo(req, res, await arquivoDoSom(sid));
      }
      if ((caminho === "som" || caminho === "sons-automaticos") && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 10_000);
        const autor = String(c.autor || "editor").toLowerCase().slice(0, 40);
        const r = caminho === "som" ? await acaoSom({ ...c, projeto: id }, autor)
          : c.tirar ? acaoTirarSonsAutomaticos({ projeto: id }, autor) : await acaoSonsAutomaticos({ projeto: id }, autor);
        return responder(res, 200, { ok: true, feito: r.feito, aviso: r.aviso, projeto: lerP(id) });
      }
      if (caminho === "estilo-de-edicao" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 10_000);
        const autor = String(c.autor || "editor").toLowerCase().slice(0, 40);
        const r = await acaoEstiloDeEdicao({ projeto: id, estilo: c.estilo }, autor);
        return responder(res, 200, { ok: true, feito: r.feito, aviso: r.aviso, projeto: lerP(id) });
      }
      // b-roll no editor (24/10): a lista da biblioteca com o link do projeto, e usar = ligar no projeto e pôr como tela
      // de apoio na agulha (o editor manda o tempo), num pedido só
      if (caminho === "broll.json") {
        const q = Object.fromEntries(url.searchParams);
        return responder(res, 200, { ok: true, trechos: buscarBroll(q).map((x) => comLinks(x, `${PUBLICO}/a/${assinar(ID_DO_BROLL)}/${ID_DO_BROLL}`)) }, { "cache-control": "no-store" });
      }
      if (caminho === "broll/usar" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 10_000);
        const autor = String(c.autor || "editor").toLowerCase().slice(0, 40);
        const r = await acaoBrollUsar({ projeto: id, broll: String(c.broll || "") }, autor);
        const tempo = Number(c.tempo);
        if (Number.isFinite(tempo)) {
          const p = lerP(id), lt = linhaDoTempo(p), m = p.midias.find((x) => x.id === r.midia);
          const t = Math.max(0, Math.min(lt.duracao - 0.5, tempo));
          const pd = lt.pedacos.find((x) => t >= x.inicio && t < x.fim) ?? lt.pedacos[0];
          if (pd && m) {
            const [feito] = aplicarVarias(p, [{ tipo: "por_apoio", ancora: pd.id, deslocamento: t - pd.inicio, midia: m.id, de: 0, ate: Math.min(3, m.duracao || 3), motivo: "b-roll da biblioteca" }], autor);
            gravarP(feito.projeto);
            return responder(res, 200, { ok: true, midia: r.midia, apoio: feito.criado ?? null, projeto: feito.projeto });
          }
        }
        return responder(res, 200, { ok: true, midia: r.midia, projeto: lerP(id) });
      }
      if (caminho === "biblioteca/usar" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 10_000);
        const autor = String(c.autor || "editor").toLowerCase().slice(0, 40);
        // já põe como trilha do vídeo (mantém volume, início e "abaixa sob a voz" de uma trilha que já existia)
        const atual = lerP(id).conteudo.musica;
        await acaoUsarMusica({ projeto: id, musica: String(c.musica || ""), volume: atual?.volume ?? 0.25, de: 0, abaixa_na_voz: atual && !atual.abaixa_na_voz ? "nao" : "sim" }, autor);
        return responder(res, 200, { ok: true, projeto: lerP(id) });
      }
      if (caminho === "biblioteca/editar" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 10_000);
        const lista = lerBiblioteca(), i = lista.findIndex((m) => m.id === c.musica);
        if (i < 0) return responder(res, 404, { ok: false, erro: "música não encontrada" });
        if (c.remover === true) { rmSync(join(PASTA_DA_BIBLIOTECA, lista[i].arquivo), { force: true }); lista.splice(i, 1); }
        else {
          if (typeof c.nome === "string" && c.nome.trim()) lista[i].nome = c.nome.trim().slice(0, 80);
          if (typeof c.artista === "string") lista[i].artista = c.artista.trim().slice(0, 80);
          if (c.humor !== undefined) lista[i].humor = humoresValidos(Array.isArray(c.humor) ? c.humor.join(",") : c.humor);
          if (typeof c.licenca === "string") lista[i].licenca = c.licenca.trim().slice(0, 120);
        }
        gravarBiblioteca(lista);
        return responder(res, 200, { ok: true });
      }
      // o editor pede render pelo link de edição (POST /a/<assinatura e>/<projeto>/gerar)
      if (caminho === "gerar" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req);
        return responder(res, 200, { ok: true, ...acaoGerar({ projeto: id, modo: c.modo, de: c.de, ate: c.ate, qualidade: c.qualidade === "leve" ? "leve" : undefined, da_tela: true }) });
      }
      if (caminho === "projeto.json" && editar) {
        const c = await corpoJson(req);
        const atual = lerP(id);
        if (Number(c.base_passos) !== atual.historico.length) {
          return responder(res, 409, { ok: false, erro: "o projeto mudou enquanto você editava (outra pessoa ou a Cora)", projeto: atual });
        }
        const novo = lerProjeto(c.projeto);
        if (novo.id !== id) return responder(res, 400, { ok: false, erro: "id do projeto não confere" });
        // a etapa é do serviço (montar/propor/gerar): o editor aberto há tempo não a volta para trás
        // 03/12: o modo copiar estilo também é do serviço (marca, ficha, quadros, aprovação): o editor não o apaga nem volta
        // 06/12 (auditoria): o briefing inteiro é do serviço (o editor não tem onde mexer nele). Antes só o copiar_estilo
        // era preservado, e salvar no editor apagava o roteiro visual que a etapa 2 grava sem criar passo.
        const comServico = { ...novo, ...(atual.etapa ? { etapa: atual.etapa } : {}), briefing: atual.briefing ?? {} };
        gravarP(comServico);
        return responder(res, 200, { ok: true, passos: novo.historico.length });
      }
      // tirar o fundo: estado de cada vídeo, pedir (link de edição) e a cópia leve com o molde para a prévia
      if (caminho === "recortes.json") return responder(res, 200, { ok: true, recortes: estadoDosRecortes(id) }, { "cache-control": "no-store" });
      if (caminho === "recorte" && req.method === "POST") {
        if (!conferirAssinatura(ass, id, true)) return responder(res, 403, { ok: false, erro: "link sem permissão de edição" });
        const c = await corpoJson(req, 10_000);
        return responder(res, 200, { ok: true, ...(await acaoTirarFundo({ projeto: id, midia: c.midia })) });
      }
      if (caminho.startsWith("proxy-recorte/")) {
        const arquivo = caminho.slice(14);
        if (!arquivo || arquivo.includes("/") || arquivo.includes("..") || !existsSync(proxyRecorteDe(id, arquivo))) return responder(res, 404, { ok: false, erro: "fundo ainda não foi tirado" });
        return servirArquivo(req, res, proxyRecorteDe(id, arquivo));
      }
      // tira de quadros da faixa Vídeo: quadros/<arquivo> (info) e quadros/<arquivo>.jpg (imagem)
      if (caminho.startsWith("quadros/")) {
        const resto = caminho.slice(8), ehImagem = resto.endsWith(".jpg") && !existsSync(join(pasta(id), "midias", resto));
        const arquivo = ehImagem ? resto.slice(0, -4) : resto;
        if (!arquivo || arquivo.includes("/") || arquivo.includes("..") || !existsSync(join(pasta(id), "midias", arquivo))) return responder(res, 404, { ok: false, erro: "arquivo não encontrado" });
        const k = `${id}/${arquivo}`;
        if (!tirasPedidas.has(k)) tirasPedidas.set(k, fazerTira(id, arquivo).finally(() => setTimeout(() => tirasPedidas.delete(k), 1000)));
        try {
          const info = await tirasPedidas.get(k);
          if (ehImagem) return servirArquivo(req, res, tiraDe(id, arquivo));
          return responder(res, 200, { ok: true, ...info });
        } catch (e) { return responder(res, 500, { ok: false, erro: String(e.message ?? e).slice(0, 300) }); }
      }
      // voz limpa (09/10): com "Tirar ruído" ligado, a prévia do editor toca a mesma voz que o render usa. Se ainda
      // não cobre o corte, pede a limpeza do que falta e manda para a cópia leve (som original); o editor pega a limpa ao abrir de novo
      if (caminho.startsWith("limpa/")) {
        const arquivo = caminho.slice(6);
        if (!arquivo || arquivo.includes("/") || arquivo.includes("..")) return responder(res, 404, { ok: false, erro: "arquivo não encontrado" });
        // &vel=1.10: fala acelerada (0,5 a 2×)
        const vel = Math.round(Math.min(2, Math.max(0.5, Number(url.searchParams.get("vel")) || 1)) * 100) / 100;
        if (limpaCobre(id, arquivo)) {
          // ?vc=1&nv=1: a voz já tratada como no vídeo final (a prévia toca sem filtro do navegador)
          if (!url.searchParams.has("vc")) return servirArquivo(req, res, limpaDe(id, arquivo));
          const vc = url.searchParams.get("vc") === "1", nv = url.searchParams.get("nv") === "1";
          try { const voz = await vozTratada(id, arquivo, vc, nv, vel); prepararVelocidades(id, arquivo, vc, nv); return servirArquivo(req, res, voz); }
          catch (e) { return responder(res, 500, { ok: false, erro: String(e.message ?? e).slice(0, 300) }); }
        }
        if (!existsSync(join(pasta(id), "midias", arquivo))) return responder(res, 404, { ok: false, erro: "arquivo não encontrado" });
        pedirLimpeza(id, arquivo);
        // acelerada: o som original no tempo normal não serve (sairia fora do tempo); o editor espera e pergunta de novo
        if (vel !== 1) return responder(res, 503, { ok: false, erro: "limpando a voz" }, { "cache-control": "no-store" });
        res.writeHead(302, { location: `/a/${ass}/${id}/proxy/${encodeURIComponent(arquivo)}`, "access-control-allow-origin": "*", "cache-control": "no-store" });
        return res.end();
      }
      // cópia leve: se ainda não existe, entrega o original e pede a cópia (o editor troca sozinho na próxima vez)
      if (caminho.startsWith("proxy/")) {
        const arquivo = caminho.slice(6);
        if (!arquivo || arquivo.includes("/") || arquivo.includes("..")) return responder(res, 404, { ok: false, erro: "arquivo não encontrado" });
        if (existsSync(proxyDe(id, arquivo))) return servirArquivo(req, res, proxyDe(id, arquivo));
        const original = join(pasta(id), "midias", arquivo);
        if (!existsSync(original)) return responder(res, 404, { ok: false, erro: "arquivo não encontrado" });
        if (/^video\//.test(tipoPeloConteudo(original))) pedirProxy(id, arquivo);
        // enquanto a cópia não existe, manda para o original em OUTRO endereço: o mesmo endereço trocar de
        // arquivo no meio da reprodução quebrava o player (o navegador pedia pedaços do arquivo antigo)
        res.writeHead(302, { location: `/a/${ass}/${id}/midias/${encodeURIComponent(arquivo)}`, "access-control-allow-origin": "*", "cache-control": "no-store" });
        return res.end();
      }
      const arq = resolve(pasta(id), caminho.replace(/^midias\//, "midias/"));
      if (!arq.startsWith(resolve(pasta(id)) + sep) || !existsSync(arq) || caminho.includes("..")) return responder(res, 404, { ok: false, erro: "arquivo não encontrado" });
      if (caminho.startsWith("analise") || caminho.startsWith("pedido") || caminho.startsWith("trabalho-") || caminho === "origem.json") return responder(res, 404, { ok: false, erro: "arquivo não encontrado" });
      return servirArquivo(req, res, arq);
    }
    responder(res, 404, { ok: false, erro: "não encontrado" });
  } catch (e) {
    // resposta já começou: não dá para mandar o erro, só fechar (escrever de novo derrubava o processo)
    if (res.headersSent) { console.error("erro depois de responder:", e?.message ?? e); res.destroy(); return; }
    responder(res, e?.status ?? 500, { ok: false, erro: String(e?.message ?? e).slice(0, 800) });
  }
}).listen(PORTA, "127.0.0.1", () => { console.log(`estúdio ouvindo em ${PORTA} · dados em ${DADOS}`); retomarAnalisesInterrompidas(); void entregarAvisos(); });

