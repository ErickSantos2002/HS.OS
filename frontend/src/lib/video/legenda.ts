/* Desenho da legenda (02/10). O MESMO código desenha a legenda na prévia do
   editor e nas camadas que o motor grava quadro a quadro num navegador
   invisível — por isso o que se vê no editor é o que sai no vídeo.

   Regra: nada de animação CSS nem relógio próprio. Tudo é função do tempo t
   (desenhar(t)), para o motor conseguir gravar quadro a quadro e o editor
   conseguir pular para qualquer instante. Só DOM, sem React. */
import type { PalavraNoTempo } from "./linha-do-tempo";
import type { Fonte, PresetDeLegenda } from "./presets";
import { centroForaDoRosto, type Caixa } from "./rosto";

/** rosto (15/10, rosto.ts → comRostos): onde está o rosto enquanto o bloco está na tela, no quadro final */
export interface BlocoDeLegenda { inicio: number; fim: number; palavras: PalavraNoTempo[]; rosto?: Caixa; pessoa?: string }

/** Cores de quem fala (17/10): a 1ª pessoa fica com a cor do estilo; as outras, nesta ordem. */
export const CORES_DE_QUEM_FALA = ["#FFD43B", "#7DD3FC", "#86EFAC", "#F9A8D4", "#FDBA74"];
/** A cor de cada pessoa, pela ordem em que aparece falando. */
export function coresDasPessoas(blocos: BlocoDeLegenda[], corDoEstilo: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const b of blocos) if (b.pessoa && !m.has(b.pessoa)) m.set(b.pessoa, m.size === 0 ? corDoEstilo : CORES_DE_QUEM_FALA[(m.size - 1) % CORES_DE_QUEM_FALA.length]);
  return m;
}

const PAUSA_QUE_QUEBRA = 0.7;   // silêncio maior que isso começa bloco novo
const SOBRA_NO_FIM = 0.4;       // quanto o último bloco antes de uma pausa fica na tela

/** Agrupa as palavras em blocos: no máximo N palavras, quebra em pontuação, em pausa e em troca de cena. */
/** A palavra que guarda o lugar do bloco (11/10): a que já tem um, senão a primeira. */
export const palavraDoLugar = (b: BlocoDeLegenda) => b.palavras.find((w) => w.pos) ?? b.palavras[0];

/** Blocos arrastados juntos na prévia: cada um anda o mesmo tanto a partir do lugar dele (o próprio ou o da legenda toda). */
export function blocosMovidos(blocos: BlocoDeLegenda[], geral: { x: number; y: number }, dx: number, dy: number) {
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return blocos.map((b) => {
    const w = palavraDoLugar(b), base = w.pos ?? geral;
    return { midia: w.midia, de: w.de_midia, x: r3(Math.max(0.1, Math.min(0.9, base.x + dx))), y: r3(Math.max(0.08, Math.min(0.92, base.y + dy))) };
  });
}

/* Duas linhas no máximo (14/11, pedido do Rodrigo: "iria demorar / provavelmente / algumas" saiu em três linhas no
   vídeo do Milo). A conta de palavras por bloco não sabe o tamanho das palavras: palavra comprida estoura a largura.
   Aqui se estima a largura de cada palavra (largura média da letra de cada família, em tamanhos de fonte) e se
   simula a quebra; o bloco fecha antes da palavra que abriria a 3ª linha. É estimativa: o que escapar aparece na
   conferência, que mede o texto de verdade no render (texto-na-tela.ts). Legenda em camadas, em duas linhas próprias
   ou de uma palavra por vez monta as linhas à mão e fica de fora. */
// [minúsculas, maiúsculas], medidas no Chromium com texto em português (14/11) e 4% de folga
const LARGURA_DA_LETRA: Record<string, [number, number]> = {
  "Sora": [0.63, 0.75], "Plus Jakarta Sans": [0.61, 0.715], "Montserrat": [0.665, 0.77], "Poppins": [0.655, 0.705], "Nunito": [0.585, 0.725],
  "Archivo Black": [0.665, 0.785], "Anton": [0.49, 0.49], "Bebas Neue": [0.40, 0.40], "Space Mono": [0.62, 0.62], "Press Start 2P": [1, 1],
  "Playfair Display": [0.545, 0.665], "DM Serif Display": [0.54, 0.625], "Instrument Serif": [0.48, 0.69], "Caveat Brush": [0.415, 0.49],
};
type PalavraParaMedir = Pick<PalavraNoTempo, "texto" | "destaque" | "papel">;
/** Largura estimada de uma palavra da legenda, em px de um quadro de 1080 (com a margem dela). */
export function larguraDaPalavra(w: PalavraParaMedir, preset: PresetDeLegenda): number {
  const d = preset.destaque;
  const fonte = w.destaque && d.tipo === "italico" && preset.fonte_destaque ? preset.fonte_destaque : preset.fonte;
  const letra = (LARGURA_DA_LETRA[fonte.familia] ?? [0.63, 0.75])[preset.maiusculas ? 1 : 0] + (preset.espacamento ?? 0);
  const escala = w.papel === "numero" || w.papel === "cta" ? Math.max(d.tipo === "escala" ? d.escala ?? 1.15 : 1, w.papel === "numero" ? 1.25 : 1.12)
    : w.destaque && d.tipo === "escala" && w.papel !== "nome" ? d.escala ?? 1.15 : 1;
  const margem = preset.fundo?.modo === "palavra" ? 0.56 : 0.26;
  return ([...w.texto].length * letra * escala + margem) * preset.tamanho;
}
/** Em quantas linhas o bloco deve sair (estimativa), quebrando palavra por palavra na largura do preset. */
export function linhasEstimadas(palavras: PalavraParaMedir[], preset: PresetDeLegenda): number {
  let linhas = 1, x = 0;
  for (const w of palavras) {
    const l = larguraDaPalavra(w, preset);
    if (x > 0 && x + l > preset.largura) { linhas++; x = 0; }
    x += l;
  }
  return linhas;
}
/** A legenda deixa o navegador quebrar as linhas (e por isso vale o limite de duas e a conferência das linhas). Fica de
    fora a que monta as linhas à mão (em camadas, duas linhas próprias, uma palavra por vez) e a de caixa por bloco
    (Digitação, Blocos de cor): ali a caixa é estreita de propósito e três linhas é o desenho. */
export const legendaContaLinhas = (preset: PresetDeLegenda) => !preset.camadas && !preset.duas_linhas && preset.entrada !== "unica" && preset.fundo?.modo !== "bloco";

/** `porBloco`: o número de palavras por bloco ou o preset da legenda inteiro — com o preset, o bloco também fecha antes
    de passar de duas linhas (a prévia, o motor e o serviço passam o preset; os três montam os mesmos blocos). */
export function montarBlocos(legenda: PalavraNoTempo[], porBlocoOuPreset: number | PresetDeLegenda, cenaDoPedaco: (pedaco: string) => string = (x) => x): BlocoDeLegenda[] {
  const preset = typeof porBlocoOuPreset === "number" ? null : porBlocoOuPreset;
  const porBloco = preset ? preset.palavras_por_bloco : (porBlocoOuPreset as number);
  const medir = preset && legendaContaLinhas(preset) ? preset : null;
  const blocos: BlocoDeLegenda[] = [];
  let atual: PalavraNoTempo[] = [];
  const fechar = () => { if (atual.length) blocos.push({ inicio: atual[0].inicio, fim: 0, palavras: atual, ...(atual[0].pessoa ? { pessoa: atual[0].pessoa } : {}) }); atual = []; };
  legenda.forEach((w, i) => {
    const anterior = legenda[i - 1];
    // troca de quem fala (17/10) também quebra: uma frase nunca mistura duas pessoas
    if (anterior && (w.inicio - anterior.fim > PAUSA_QUE_QUEBRA || cenaDoPedaco(w.pedaco) !== cenaDoPedaco(anterior.pedaco) || (w.pessoa ?? "") !== (anterior.pessoa ?? ""))) fechar();
    // esta palavra abriria a 3ª linha: o bloco fecha antes dela (com uma palavra só não há o que fechar)
    if (medir && atual.length >= 2 && linhasEstimadas([...atual, w], medir) > 2) fechar();
    atual.push(w);
    if (atual.length >= porBloco || /[.,?!;:]$/.test(w.texto)) fechar();
  });
  fechar();
  blocos.forEach((b, i) => {
    const ultimo = b.palavras[b.palavras.length - 1].fim;
    const proximo = blocos[i + 1]?.inicio;
    b.fim = proximo !== undefined && proximo - ultimo <= PAUSA_QUE_QUEBRA ? proximo : ultimo + SOBRA_NO_FIM;
    if (proximo !== undefined) b.fim = Math.min(b.fim, proximo);
  });
  // tempo escolhido à mão (05/10): o bloco arrastado entra mais cedo/tarde (desloc) e fica mais tempo (estica);
  // as palavras andam junto (o karaokê acompanha). Vale o ajuste da primeira palavra do bloco que tiver um.
  const ajustados = new Set<BlocoDeLegenda>();
  for (const b of blocos) {
    const w = b.palavras.find((x) => x.desloc || x.estica);
    if (!w) continue;
    const d = w.desloc ?? 0, e = w.estica ?? 0;
    b.inicio = Math.max(0, b.inicio + d);
    b.fim = Math.max(b.inicio + 0.2, b.fim + d + e);
    if (d) b.palavras = b.palavras.map((x) => ({ ...x, inicio: Math.max(0, x.inicio + d), fim: Math.max(0, x.fim + d) }));
    ajustados.add(b);
  }
  // o que foi movido para mais cedo entra na hora: o bloco de antes cede o lugar (o esticado continua ganhando do seguinte)
  if (ajustados.size) {
    blocos.sort((a, b) => a.inicio - b.inicio);
    blocos.forEach((b, i) => { const n = blocos[i + 1]; if (n && n.inicio < b.fim && ajustados.has(n) && !ajustados.has(b)) b.fim = Math.max(b.inicio + 0.1, n.inicio); });
  }
  return blocos;
}

const suave = (x: number) => { const v = Math.max(0, Math.min(1, x)); return 1 - (1 - v) ** 3; };
// salto com mola (pop): passa um pouco do tamanho e volta
const mola = (x: number) => { const p = Math.max(0, Math.min(1, x)); return p === 0 ? 0 : p === 1 ? 1 : 2 ** (-9 * p) * Math.sin((p * 10 - 0.75) * (2 * Math.PI) / 3) + 1; };

function css(f: Fonte) { return `font-family:"${f.familia}",system-ui,sans-serif,"Noto Color Emoji","Apple Color Emoji";font-weight:${f.peso};font-style:${f.italico ? "italic" : "normal"}`; }

/** Todas as fontes que a legenda usa (16/10: título fixo e a linha em itálico têm a delas). */
export function fontesDaLegenda(preset: PresetDeLegenda): Fonte[] {
  return [preset.fonte, preset.fonte_destaque, preset.titulo_fixo?.fonte, preset.duas_linhas?.fonte].filter((f): f is Fonte => !!f);
}

/** @font-face para o motor (arquivos locais). O editor usa o Google Fonts. */
export function fontesLocais(preset: PresetDeLegenda, pasta: string): string {
  return fontesDaLegenda(preset).map((f) =>
    `@font-face{font-family:"${f.familia}";font-weight:${f.variavel ? "100 900" : f.peso};font-style:${f.italico ? "italic" : "normal"};src:url("${pasta.replace(/\/$/, "")}/${f.arquivo}")}`,
  ).join("\n");
}

export interface CamadaDeLegenda {
  /** Desenha o instante t. Devolve uma assinatura do que está na tela: quadros com a mesma assinatura são iguais. */
  desenhar(t: number): string;
  blocos: BlocoDeLegenda[];
}

type Span = { el: HTMLSpanElement; texto: string; barra?: HTMLSpanElement; emoji?: HTMLSpanElement; w: PalavraNoTempo; fimDoDestaque: boolean;
  /** entrada própria (16/10, grossa e itálico: a linha de baixo é digitada) */ entrada?: PresetDeLegenda["entrada"]; toma?: boolean };

/** A primeira frase falada (título fixo sem texto): até o primeiro ponto, no máximo 8 palavras, sem a pontuação do fim. */
export function primeiraFrase(blocos: BlocoDeLegenda[]): string {
  const out: string[] = [];
  for (const b of blocos) for (const w of b.palavras) {
    if (out.length >= 8) break;
    out.push(w.texto);
    if (/[.?!]$/.test(w.texto)) return out.join(" ").replace(/[.,;:!?]+$/, "");
  }
  // cortada no limite: não termina em palavra de ligação ("…sua venda no" → "…sua venda")
  while (out.length > 3 && LIGACAO.has(out[out.length - 1].toLowerCase().replace(/[.,;:!?]+$/, ""))) out.pop();
  return out.join(" ").replace(/[.,;:!?]+$/, "");
}
const LIGACAO = new Set(["a", "o", "as", "os", "ao", "aos", "à", "às", "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas", "para", "pra", "com", "por", "um", "uma", "que", "se", "mas", "sua", "seu", "meu", "minha"]);

/**
 * Cria a camada dentro de `raiz` (um elemento do tamanho do quadro de saída).
 * `escala` = largura do quadro / 1080 (os tamanhos do preset são para 1080).
 */
/** Área segura do Reels em 1080×1920 (15/10): nada acima de 220 px nem abaixo de 1470 px — a interface do
    Instagram cobre o resto. Frações da altura. */
export const AREA_SEGURA = { topo: 220 / 1920, baixo: 1470 / 1920 } as const;

export function criarCamadaDeLegenda(raiz: HTMLElement, blocos: BlocoDeLegenda[], preset: PresetDeLegenda, escala = 1): CamadaDeLegenda {
  const doc = raiz.ownerDocument;
  const px = (v: number) => `${(v * escala).toFixed(2)}px`;
  const d = preset.destaque;
  // a camada se posiciona dentro de raiz; só vira relative se raiz ainda não tiver posição (não desfaz um absolute do CSS)
  if ((doc.defaultView?.getComputedStyle(raiz).position ?? "static") === "static") raiz.style.position = "relative";
  const caixa = doc.createElement("div");
  caixa.setAttribute("data-camada", "legenda");
  caixa.style.cssText = `position:absolute;left:${(preset.posicao_x ?? 0.5) * 100}%;top:${preset.posicao_y * 100}%;width:${px(preset.largura)};`
    + `transform:translate(-50%,-50%);text-align:center;line-height:1.18;${css(preset.fonte)};`
    + `font-size:${px(preset.tamanho)};color:${preset.cor};text-shadow:${preset.sombra};`
    + `${preset.maiusculas ? "text-transform:uppercase;" : preset.minusculas ? "text-transform:lowercase;" : ""}pointer-events:none;`
    // linhas equilibradas (14/11): sem isso a quebra enchia a 1ª linha e deixava uma palavra sozinha na de baixo
    + `text-wrap:balance;`;
  if (preset.espacamento) caixa.style.letterSpacing = `${preset.espacamento}em`;
  if (preset.contorno) caixa.style.cssText += `-webkit-text-stroke:${px(preset.contorno.largura)} ${preset.contorno.cor};paint-order:stroke fill;`;
  if (preset.faixa) caixa.style.cssText += `padding:${px(30)} ${px(40)};background:${preset.faixa};width:${px(preset.largura + 80)};`;
  if (preset.fundo?.modo === "bloco") caixa.style.cssText += `width:auto;max-width:${px(preset.largura)};white-space:normal;padding:${px(22)} ${px(34)};background:${preset.fundo.cor};border-radius:${px(preset.fundo.raio)};`;
  // legenda D (29/11): cartão que cresce da esquerda, texto à esquerda, filete de cor na lateral
  if (preset.alinhamento === "esquerda") caixa.style.cssText += `text-align:left;transform:translate(0,-50%);text-wrap:pretty;`;
  if (preset.filete) caixa.style.cssText += `border-left:${px(preset.filete.largura)} solid ${preset.filete.cor};`;
  raiz.appendChild(caixa);

  // ---- passo 3 (16/10): peças fora da caixa da legenda
  const peca = (css: string) => { const e = doc.createElement("div"); e.setAttribute("data-camada", "legenda"); e.style.cssText = `position:absolute;pointer-events:none;${css}`; raiz.appendChild(e); return e; };
  // título fixo no alto, o vídeo inteiro
  const tf = preset.titulo_fixo;
  const titulo = tf ? peca(`left:50%;top:${(AREA_SEGURA.topo * 100 + 1.5).toFixed(2)}%;transform:translateX(-50%);max-width:${px(900)};width:max-content;text-align:center;`
    + `${css(tf.fonte ?? preset.fonte)};font-size:${px(tf.tamanho)};line-height:1.12;color:${tf.cor};background:${tf.fundo};padding:${px(18)} ${px(30)};border-radius:${px(16)};`
    + `box-shadow:0 ${px(10)} ${px(30)} rgba(0,0,0,.35)`) : null;
  if (titulo) titulo.textContent = (tf!.texto || "").trim() || primeiraFrase(blocos);
  // palavra-chave acima da cabeça
  const acima = preset.chave_acima_da_cabeca ? peca(`left:50%;top:0;transform:translate(-50%,-100%);white-space:nowrap;text-align:center;line-height:1;`
    + `${css(preset.fonte_destaque ?? preset.fonte)};font-size:${px(preset.tamanho * preset.chave_acima_da_cabeca.escala)};color:${d.cor};text-shadow:${preset.sombra};`
    + `${preset.maiusculas ? "text-transform:uppercase;" : ""}`) : null;
  // a palavra que estaciona no canto de cima (até a próxima palavra-chave)
  const est = preset.estaciona;
  const canto = est ? peca(`left:6%;top:${(AREA_SEGURA.topo * 100 + 1.5).toFixed(2)}%;transform-origin:0 0;${css(preset.fonte)};font-size:${px(preset.tamanho * 0.36)};line-height:1;`
    + `color:${est.cor};background:${est.fundo};padding:${px(14)} ${px(22)};border-radius:${px(12)};white-space:nowrap;opacity:0;${preset.maiusculas ? "text-transform:uppercase;" : ""}`) : null;
  const chaves = est ? blocos.flatMap((b) => b.palavras.filter((w) => w.destaque && w.papel !== "nome")).sort((a, b) => a.inicio - b.inicio) : [];
  /** largura que a legenda pode ocupar neste bloco (menor quando ela vai para o lado do rosto) */
  let larguraUtil = preset.largura;

  const coresPessoa = coresDasPessoas(blocos, preset.cor);
  let blocoNaTela = -1;
  let spans: Span[] = [];

  function montar(i: number) {
    caixa.textContent = "";
    spans = [];
    if (i < 0) return;
    const ws = blocos[i].palavras;
    // duas cores: blocos pares numa cor, ímpares na outra
    caixa.style.color = preset.cor_alterna && i % 2 === 1 ? preset.cor_alterna : preset.cor;
    // blocos de cor (16/10): cada frase numa cor lisa, revezando
    const cb = preset.cores_dos_blocos?.length ? preset.cores_dos_blocos[i % preset.cores_dos_blocos.length] : null;
    if (cb) { caixa.style.background = cb.fundo; caixa.style.color = cb.texto; }
    larguraUtil = preset.largura;
    caixa.style.maxWidth = preset.fundo?.modo === "bloco" ? px(preset.largura) : "";
    if (acima) acima.textContent = "";
    ws.forEach((w, k) => {
      const el = doc.createElement("span");
      el.style.cssText = `display:inline-block;position:relative;margin:0 ${px(0.13 * preset.tamanho)};white-space:nowrap;`;
      el.textContent = w.texto;
      // a palavra sabe de onde veio: a prévia edita ela ali mesmo (07/10)
      el.dataset.midia = w.midia; el.dataset.de = String(w.de_midia);
      if (preset.fundo?.modo === "palavra") el.style.cssText += `background:${preset.fundo.cor};border-radius:${px(preset.fundo.raio)};padding:${px(0.06 * preset.tamanho)} ${px(0.22 * preset.tamanho)};margin:${px(0.05 * preset.tamanho)} ${px(0.06 * preset.tamanho)};`;
      const chave = w.destaque;
      // papel (15/10): nome (pessoa, marca) só ganha a cor ou o itálico, sem barra, caixa nem emoji; número e
      // "comente X" crescem além do destaque do estilo; ênfase (ou sem papel) fica com o destaque do estilo
      const papel = chave ? w.papel : undefined;
      const discreto = papel === "nome";
      if (chave && d.tipo === "italico" && preset.fonte_destaque) el.style.cssText += `${css(preset.fonte_destaque)};color:${d.cor};`;
      if (chave && (d.tipo === "cor" || d.tipo === "escala" || d.tipo === "preenche" || d.tipo === "emoji")) el.style.color = d.cor;
      if (chave && d.tipo === "preenche") el.style.cssText += `-webkit-text-stroke:0;`;
      // palavra-chave maior: pelo tamanho da letra (empurra as vizinhas), não por escala (que sobrepõe)
      if (chave && d.tipo === "escala" && !discreto) el.style.fontSize = `${d.escala ?? 1.15}em`;
      if (papel === "numero" || papel === "cta") el.style.fontSize = `${Math.max(d.tipo === "escala" ? d.escala ?? 1.15 : 1, papel === "numero" ? 1.25 : 1.12)}em`;
      if (chave && d.tipo === "neon") el.style.color = "#FFF0F7";
      let barra: HTMLSpanElement | undefined;
      // caixa: no karaokê segue a palavra da vez; nos outros estilos marca a palavra-chave
      const comCaixa = d.tipo === "caixa" && (preset.entrada === "karaoke" || (chave && !discreto));
      if ((chave && !discreto && (d.tipo === "sublinhado" || d.tipo === "marca")) || comCaixa) {
        barra = doc.createElement("span");
        if (d.tipo === "sublinhado") barra.style.cssText = `position:absolute;left:0;bottom:${px(-0.06 * preset.tamanho)};height:${px(0.11 * preset.tamanho)};border-radius:99px;background:${d.cor};width:0`;
        else if (d.tipo === "marca") barra.style.cssText = d.reto ? `position:absolute;left:${px(-0.1 * preset.tamanho)};top:6%;bottom:2%;border-radius:${px(0.12 * preset.tamanho)};background:${d.cor};z-index:-1;width:0`
          : `position:absolute;left:${px(-0.08 * preset.tamanho)};top:12%;bottom:4%;border-radius:${px(0.06 * preset.tamanho)};background:${d.cor};transform:skewX(-8deg);z-index:-1;width:0`;
        else barra.style.cssText = `position:absolute;left:${px(-0.09 * preset.tamanho)};right:${px(-0.09 * preset.tamanho)};top:4%;bottom:0;border-radius:${px(0.08 * preset.tamanho)};background:${d.cor};z-index:-1;opacity:0`;
        el.style.zIndex = "0";
        el.appendChild(barra);
      }
      const fimDoDestaque = chave && !ws[k + 1]?.destaque;
      let emoji: HTMLSpanElement | undefined;
      if (d.tipo === "emoji" && fimDoDestaque && d.emoji && !discreto) {
        emoji = doc.createElement("span");
        emoji.textContent = d.emoji;
        emoji.style.cssText = `position:absolute;right:${px(-0.95 * preset.tamanho)};top:${px(-0.5 * preset.tamanho)};-webkit-text-stroke:0;text-shadow:none;font-style:normal;transform:scale(0)`;
        el.appendChild(emoji);
      }
      caixa.appendChild(el);
      spans.push({ el, texto: w.texto, barra, emoji, w, fimDoDestaque, toma: !!(preset.chave_toma_tela && chave && !discreto) });
    });
    if (preset.camadas) emCamadas(i);
    if (preset.duas_linhas) emDuasLinhas();
    // palavra-chave acima da cabeça (16/10): sai da legenda e vai para o alto, sobre a cabeça
    if (acima) {
      const fortes = spans.filter((sp) => sp.w.destaque && sp.w.papel !== "nome");
      for (const sp of fortes) { sp.el.style.color = ""; acima.appendChild(sp.el); }
      acima.style.display = fortes.length ? "block" : "none";
    }
    // quem fala (17/10): a cor da pessoa e/ou o nome dela pequeno em cima da frase (voz não cadastrada: só a cor)
    const quem = blocos[i].pessoa;
    if (quem && (preset.cor_por_pessoa || preset.nome_de_quem_fala)) {
      const cor = coresPessoa.get(quem) ?? preset.cor;
      if (preset.cor_por_pessoa && !cb) caixa.style.color = cor;
      if (preset.nome_de_quem_fala && !/^voz \d+$/i.test(quem)) {
        const n = doc.createElement("div");
        n.setAttribute("data-quem-fala", "");
        n.textContent = quem;
        n.style.cssText = `display:block;font-size:0.36em;letter-spacing:.08em;text-transform:uppercase;line-height:1.1;margin-bottom:${px(10)};white-space:nowrap;`
          + `color:${preset.cor_por_pessoa ? cor : "inherit"};`;
        caixa.insertBefore(n, caixa.firstChild);
      }
    }
    // lugar do bloco (11/10): o próprio, se a pessoa (ou o agente) moveu este bloco; senão o da legenda toda
    // (o em camadas já pôs o dele, com a variação; os outros voltam ao padrão, que o bloco anterior pode ter mudado)
    const proprio = ws.find((w) => w.pos)?.pos;
    if (proprio) { caixa.style.top = `${(proprio.y * 100).toFixed(2)}%`; caixa.style.left = `${(proprio.x * 100).toFixed(2)}%`; }
    else if (!preset.camadas) { caixa.style.top = `${preset.posicao_y * 100}%`; caixa.style.left = `${(preset.posicao_x ?? 0.5) * 100}%`; }
    caberNaLargura();
    if (spans.some((sp) => sp.toma)) tomarATela();
    if (!proprio) { dentroDaAreaSegura(); foraDoRosto(blocos[i].rosto); }
    if (acima && acima.style.display !== "none") porAcimaDaCabeca(blocos[i].rosto);
    // fonte ainda chegando: mediu com a de reserva; quando ela chegar, o bloco é montado de novo
    if (doc.fonts && doc.fonts.status !== "loaded") void doc.fonts.ready.then(() => { if (blocoNaTela === i) blocoNaTela = -2; });
  }

  /** Palavra (ou linha da palavra forte) mais larga que a legenda encolhe até caber (07/10: "transformação" grande
      saía do vídeo no estilo Aula e no Agressivo). Mede a largura de verdade, já com a fonte. */
  function caberNaLargura() {
    const limite = larguraUtil * escala;
    const encolher = (el: HTMLElement, k: number) => {
      const atual = el.style.fontSize.endsWith("em") ? parseFloat(el.style.fontSize) : 1;
      el.style.fontSize = `${(atual * k).toFixed(4)}em`;
    };
    if (preset.camadas) {
      for (const linha of Array.from(caixa.children) as HTMLElement[]) {
        const w = linha.scrollWidth;
        if (w > limite) for (const sp of Array.from(linha.children) as HTMLElement[]) encolher(sp, (limite / w) * 0.98);
      }
      return;
    }
    for (const { el } of spans) {
      const w = el.offsetWidth;
      if (w > limite) encolher(el, (limite / w) * 0.98);
    }
    // emoji depois da palavra-chave: se passa da borda do vídeo, sobe para cima da palavra (QA 07/10)
    const R = raiz.getBoundingClientRect();
    for (const { emoji } of spans) {
      if (!emoji || !R.width) continue;
      const antes = emoji.style.transform; emoji.style.transform = "none"; // nasce em escala 0: mede no tamanho cheio
      const r = emoji.getBoundingClientRect(); emoji.style.transform = antes;
      if (r.width && r.right > R.right - 8) { emoji.style.right = px(-0.15 * preset.tamanho); emoji.style.top = px(-0.95 * preset.tamanho); }
    }
  }

  /** Área segura do Reels (15/10): em vídeo em pé, a interface do Instagram cobre o fim da tela (nome, legenda do
      post, botões) e o topo. A legenda posta pelo estilo sobe ou desce até caber entre AREA_SEGURA.topo e .baixo.
      Lugar escolhido pela pessoa (pos) fica onde ela pôs. */
  function dentroDaAreaSegura() {
    const R = raiz.getBoundingClientRect();
    if (!R.height || R.height / R.width < 1.6) return;
    const r = caixa.getBoundingClientRect();
    if (!r.height) return;
    const max = R.top + R.height * AREA_SEGURA.baixo;
    // com título fixo, a legenda não sobe para cima dele
    const min = Math.max(R.top + R.height * AREA_SEGURA.topo, titulo ? titulo.getBoundingClientRect().bottom + 16 * escala : -Infinity);
    const d = r.bottom > max ? max - r.bottom : r.top < min ? min - r.top : 0;
    if (d) caixa.style.top = `${(((r.top + r.height / 2 + d - R.top) / R.height) * 100).toFixed(2)}%`;
  }

  /** Legenda fora do rosto (15/10): o bloco que cairia entre os olhos e o queixo desce para baixo do queixo ou
      sobe para cima da cabeça, sem sair da área segura (rosto.ts, centroForaDoRosto). Lugar escolhido pela pessoa
      (pos) fica onde ela pôs. */
  function foraDoRosto(rosto: Caixa | undefined) {
    if (!rosto) return;
    const R = raiz.getBoundingClientRect();
    if (!R.height || !R.width) return;
    const r = caixa.getBoundingClientRect();
    if (!r.height) return;
    const vertical = R.height / R.width >= 1.6;
    const centro = centroForaDoRosto({ topo: (r.top - R.top) / R.height, altura: r.height / R.height, esquerda: (r.left - R.left) / R.width, direita: (r.right - R.left) / R.width },
      rosto, vertical ? AREA_SEGURA : { topo: 0.04, baixo: 0.96 });
    if (centro !== null) caixa.style.top = `${(centro * 100).toFixed(2)}%`;
  }

  /** A palavra-chave toma a tela (16/10): cresce até ocupar a largura toda (no máximo 2,6×). */
  function tomarATela() {
    const alvo = preset.largura * escala * 0.96;
    for (const sp of spans) {
      if (!sp.toma) continue;
      const w = sp.el.offsetWidth;
      if (!w) continue;
      const atual = sp.el.style.fontSize.endsWith("em") ? parseFloat(sp.el.style.fontSize) : 1;
      sp.el.style.fontSize = `${(atual * Math.min(2.6, Math.max(1, alvo / w))).toFixed(4)}em`;
    }
  }

  /** Grossa e itálico (16/10): a primeira metade do bloco grossa em cima, o resto embaixo em itálico, digitado. */
  function emDuasLinhas() {
    const dl = preset.duas_linhas!;
    const corte = Math.ceil(spans.length / 2);
    caixa.textContent = "";
    const cima = doc.createElement("div"), baixo = doc.createElement("div");
    cima.style.cssText = "display:block;line-height:1.05;";
    baixo.style.cssText = `display:block;line-height:1.1;margin-top:${px(6)};text-transform:none;letter-spacing:0;`;
    spans.forEach((sp, k) => {
      if (k < corte) { cima.appendChild(sp.el); return; }
      sp.el.style.fontFamily = `"${dl.fonte.familia}",serif`; sp.el.style.fontStyle = dl.fonte.italico ? "italic" : "normal"; sp.el.style.fontWeight = String(dl.fonte.peso);
      sp.el.style.fontSize = `${dl.escala}em`; sp.el.style.margin = `0 ${px(0.09 * preset.tamanho)}`;
      if (!sp.w.destaque && dl.cor) sp.el.style.color = dl.cor;
      sp.entrada = "digitacao";
      baixo.appendChild(sp.el);
    });
    caixa.appendChild(cima);
    if (baixo.childNodes.length) caixa.appendChild(baixo);
  }

  /** A palavra-chave acima da cabeça (16/10): centrada no rosto, com a base um pouco acima do cabelo; sem espaço,
      encolhe até caber entre o topo da área segura e a cabeça. Sem rosto medido: no alto da área segura. */
  function porAcimaDaCabeca(rosto: Caixa | undefined) {
    const el = acima!;
    const R = raiz.getBoundingClientRect();
    if (!R.height) return;
    const vertical = R.height / R.width >= 1.6;
    const topo = vertical ? AREA_SEGURA.topo + 0.01 : 0.04;
    const cabeca = rosto ? rosto.y - rosto.h * 0.32 - 0.012 : topo + 0.12;
    el.style.left = `${((rosto ? Math.min(0.75, Math.max(0.25, rosto.x + rosto.w / 2)) : 0.5) * 100).toFixed(2)}%`;
    // cabe na largura (90%) e na altura que sobra acima da cabeça
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const cabe = ((cabeca - topo) * R.height) / r.height;
    if (rosto && cabe < 0.7) {
      // pouco espaço acima da cabeça (rosto perto do topo): a palavra vai para o lado mais livre, na altura dos olhos
      const esq = rosto.x, dir = 1 - (rosto.x + rosto.w), lado = Math.max(esq, dir);
      const k = Math.min(1, ((lado - 0.05) * R.width) / r.width);
      el.style.fontSize = `${(parseFloat(el.style.fontSize) * k).toFixed(2)}px`;
      const h = el.getBoundingClientRect().height / R.height;
      el.style.left = `${((dir >= esq ? 1 - dir / 2 : esq / 2) * 100).toFixed(2)}%`;
      el.style.top = `${(Math.max(topo + h, rosto.y + rosto.h * 0.35 + h / 2) * 100).toFixed(2)}%`;
      return;
    }
    const k = Math.min(1, (R.width * 0.9) / r.width, Math.max(0.45, cabe));
    if (k < 1) el.style.fontSize = `${(parseFloat(el.style.fontSize) * k).toFixed(2)}px`;
    const altura = el.getBoundingClientRect().height / R.height;
    el.style.top = `${(Math.max(topo + altura, cabeca) * 100).toFixed(2)}%`;
  }

  /** Parede livre (16/10): onde a legenda em camadas pode ir sem tocar no rosto — embaixo do queixo, ao lado (se o
      lado tiver um terço da tela) ou acima da cabeça. Revezando a cada bloco. */
  function paredesLivres(rosto: Caixa): { x: number; y: number; largura: number }[] {
    const out: { x: number; y: number; largura: number }[] = [];
    const queixo = rosto.y + rosto.h * 1.06, cy = rosto.y + rosto.h * 0.55;
    const esq = rosto.x, dir = 1 - (rosto.x + rosto.w);
    // embaixo do queixo, revezando meio, esquerda e direita (e um pouco mais baixo), para a frase não ficar parada
    if (queixo + 0.1 < AREA_SEGURA.baixo) {
      const y = Math.min(AREA_SEGURA.baixo - 0.07, queixo + 0.09), y2 = Math.min(AREA_SEGURA.baixo - 0.07, queixo + 0.16);
      out.push({ x: 0.5, y, largura: preset.largura }, { x: 0.36, y: y2, largura: Math.round(preset.largura * 0.72) }, { x: 0.64, y: (y + y2) / 2, largura: Math.round(preset.largura * 0.72) });
    }
    if (dir >= 0.28) out.splice(1, 0, { x: 1 - dir / 2, y: cy, largura: Math.round((dir - 0.04) * 1080) });
    if (esq >= 0.28) out.splice(1, 0, { x: esq / 2, y: cy, largura: Math.round((esq - 0.04) * 1080) });
    if (rosto.y - rosto.h * 0.35 - 0.14 > AREA_SEGURA.topo) out.push({ x: 0.5, y: rosto.y - rosto.h * 0.35 - 0.07, largura: preset.largura });
    return out;
  }

  // legenda em camadas (06/10): a palavra forte na linha dela, grande; as outras pequenas antes e depois
  function emCamadas(i: number) {
    const c = preset.camadas!;
    const ws = blocos[i].palavras;
    // palavra forte: a palavra-chave (e as vizinhas também marcadas: "Dairy Boy"), ou a mais longa do bloco
    let forte = ws.findIndex((w) => w.destaque), ateForte = forte;
    while (forte >= 0 && ws[ateForte + 1]?.destaque) ateForte++;
    const marcada = forte >= 0;
    if (!marcada && c.alinhamento === "escada" && ws.length >= 3) {
      let maior = 5;
      ws.forEach((w, k) => { const n = w.texto.replace(/[^\p{L}\p{N}]/gu, "").length; if (n > maior) { maior = n; forte = k; ateForte = k; } });
    }
    const escada = c.alinhamento === "escada";
    const ks = ws.map((_, k) => k);
    const linhas: number[][] = forte < 0 ? [ks]
      : [ks.filter((k) => k < forte), ks.filter((k) => k >= forte && k <= ateForte), ks.filter((k) => k > ateForte)];
    caixa.textContent = "";
    caixa.style.width = "max-content";
    caixa.style.maxWidth = px(preset.largura);
    linhas.forEach((ks, li) => {
      if (!ks.length) return;
      const linha = doc.createElement("div");
      const ehForte = forte >= 0 && li === 1;
      const lado = !escada || forte < 0 || ehForte ? "center" : li === 0 ? "left" : "right";
      // a caixa encolhe até a palavra forte: "antes" encosta na borda esquerda dela, "depois" na direita
      linha.style.cssText = `display:block;text-align:${lado};line-height:${ehForte ? 0.98 : 1.05};white-space:nowrap;`
        + (lado === "left" ? "padding-left:.15em;" : lado === "right" ? "padding-right:.1em;" : "");
      for (const k of ks) {
        const sp = spans[k];
        const grande = ehForte;
        sp.el.style.fontSize = `${forte < 0 ? 1 : grande ? c.escala_forte : c.escala_fraca}em`;
        sp.el.style.margin = `0 ${grande ? 0.06 : 0.12}em`;
        if (grande && preset.fonte_destaque && (preset.destaque.tipo !== "cursiva" || marcada)) {
          const f = preset.fonte_destaque;
          sp.el.style.fontFamily = `"${f.familia}",system-ui,sans-serif`; sp.el.style.fontWeight = String(f.peso); sp.el.style.fontStyle = f.italico ? "italic" : "normal";
          if (preset.destaque.tipo === "cursiva") {
            // escrita à mão por cima da frase: maior, inclinada, encostando na linha de cima
            sp.el.style.fontSize = `${c.escala_forte * 2.3}em`; // a cursiva desenha letras miúdas
            sp.el.style.color = preset.destaque.cor;
            sp.el.style.letterSpacing = "0";
            sp.el.style.rotate = "-6deg";
            linha.style.marginTop = "-0.62em";
            linha.style.marginBottom = "-0.3em";
            linha.style.lineHeight = "0.75";
          }
        }
        linha.appendChild(sp.el);
      }
      caixa.appendChild(linha);
    });
    // muda de lugar a cada bloco, sem sair da área segura (o rosto costuma ficar em cima)
    const DY = [0, -0.06, 0.05, -0.02, 0.07], DX = [0, -0.05, 0.04, 0.06, -0.04];
    const v = c.variar_posicao ? i % 5 : 0;
    // 16/10: com o rosto medido, procura uma parede livre em volta dele (revezando); sem rosto, o desenho de antes
    const paredes = c.variar_posicao && blocos[i].rosto ? paredesLivres(blocos[i].rosto!) : [];
    if (paredes.length) {
      const p = paredes[i % paredes.length];
      larguraUtil = Math.min(preset.largura, p.largura);
      caixa.style.maxWidth = px(larguraUtil);
      caixa.style.top = `${(p.y * 100).toFixed(2)}%`; caixa.style.left = `${(p.x * 100).toFixed(2)}%`;
      return;
    }
    caixa.style.top = `${((preset.posicao_y + (c.variar_posicao ? DY[v] : 0)) * 100).toFixed(2)}%`;
    caixa.style.left = `${(((preset.posicao_x ?? 0.5) + (c.variar_posicao ? DX[v] : 0)) * 100).toFixed(2)}%`;
  }

  /** Peças fixas (16/10): título no alto e a palavra estacionada no canto. Devolve a parte delas na assinatura. */
  function desenharFixas(t: number): string {
    let ass = "";
    if (titulo) {
      const q = suave(t / 0.35);
      titulo.style.opacity = q.toFixed(3);
      titulo.style.transform = `translateX(-50%) translateY(${((1 - q) * -20 * escala).toFixed(1)}px)`;
      ass += `t${q.toFixed(2)}`;
    }
    if (canto) {
      // a última palavra-chave já dita; some quando a próxima começa (ela toma a tela)
      let k = -1;
      chaves.forEach((w, j) => { if (t >= w.inicio) k = j; });
      const w = chaves[k];
      const q = w ? suave((t - w.fim) / 0.3) : 0;
      if (w && canto.textContent !== w.texto.replace(/[.,;:!?]+$/, "")) canto.textContent = w.texto.replace(/[.,;:!?]+$/, "");
      canto.style.opacity = (w && t >= w.fim ? q : 0).toFixed(3);
      canto.style.transform = `translate(${((1 - q) * 280 * escala).toFixed(1)}px,${((1 - q) * 520 * escala).toFixed(1)}px) scale(${(1 + (1 - q) * 1.6).toFixed(3)})`;
      ass += `c${k}/${q.toFixed(2)}`;
    }
    return ass;
  }

  function desenhar(t: number): string {
    const i = blocos.findIndex((b) => t >= b.inicio && t < b.fim);
    if (i !== blocoNaTela) { montar(i); blocoNaTela = i; }
    const fixas = desenharFixas(t);
    if (acima) acima.style.visibility = i < 0 ? "hidden" : "visible";
    if (i < 0) return `vazio${fixas}`;
    const b = blocos[i];
    const assinatura: string[] = [String(i), fixas];
    // "pop" do bloco inteiro
    const pulo = preset.pulo ? 1 + preset.pulo * (1 - suave((t - b.inicio) / preset.duracao_entrada)) : 1;
    let caixaA = 1;
    if (preset.fundo?.modo === "bloco") caixaA = suave((t - b.inicio) / 0.18);
    const giro = preset.cores_dos_blocos?.length ? (i % 2 ? 2 : -2) : 0; // blocos de cor: levemente tortos, alternando
    // legenda D (29/11): cresce da borda esquerda (posicao_x), não do centro
    caixa.style.transform = `translate(${preset.alinhamento === "esquerda" ? "0" : "-50%"},-50%) scale(${pulo.toFixed(4)})${giro ? ` rotate(${giro}deg)` : ""}`;
    caixa.style.opacity = caixaA.toFixed(3);
    assinatura.push(pulo.toFixed(3), caixaA.toFixed(2));
    // a palavra da vez: a última que já começou
    let daVez = -1;
    spans.forEach(({ w }, k) => { if (t >= w.inicio) daVez = k; });
    spans.forEach(({ el, texto, barra, emoji, w, fimDoDestaque, entrada, toma }, k) => {
      const p = (t - w.inicio + 0.04) / preset.duracao_entrada;
      let a = 1, sobe = 0, escalaW = 1, borrao = 0, visivel = true, letras = -1;
      switch (entrada ?? preset.entrada) {
        case "palavra": a = t >= w.inicio - 0.04 ? suave(p) : 0; sobe = (1 - a) * preset.subida; break;
        case "bloco": a = suave((t - b.inicio) / preset.duracao_entrada); sobe = (1 - a) * preset.subida; break;
        case "karaoke": a = t >= w.inicio || preset.cor_prox ? 1 : 0.6; if (preset.cor_prox) el.style.color = t >= w.inicio ? "" : preset.cor_prox; break; // tudo visível; o que ainda não foi dito fica mais apagado (ou na cor_prox)
        case "deslizar": a = t >= w.inicio - 0.04 ? suave(p) : 0; sobe = (1 - a) * preset.subida; break;
        case "desfoque": a = t >= w.inicio - 0.04 ? 0.2 + 0.8 * suave(p) : 0; borrao = t >= w.inicio - 0.04 ? (1 - suave(p)) * 26 : 0; break;
        case "pop": visivel = t >= w.inicio - 0.04; escalaW = visivel ? 0.55 + 0.45 * mola(p) : 0; break;
        // a palavra que toma a tela (16/10) bate: entra maior e assenta seca
        case "unica": visivel = k === daVez; escalaW = !visivel ? 0 : toma ? 1 + 0.35 * (1 - suave((t - w.inicio) / 0.16)) : 0.7 + 0.3 * mola((t - w.inicio) / preset.duracao_entrada); break;
        case "digitacao": visivel = t >= w.inicio; letras = visivel ? Math.ceil(Math.max(0, Math.min(1, (t - w.inicio) / Math.max(0.12, (w.fim - w.inicio) * 0.8))) * texto.length) : 0; break;
      }
      if (!visivel) a = 0;
      // digitação: só as letras já "digitadas", com o cursor piscando na palavra da vez
      if (letras >= 0) {
        const cursor = k === daVez && Math.floor(t * 3) % 2 === 0 ? "▌" : "";
        const txt = texto.slice(0, letras) + cursor;
        if (el.firstChild?.nodeType === 3) el.firstChild.nodeValue = txt; else el.insertBefore(doc.createTextNode(txt), el.firstChild);
      }
      el.style.display = (entrada ?? preset.entrada) === "unica" && !visivel ? "none" : "inline-block";
      el.style.opacity = a.toFixed(3);
      el.style.transform = `translateY(${(sobe * escala).toFixed(1)}px) scale(${escalaW.toFixed(3)})`;
      el.style.filter = borrao > 0.05 ? `blur(${(borrao * escala).toFixed(1)}px)` : "";
      let barraV = 0, extra = 0;
      if (barra) {
        if (d.tipo === "sublinhado" || d.tipo === "marca") {
          barraV = t >= w.inicio ? suave((t - w.inicio) / 0.3) : 0;
          barra.style.width = d.tipo === "marca" ? `calc(${(barraV * 100).toFixed(1)}% + ${px(0.16 * preset.tamanho * barraV)})` : `${(barraV * 100).toFixed(1)}%`;
          if (d.tipo === "marca") el.style.color = barraV > 0.3 ? d.texto ?? "#111" : preset.cor_prox && t < w.inicio ? preset.cor_prox : "";
          if (d.tipo === "marca") el.style.textShadow = barraV > 0.3 ? "none" : "";
        } else {
          // caixa: no karaokê acende na palavra da vez; fora dele, na palavra-chave dita
          barraV = preset.entrada === "karaoke" ? (k === daVez && t < b.fim ? 1 : 0) : t >= w.inicio ? 1 : 0;
          barra.style.opacity = String(barraV);
        }
      }
      if (w.destaque && d.tipo === "neon" && visivel) {
        extra = Math.round(8 * Math.sin(t * 9)); // pulso, em passos (quadros iguais se repetem)
        el.style.textShadow = `0 0 ${px(22)} ${d.cor}, 0 0 ${px(60)} ${d.cor}, 0 0 ${px(90 + extra * 4)} ${d.cor}`;
      }
      if (emoji && fimDoDestaque) {
        const pe = t >= w.inicio ? mola((t - w.inicio) / 0.4) : 0;
        emoji.style.transform = `scale(${pe.toFixed(3)}) rotate(${(-14 + 10 * pe).toFixed(1)}deg)`;
        extra = Math.round(pe * 100);
      }
      assinatura.push(`${a.toFixed(2)}/${sobe.toFixed(1)}/${escalaW.toFixed(3)}/${borrao.toFixed(1)}/${letras}/${barraV.toFixed(2)}/${extra}/${k === daVez ? 1 : 0}`);
    });
    return assinatura.join("|");
  }

  return { desenhar, blocos };
}

/** Texto novo de um bloco inteiro da legenda (10/10: o clique duplo editava uma palavra por vez). As palavras novas são
    espalhadas pelas posições de tempo das antigas, na ordem: mais palavras que posições = algumas posições levam duas;
    menos = sobram posições vazias (a palavra some da legenda, a fala continua). Volta só as posições que mudaram. */
export function distribuirTextoNoBloco(posicoes: { midia: string; de: number; texto: string }[], texto: string): { midia: string; de: number; texto: string }[] {
  const n = posicoes.length;
  if (!n) return [];
  const palavras = texto.trim().split(/\s+/).filter(Boolean);
  const novos: string[][] = posicoes.map(() => []);
  palavras.forEach((w, i) => novos[Math.min(n - 1, Math.floor((i * n) / palavras.length))].push(w));
  return posicoes.map((x, i) => ({ midia: x.midia, de: x.de, texto: novos[i].join(" ") })).filter((x, i) => x.texto !== posicoes[i].texto);
}
