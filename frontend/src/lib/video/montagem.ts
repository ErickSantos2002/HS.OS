/* Montagem a partir da análise (02/10). Divisão de trabalho:
   - a ANÁLISE (vps/estudio-video/analise/analisar.py) levanta os fatos: fala em
     frases curtas, pausas reais, onde há rosto, onde a câmera mexe, takes repetidos;
   - a ESCOLHA do que fica é da Cora (ou da pessoa), com o briefing: quais frases,
     em que cenas, com que nome;
   - aqui a escolha vira montagem: cortes nos limites das palavras, pausas
     tiradas (mais curtas na tela, mais longas no rosto, onde o corte aparece),
     zoom na tela, sugestão de tela de apoio onde a câmera mexe, e os avisos
     das regras — inclusive "nunca cortar pedido a agente sem perguntar". */
import { aplicar, type Operacao } from "./operacoes";
import type { Enquadramento, Palavra, Projeto } from "./projeto";

export interface FraseAnalisada { id: string; de: number; ate: number; texto: string; palavras: [number, number]; repetida_de?: string }
export interface Plano { de: number; ate: number; tipo: "rosto" | "sem_rosto"; mexendo: boolean }
export interface Analise {
  versao: 1; midia: string; arquivo: string; duracao: number;
  palavras: Palavra[]; frases: FraseAnalisada[]; pausas: { de: number; ate: number }[]; planos: Plano[];
}

/** Uma frase inteira, ou só um pedaço dela (da palavra X até a palavra Y). */
export type ItemDaEscolha = string | { frase: string; de_palavra?: string; ate_palavra?: string };
export interface EscolhaDeCena { nome: string; motivo?: string; itens: ItemDaEscolha[] }

export interface RegrasDeCorte {
  pausa_max_tela: number;     // pausa maior que isso é tirada quando a imagem é tela
  pausa_max_rosto: number;    // no rosto o corte aparece (jump cut): só pausas maiores
  respiro: number;            // quanto de silêncio fica em volta de cada corte
  apoio_minimo: number;       // câmera mexendo por menos que isso não precisa de cobertura
  agentes: string[];          // nomes dos agentes: frase que começa chamando um deles é "pedido a agente"
  nao_pode_sair: string[];    // trechos de texto que o briefing protege
  duracao_maxima?: number;
  enquadramento_tela: Enquadramento;
}

export const REGRAS_PADRAO: RegrasDeCorte = {
  // 16/10 (Rodrigo, IMG_3077): pausa de 0,5–0,9 s no rosto (virada para ler o roteiro) ficava no corte; agora sai acima de 0,45 s
  pausa_max_tela: 0.45, pausa_max_rosto: 0.45, respiro: 0.08, apoio_minimo: 0.4,
  agentes: [], nao_pode_sair: [],
  enquadramento_tela: { zoom: 1.28, zoom_fim: 1.5, foco_x: 0.5, foco_y: 0.3 },
};

export interface ApoioSugerido { pedaco: number; deslocamento: number; midia: string; de: number; ate: number; motivo: string }
export interface PropostaDeMontagem {
  montar: Extract<Operacao, { tipo: "montar" }>;
  apoios: ApoioSugerido[];
  fora: { midia: string; frase: string; texto: string; motivo: string }[];
  perguntas: string[];        // precisam de resposta da pessoa antes de seguir
  avisos: string[];
  conferir: string[];         // pode ser corte de propósito: o agente relê, não segura o cartão
  duracao: number;
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const limpa = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w ]/g, "").trim();

type Trecho = { midia: string; de: number; ate: number; frases: string[] };

function planoEm(a: Analise, t: number): Plano | undefined { return a.planos.find((p) => t >= p.de && t < p.ate); }
/** O trecho é tela (sem rosto) em pelo menos `fracao` do tempo? */
function ehTela(a: Analise, de: number, ate: number, fracao = 0.5) {
  let tela = 0;
  for (const p of a.planos) tela += p.tipo === "sem_rosto" ? Math.max(0, Math.min(ate, p.ate) - Math.max(de, p.de)) : 0;
  return tela >= (ate - de) * fracao;
}

/** Quanto uma palavra leva para ser dita, com folga para ênfase: 0,2 s + 0,06 s por letra ("alcança" ≈ 0,62 s;
 *  no vídeo de 05/10 a fala acabou ~0,6 s depois do começo e a careta veio 0,8 s depois). */
export function duracaoMaxima(texto: string): number {
  const letras = limpa(texto).replace(/ /g, "").length;
  return Math.max(0.35, 0.2 + 0.06 * letras);
}

/** Faixa de mídia de um item, nos limites das palavras. */
function faixaDoItem(a: Analise, item: ItemDaEscolha, regras: RegrasDeCorte): { de: number; ate: number; frase: FraseAnalisada } {
  const id = typeof item === "string" ? item : item.frase;
  const frase = a.frases.find((f) => f.id === id);
  if (!frase) throw Error(`Frase ${id} não existe na análise de ${a.midia}.`);
  let [i0, i1] = frase.palavras;
  if (typeof item !== "string") {
    const acha = (alvo: string, desde: number, ate: number) => {
      for (let k = desde; k <= ate; k++) if (limpa(a.palavras[k].texto) === limpa(alvo)) return k;
      throw Error(`A palavra "${alvo}" não está na frase ${id} ("${frase.texto}").`);
    };
    if (item.de_palavra) i0 = acha(item.de_palavra, i0, i1);
    if (item.ate_palavra) i1 = acha(item.ate_palavra, i0, i1);
  }
  const antes = a.palavras[i0 - 1], depois = a.palavras[i1 + 1];
  const primeira = a.palavras[i0], ultima = a.palavras[i1];
  // a primeira palavra também estica para trás (respiração, "hã" antes de começar). 16/10 (teste com o vídeo
  // IMG_3077): cortar no tamanho da palavra comia o começo da fala quando o Whisper esticava uma palavra curta
  // ("O marketing", "Mas isso", "E quando" saíam sem a 1ª palavra). Agora quem manda é o som: se há silêncio dentro
  // do começo da palavra, a fala começa no fim dele; sem silêncio, vale o começo da palavra, com até 0,6 s de folga
  // além do tamanho dela antes de tratar como respiração.
  const silencio = a.pausas.find((p) => p.ate > primeira.de && p.ate < primeira.ate);
  const inicio = silencio ? silencio.ate : Math.max(primeira.de, primeira.ate - duracaoMaxima(primeira.texto) - 0.6);
  const de = Math.max(antes ? antes.ate : 0, inicio - regras.respiro);
  // a última palavra do Whisper costuma "esticar" por cima do silêncio: corta no começo da pausa real
  let ate = ultima.ate;
  const pausa = a.pausas.find((p) => p.de > ultima.de && p.de < ate);
  if (pausa) ate = pausa.de;
  // ...e quando depois da fala vem um suspiro ou riso, não há pausa: a palavra vai até a reação (05/10, "alcança"
  // marcada com 1,5 s e a careta depois do erro entrou no vídeo). Nenhuma palavra dura mais que o tamanho dela pede.
  ate = Math.min(ate, ultima.de + duracaoMaxima(ultima.texto));
  ate = Math.min(depois ? depois.de : a.duracao, ate + regras.respiro);
  return { de: r2(de), ate: r2(ate), frase };
}

/** Tira de um trecho as pausas longas (o limite depende de ser tela ou rosto). */
function semPausas(a: Analise, t: Trecho, regras: RegrasDeCorte): Trecho[] {
  const out: Trecho[] = [];
  let ini = t.de;
  for (const p of a.pausas) {
    if (p.de <= t.de || p.ate >= t.ate) continue;
    const limite = ehTela(a, p.de, p.ate) ? regras.pausa_max_tela : regras.pausa_max_rosto;
    if (p.ate - p.de <= limite) continue;
    const corte0 = r2(p.de + regras.respiro), corte1 = r2(p.ate - regras.respiro);
    if (corte0 - ini > 0.1) out.push({ ...t, de: ini, ate: corte0 });
    ini = corte1;
  }
  if (t.ate - ini > 0.1) out.push({ ...t, de: ini, ate: t.ate });
  return out;
}

/** Trechos da mídia que pedem cobertura: câmera mexendo (e a saída do rosto logo antes de um giro). */
function trechosACobrir(a: Analise, regras: RegrasDeCorte) {
  const cobrir: { de: number; ate: number }[] = [];
  a.planos.forEach((p, i) => {
    if (!p.mexendo) return;
    let de = p.de;
    const anterior = a.planos[i - 1], antes = a.planos[i - 2];
    // rosto → (sem rosto curto) → girando: a câmera já está saindo do rosto, cobre desde ali
    if (anterior && !anterior.mexendo && anterior.tipo === "sem_rosto" && anterior.ate - anterior.de < 1.5 && antes?.tipo === "rosto") de = anterior.de;
    if (p.ate - de >= regras.apoio_minimo) cobrir.push({ de, ate: p.ate });
  });
  return cobrir;
}

/** Trechos parados de tela, fora do que já está no vídeo, para servir de apoio. */
function telaLivre(a: Analise, usados: { de: number; ate: number }[]) {
  const livres: { de: number; ate: number }[] = [];
  for (const p of a.planos) {
    if (p.tipo !== "sem_rosto" || p.mexendo) continue;
    let pedacos = [{ de: p.de, ate: p.ate }];
    for (const u of usados) {
      pedacos = pedacos.flatMap((x) => (u.ate <= x.de || u.de >= x.ate ? [x]
        : [{ de: x.de, ate: u.de }, { de: u.ate, ate: x.ate }].filter((y) => y.ate - y.de > 0.3)));
    }
    livres.push(...pedacos);
  }
  return livres.sort((x, y) => (y.ate - y.de) - (x.ate - x.de));
}

// ---------- suspeitas de erro (05/10): o que a análise de takes (≥ 4 palavras parecidas) não pega.
// A primeira edição real da Cora levou "outra coisa," (recomeço de 2 palavras), um "é" solto antes de
// 4 s de silêncio e a careta depois do erro. Aqui ficam as marcas; a escolha continua da Cora.
const FALAS_DE_ERRO = ["pera", "perai", "peraí", "desculpa", "errei", "de novo", "vou de novo", "comecar de novo", "começar de novo",
  "corta", "putz", "droga", "deixa eu", "de novo de novo", "ops", "opa", "nao nao", "não não"].map(limpa);
const HESITACAO = new Set(["e", "é", "ha", "hã", "ah", "eh", "ahn", "hum", "entao", "então", "tipo", "ne", "né"].map(limpa));

export type Suspeita = { frase: string; motivo: string };

/** Frases que parecem erro de gravação, com o motivo (sem mexer na análise). */
export function suspeitasDeErro(a: Analise): Map<string, string> {
  const out = new Map<string, string>();
  const ws = a.frases.map((f) => limpa(f.texto).split(" ").filter(Boolean));
  a.frases.forEach((f, i) => {
    if (f.repetida_de) return;
    const w = ws[i], txt = ` ${w.join(" ")} `;
    const proxima = a.frases[i + 1];
    const silencioDepois = proxima ? proxima.de - a.palavras[f.palavras[1]].de : 0;
    // fala de erro ("pera", "errei", "de novo")
    const erro = FALAS_DE_ERRO.find((e) => e && txt.includes(` ${e} `));
    if (erro) return void out.set(f.id, `fala de erro ("${erro}")`);
    // hesitação: só "é", "hã", "então" e um silêncio longo depois
    if (w.length && w.length <= 2 && w.every((x) => HESITACAO.has(x)) && silencioDepois > 2) return void out.set(f.id, "hesitação (palavra solta e silêncio)");
    // recomeço: as palavras desta frase voltam, na mesma ordem, numa frase dos próximos 15 s
    for (let j = i + 1; j < a.frases.length && a.frases[j].de - f.ate < 15; j++) {
      // recomeço: as mesmas palavras abrindo uma frase logo adiante (no máximo 1 palavra antes: "é outra coisa")
      const pos = ` ${ws[j].join(" ")} `.indexOf(txt);
      if (w.length >= 2 && w.length <= 3 && pos >= 0 && ` ${ws[j].join(" ")} `.slice(0, pos).trim().split(" ").filter(Boolean).length <= 1)
        return void out.set(f.id, `recomeço: repetida em ${a.frases[j].id}`);
      // começou e parou: a outra começa igual (2 primeiras palavras) e vai além
      if (w.length >= 3 && ws[j].length > w.length && ws[j].slice(0, 2).join(" ") === w.slice(0, 2).join(" ")) return void out.set(f.id, `começou e parou; refeita em ${a.frases[j].id}`);
    }
  });
  return out;
}

export function proporMontagem(analises: Analise[], cenas: EscolhaDeCena[], regrasParciais: Partial<RegrasDeCorte> = {}): PropostaDeMontagem {
  const regras = { ...REGRAS_PADRAO, ...regrasParciais };
  const porMidia = new Map(analises.map((a) => [a.midia, a]));
  const resolver = (item: ItemDaEscolha) => {
    const id = typeof item === "string" ? item : item.frase;
    const [midia, frase] = id.includes(":") ? id.split(":") : [analises[0].midia, id];
    const a = porMidia.get(midia);
    if (!a) throw Error(`Mídia ${midia} não foi analisada.`);
    return { a, item: typeof item === "string" ? frase : { ...item, frase } };
  };

  // 1. cada cena vira trechos: frases seguidas da mesma mídia ficam juntas (a fala entre elas continua)
  const cenasMontadas: { nome: string; motivo?: string; trechos: Trecho[] }[] = [];
  const escolhidas = new Set<string>();
  for (const cena of cenas) {
    const trechos: Trecho[] = [];
    for (const bruto of cena.itens) {
      const { a, item } = resolver(bruto);
      const { de, ate, frase } = faixaDoItem(a, item, regras);
      escolhidas.add(`${a.midia}:${frase.id}`);
      const ultimo = trechos[trechos.length - 1];
      const seguida = ultimo && ultimo.midia === a.midia && Math.abs(de - ultimo.ate) < 0.35 + regras.respiro * 2
        && a.frases.findIndex((f) => f.id === ultimo.frases[ultimo.frases.length - 1]) + 1 === a.frases.findIndex((f) => f.id === frase.id);
      if (seguida) { ultimo.ate = ate; ultimo.frases.push(frase.id); }
      else trechos.push({ midia: a.midia, de, ate, frases: [frase.id] });
    }
    cenasMontadas.push({ nome: cena.nome, motivo: cena.motivo, trechos: trechos.flatMap((t) => semPausas(porMidia.get(t.midia)!, t, regras)) });
  }

  // 2. a operação de montar, com zoom na tela
  const montar: PropostaDeMontagem["montar"] = { tipo: "montar", cenas: cenasMontadas.map((c) => ({
    nome: c.nome, ...(c.motivo ? { motivo: c.motivo } : {}),
    pedacos: c.trechos.map((t) => ({ midia: t.midia, de: t.de, ate: t.ate,
      // zoom de tela só quando o trecho é quase todo tela (um rosto com zoom de tela fica cortado)
      ...(ehTela(porMidia.get(t.midia)!, t.de, t.ate, 0.8) ? { enquadramento: regras.enquadramento_tela } : {}) })),
  })) };
  const pedacos = montar.cenas.flatMap((c) => c.pedacos);
  const duracao = r2(pedacos.reduce((s, p) => s + p.ate - p.de, 0));

  // 3. tela de apoio onde a câmera mexe durante a fala
  const apoios: ApoioSugerido[] = [];
  for (const a of analises) {
    const usados = pedacos.filter((p) => p.midia === a.midia);
    const livres = telaLivre(a, usados);
    for (const faixa of trechosACobrir(a, regras)) {
      pedacos.forEach((p, i) => {
        if (p.midia !== a.midia) return;
        const de = Math.max(p.de, faixa.de), ate = Math.min(p.ate, faixa.ate);
        if (ate - de < regras.apoio_minimo) return;
        const precisa = ate - de;
        const fonte = livres.find((l) => l.ate - l.de >= precisa);
        if (!fonte) return;
        apoios.push({ pedaco: i, deslocamento: r2(de - p.de), midia: a.midia, de: r2(fonte.de), ate: r2(fonte.de + precisa),
          motivo: planoEm(a, faixa.de)?.tipo === "sem_rosto" && planoEm(a, faixa.de - 0.3)?.tipo === "rosto"
            ? "a câmera sai do rosto e gira" : "a câmera está se mexendo" });
        fonte.de = r2(fonte.de + precisa); // não reusa o mesmo trecho de tela
      });
    }
  }

  // 4. o que ficou de fora e as regras
  const fora: PropostaDeMontagem["fora"] = [];
  const perguntas: string[] = [];
  const avisos: string[] = [];
  const conferir: string[] = [];
  const nomes = regras.agentes.map(limpa).filter(Boolean);
  for (const a of analises) {
    const sus = suspeitasDeErro(a);
    for (const f of a.frases) {
      if (escolhidas.has(`${a.midia}:${f.id}`)) continue;
      const comeco = limpa(f.texto).split(" ")[0];
      const pedido = nomes.includes(comeco);
      fora.push({ midia: a.midia, frase: f.id, texto: f.texto,
        motivo: f.repetida_de ? `repetição de ${f.repetida_de}` : sus.get(f.id) ?? (pedido ? "pedido a agente" : "não escolhida") });
      if (pedido) perguntas.push(`O pedido ao ${regras.agentes[nomes.indexOf(comeco)]} ("${f.texto}") ficou de fora. Pode cortar?`);
    }
  }
  const textoFinal = limpa(cenasMontadas.flatMap((c) => c.trechos).map((t) => {
    const a = porMidia.get(t.midia)!;
    return a.palavras.filter((w) => w.de >= t.de - 0.05 && (w.de + w.ate) / 2 < t.ate).map((w) => w.texto).join(" ");
  }).join(" "));
  for (const protegido of regras.nao_pode_sair) {
    if (!textoFinal.includes(limpa(protegido))) avisos.push(`O briefing pede que "${protegido}" não saia, e ficou de fora.`);
  }
  for (const id of escolhidas) {
    const [midia, fid] = id.split(":");
    const rep = porMidia.get(midia)!.frases.find((f) => f.id === fid)?.repetida_de;
    if (rep && escolhidas.has(`${midia}:${rep}`)) avisos.push(`As frases ${fid} e ${rep} são o mesmo take repetido e as duas entraram.`);
  }
  for (const a of analises) {
    const sus = suspeitasDeErro(a);
    a.frases.forEach((f, i) => {
      if (!escolhidas.has(`${a.midia}:${f.id}`)) return;
      const motivo = sus.get(f.id);
      if (motivo) avisos.push(`A frase ${f.id} ("${f.texto}") parece erro de gravação: ${motivo}. Confira com acao ver antes de manter.`);
      // palavra esticada no meio da frase (05/10): o Whisper engoliu algo ali (repetição, tosse, tropeço) — caso
      // "produtividade individual" dito duas vezes com pigarro, com o "é" seguinte marcado em 3 s
      for (let k = f.palavras[0]; k < f.palavras[1]; k++) {
        const w = a.palavras[k], dur = w.ate - w.de;
        if (dur > 1.8 && dur > 4 * duracaoMaxima(w.texto))
          avisos.push(`Na frase ${f.id}, a palavra "${w.texto}" ocupa ${dur.toFixed(1)} s (${w.de.toFixed(1)}–${w.ate.toFixed(1)} s da mídia ${a.midia}): a transcrição provavelmente pulou algo ali (repetição, tosse, tropeço). Chame acao retranscrever com midia ${a.midia}, de ${Math.max(0, w.de - 1.5).toFixed(1)} e ate ${(w.ate + 1).toFixed(1)}, veja as palavras novas e corte a parte ruim com apagar_fala.`);
      }
      // começa no meio de uma ideia: a anterior termina em vírgula, encosta nesta e ficou de fora.
      // Pode ser de propósito ("pessoal,", nome da vendedora): é só para conferir, não segura o cartão.
      const ant = a.frases[i - 1];
      if (ant && /,\s*$/.test(ant.texto) && f.de - ant.ate < 1.2 && !escolhidas.has(`${a.midia}:${ant.id}`) && !ant.repetida_de && !sus.has(ant.id))
        conferir.push(`${f.id} ("${f.texto}") vem logo depois de ${ant.id} ("${ant.texto}"), que ficou de fora: a ideia fica completa sem ela?`);
    });
  }
  if (regras.duracao_maxima && duracao > regras.duracao_maxima) avisos.push(`A montagem tem ${duracao} s; o briefing pede até ${regras.duracao_maxima} s.`);

  return { montar, apoios, fora, perguntas, avisos, conferir, duracao };
}

/** Aplica a proposta num projeto: monta e põe as telas de apoio (todos os passos ficam no histórico). */
export function aplicarProposta(projeto: Projeto, proposta: PropostaDeMontagem, autor: string, agora?: string): Projeto {
  let p = aplicar(projeto, proposta.montar, autor, agora).projeto;
  const ids = p.conteudo.pedacos.map((x) => x.id);
  for (const s of proposta.apoios) {
    p = aplicar(p, { tipo: "por_apoio", ancora: ids[s.pedaco], deslocamento: s.deslocamento, midia: s.midia, de: s.de, ate: s.ate,
      enquadramento: REGRAS_PADRAO.enquadramento_tela, motivo: s.motivo }, autor, agora).projeto;
  }
  return p;
}
