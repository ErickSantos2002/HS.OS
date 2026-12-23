/* Efeitos sonoros (06/10, referência da Kaw Bicalho): clique, digitação, obturador, woosh, riser, impacto, pop e
   notificação. Os sons são sintetizados pelo próprio dn.estudio (ffmpeg, aevalsrc): sem banco de terceiros, sem
   licença a conferir, iguais em toda máquina. O serviço gera o arquivo uma vez (biblioteca/efeitos/<id>.m4a) e
   liga no projeto como mídia de áudio; na linha do tempo eles são sons comuns (faixa Narração), que se movem,
   mudam de volume e se apagam como qualquer som.

   sonsAutomaticos: onde a edição pede som — texto que entra, virada com transição, impacto, chamada final. */
import type { LinhaDoTempo } from "./linha-do-tempo";
import { SONS_DA_BIBLIOTECA } from "./sons-biblioteca";
import { marcasDoQuadro, paradasDoOdometro, parametrosEfetivos, subidasDasBarras, temposDaLista } from "./efeitos";

export type CategoriaDeSom = "clique" | "pop" | "notificacao" | "erro" | "transicao" | "impacto" | "digital";
export const CATEGORIAS_DE_SOM: { id: CategoriaDeSom; nome: string }[] = [
  { id: "clique", nome: "Cliques" }, { id: "pop", nome: "Pops" }, { id: "notificacao", nome: "Avisos" }, { id: "transicao", nome: "Transições" },
  { id: "impacto", nome: "Impactos" }, { id: "digital", nome: "Digitais" }, { id: "erro", nome: "Erro" },
];

export interface SomDeEfeito {
  id: string; nome: string; descricao: string; duracao: number;
  categoria: CategoriaDeSom;
  /** sintetizado: expressão do aevalsrc (entre aspas no filtro) e o tratamento depois */
  expressao?: string; filtro?: string;
  /** gravado (biblioteca, 07/10): o arquivo em vps/estudio-video/sons e de onde veio */
  arquivo?: string; fonte?: string;
  /** volume padrão quando entra (a fala fica em 1) */
  volume: number;
}

const SINTETIZADOS: Record<string, SomDeEfeito> = {
  clique: { id: "clique", categoria: "clique", nome: "Clique", descricao: "Clique curto de interface: algo aparece na tela, um item da lista.", duracao: 0.08, volume: 0.5,
    expressao: "0.9*exp(-t*700)*sin(2*PI*2600*t)+0.3*exp(-t*1500)*(random(0)*2-1)", filtro: "highpass=f=800" },
  digitacao: { id: "digitacao", categoria: "digital", nome: "Digitação", descricao: "Teclado digitando por um segundo: quando um texto é digitado na tela.", duracao: 1.2, volume: 0.45,
    expressao: "0.9*exp(-mod(t,0.13)*380)*(0.7+0.3*sin(t*23))*((random(0)*2-1)*0.7+0.4*sin(2*PI*1500*t))", filtro: "highpass=f=500,lowpass=f=7500" },
  obturador: { id: "obturador", categoria: "clique", nome: "Obturador", descricao: "Clique de câmera fotográfica: corte rápido, foto que entra.", duracao: 0.25, volume: 0.5,
    expressao: "0.9*(random(0)*2-1)*(exp(-t*70)+gte(t,0.085)*exp(-(t-0.085)*90))", filtro: "highpass=f=1200,lowpass=f=9000" },
  woosh: { id: "woosh", categoria: "transicao", nome: "Woosh", descricao: "Passagem de ar: transição, palavra ou cena que atravessa a tela.", duracao: 0.6, volume: 0.35,
    // 07/10: o de antes (ruído largo em 900 Hz) soava como papel rasgando; agora ar grave e macio, sem o chiado agudo
    expressao: "(random(0)*2-1)*pow(sin(PI*t/0.6),2)", filtro: "highpass=f=180,lowpass=f=1100,lowpass=f=1100,lowpass=f=1600,volume=3" },
  riser: { id: "riser", categoria: "transicao", nome: "Riser", descricao: "Tensão que sobe antes de algo importante (termina onde a revelação entra).", duracao: 1.6, volume: 0.4,
    expressao: "0.35*sin(2*PI*(180*t+260*t*t))*pow(t/1.6,1.5)+0.25*(random(0)*2-1)*pow(t/1.6,2.5)", filtro: "highpass=f=120,afade=t=out:st=1.5:d=0.1" },
  impacto: { id: "impacto", categoria: "impacto", nome: "Impacto", descricao: "Batida grave: revelação, número, zoom seco, palavra gigante que bate.", duracao: 1.3, volume: 0.6,
    expressao: "0.95*sin(2*PI*52*t)*exp(-t*4.5)+0.5*(random(0)*2-1)*exp(-t*28)", filtro: "lowpass=f=1400" },
  pop: { id: "pop", categoria: "pop", nome: "Pop", descricao: "Estalo leve: título, selo ou bolha que salta na tela.", duracao: 0.18, volume: 0.45,
    expressao: "0.8*sin(2*PI*(900*t-2600*t*t))*exp(-t*22)", filtro: "highpass=f=200" },
  notificacao: { id: "notificacao", categoria: "notificacao", nome: "Notificação", descricao: "Plim de mensagem: chamada final, bolha de conversa, conquista.", duracao: 0.9, volume: 0.4,
    expressao: "0.45*sin(2*PI*1318*t)*exp(-t*5)+0.3*sin(2*PI*1976*t)*exp(-t*7)*gte(t,0.08)", filtro: "highpass=f=300" },
};

/** Todos os efeitos sonoros: os sintetizados pelo dn.estudio e os gravados da biblioteca. */
export const SONS_DE_EFEITO: Record<string, SomDeEfeito> = { ...SINTETIZADOS, ...Object.fromEntries(SONS_DA_BIBLIOTECA.map((x) => [x.id, x])) };

/** Argumentos do ffmpeg que geram o som sintetizado (o serviço roda uma vez e guarda). */
export function argumentosDoSom(s: SomDeEfeito, saida: string): string[] {
  if (!s.expressao) throw Error(`o som ${s.id} é gravado (arquivo ${s.arquivo}), não sintetizado`);
  return ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `aevalsrc='${s.expressao}':s=48000:d=${s.duracao}`,
    "-af", `${s.filtro},aformat=channel_layouts=stereo`, "-c:a", "aac", "-b:a", "160k", saida];
}

/** Que som cada efeito pede quando entra (os que não estão aqui entram calados). */
const SOM_DO_EFEITO: Record<string, string> = {
  holofote: "batida-abafada", apagao: "soco", "parede-palavras": "woosh", "tela-de-fundo": "woosh", "parede-capas": "pop", "comentario-resposta": "digitacao", "parede-manchetes": "soco", "celular-3d": "woosh",
  odometro: "tique", grafico: "pluck", "pilha-cartoes": "madeira", plaquinhas: "pop", "etiqueta-corpo": "pop", "cartoes-ligados": "pop",
  // passo 4 (16/10): os do passo 1 e os de imagem parada também falam
  clone: "pop", orbita: "woosh", "moldura-rompida": "woosh", "adesivo-congelado": "obturador", congelar: "obturador", "antes-depois": "interruptor", aproximacao: "riser",
  "titulo-abertura": "pop", "nome-cargo": "woosh", numero: "impacto", pergunta: "pop", checklist: "clique", cta: "notificacao",
  "imagem-por-cima": "pop", "caixa-pergunta": "pop", "cartao-agente": "pop", "agente-responde": "notificacao", "icone-desenha": "clique",
  "letreiro-mascara": "woosh", "letreiro-espacado": "woosh", "palavra-gigante": "woosh", "telas-flutuantes": "woosh",
  "zoom-impacto": "impacto", "zoom-seco": "impacto", flash: "obturador", moldura: "woosh", cartao: "obturador", "moldura-cartoes": "woosh",
  "tela-dividida": "woosh", "demo-e-pessoa": "woosh", video: "pop", motion: "woosh",
};

/** Cenas animadas: o som pela cena (as outras entram com woosh). */
const SOM_DA_CENA: Record<string, string> = { colagem: "obturador", colagem_fundo: "nenhum", cromada: "impacto", ficha: "clique", comente: "notificacao", conversa: "pop", topico: "pop", frase: "pop", numero: "impacto", rodape: "woosh", episodio: "woosh" };

const itensDe = (v: unknown, max: number) => (Array.isArray(v) ? v.map(String) : String(v ?? "").split("|")).map((x) => x.trim()).filter(Boolean).slice(0, max);

/** Cena animada (29/10, etapa 2 do motion de marca): o som em cada movimento. A cena declara os dela em
    `parametros.sons` ([{em, som, forca?}], segundos desde o início da cena) e as peças de cinema falam sozinhas: o
    golpe bate um impacto na hora da batida e o mergulho passa um woosh no meio da entrada. Sem nada disso, null
    (só a entrada, como sempre). */
const ARG = String.raw`[^,()]+(?:\([^()]*\))?`;
const GOLPE = new RegExp(String.raw`mov\.golpe\(\s*${ARG}\s*,\s*${ARG}\s*,\s*t\s*,\s*([\d.]+)`, "g");
const MERGULHO = new RegExp(String.raw`mov\.mergulho\(\s*${ARG}\s*,\s*${ARG}\s*,\s*t\s*,\s*([\d.]+)\s*,\s*([\d.]+)`, "g");
/** Pontos de troca de uma cena animada (29/10, conferência): o golpe bate em `em` e o mergulho termina em
    `inicio + dur` (a cena seguinte já tem que estar inteira). Segundos desde o início da cena. */
export function trocasDaCena(codigo: string): { dt: number; motivo: string }[] {
  const out: { dt: number; motivo: string }[] = [];
  for (const m of codigo.matchAll(GOLPE)) out.push({ dt: Number(m[1]), motivo: "golpe" });
  for (const m of codigo.matchAll(MERGULHO)) out.push({ dt: Number(m[1]) + Number(m[2]), motivo: "mergulho" });
  return out.filter((x) => Number.isFinite(x.dt)).sort((a, b) => a.dt - b.dt);
}

export function sonsDaCena(pr: Record<string, unknown>, som: string): { som: string; dt: number; motivo: string; forca?: number }[] | null {
  const out: { som: string; dt: number; motivo: string; forca?: number }[] = [];
  for (const x of (Array.isArray(pr.sons) ? pr.sons : []).slice(0, 40) as { em?: unknown; som?: unknown; forca?: unknown }[]) {
    const em = Number(x?.em), s = String(x?.som ?? ""), f = Number(x?.forca);
    if (Number.isFinite(em) && em >= 0 && SONS_DE_EFEITO[s]) out.push({ som: s, dt: em, motivo: "movimento da cena", ...(f > 0 ? { forca: Math.min(1.5, f) } : {}) });
  }
  const codigo = String(pr.codigo ?? "");
  for (const m of codigo.matchAll(GOLPE)) out.push({ som: "impacto", dt: Number(m[1]), motivo: "golpe" });
  for (const m of codigo.matchAll(MERGULHO)) out.push({ som: "woosh", dt: Math.max(0, Number(m[1]) + Number(m[2]) * 0.55 - SONS_DE_EFEITO.woosh.duracao / 2), motivo: "mergulho" });
  if (!out.length) return null;
  if (!out.some((x) => x.dt < 0.25)) out.push({ som, dt: 0, motivo: "entrada da cena" });
  return out.sort((x, y) => x.dt - y.dt);
}

/** Som dentro do efeito (passo 4, 16/10): um por item, por dígito, por cartão, na hora em que a coisa acontece na
    tela (segundos desde o início do efeito). `som` = o do efeito (o que a pessoa ou o estilo escolheu); null = só a
    entrada, como sempre. As contas de tempo são as mesmas do desenho (efeitos.ts). */
function batidasDoEfeito(receita: string, pr: Record<string, unknown>, som: string, dur: number): { som: string; dt: number; motivo: string; forca?: number }[] | null {
  const cada = (marcas: number[], s: string, nome: string, ajuste = 0) => marcas.map((m, i) => ({ som: s, dt: m + ajuste, motivo: `${nome} ${i + 1}` }));
  switch (receita) {
    case "checklist": { const n = itensDe(pr.itens, 5).length; return cada(temposDaLista(pr, n), som, "item da lista"); }
    // moldura + quadro (21/11): o som de cada item na mesma hora do desenho (efeitos.ts: montarQuadroDeExplicacao)
    case "moldura-cartoes": { const n = itensDe(pr.itens, 5).length; return n ? cada(marcasDoQuadro(pr, n, dur), som, "item do quadro", -0.15) : null; }
    case "pilha-cartoes": { const n = itensDe(pr.cartoes, 5).length; return cada(temposDaLista(pr, n), som, "cartão"); }
    case "plaquinhas": { const n = itensDe(pr.rotulos, 4).length; return cada(temposDaLista(pr, n), som, "plaquinha", -0.1); }
    case "cartoes-ligados": { const n = itensDe(pr.cartoes, 4).length; return cada(temposDaLista(pr, n), som, "cartão ligado", -0.2); }
    case "parede-palavras": {
      const n = itensDe(pr.palavras, 6).length, t = temposDaLista(pr, n);
      return [{ som, dt: 0, motivo: "parede entra" }, ...t.slice(1).map((m, i) => ({ som: "batida-leve", dt: m, motivo: `palavra ${i + 2}` }))];
    }
    case "celular-3d": {
      const n = itensDe(pr.toques, 6).length;
      return [{ som, dt: 0, motivo: "celular entra" }, ...cada(temposDaLista(pr, n), "mouse", "toque")];
    }
    case "parede-manchetes": { const n = itensDe(pr.manchetes, 6).length; return Array.from({ length: n }, (_, i) => ({ som: i ? "batida-leve" : som, dt: 0.1 + i * 0.22, motivo: `manchete ${i + 1}` })); }
    case "odometro": {
      // cada dígito que para dá um tique; o último bate grave
      const ps = paradasDoOdometro(pr);
      return ps.map((t, i) => (i === ps.length - 1 ? { som: "batida-abafada", dt: t, motivo: "número fecha" } : { som, dt: t, motivo: `dígito ${i + 1}`, forca: 0.8 }));
    }
    case "grafico": {
      if (pr.tipo === "linha") return [{ som: "subida", dt: 0.35, motivo: "linha sobe" }, { som: "batida-leve", dt: 1.65, motivo: "linha chega" }];
      const n = itensDe(pr.barras, 7).length, sb = subidasDasBarras(n);
      return sb.map((t, k) => (k === n - 1 ? { som: "batida-leve", dt: t + 0.7, motivo: "última barra" } : { som, dt: t, motivo: `barra ${k + 1}`, forca: 0.8 }));
    }
    case "comentario-resposta": {
      const fim = 0.3 + String(pr.comentario || "ROCK").trim().length * 0.07;
      return [{ som, dt: 0.3, motivo: "comentário digitado" }, { som: "pop", dt: fim + 0.05, motivo: "coração" }, { som: "notificacao", dt: fim + 0.4, motivo: "resposta chega" }];
    }
    case "clone": { const n = Math.max(1, Math.min(4, Math.round(Number(pr.copias) || 2))); return Array.from({ length: n }, (_, j) => ({ som, dt: j * 0.2, motivo: `cópia ${j + 1}` })); }
    // aproximação: a tensão sobe e termina quando a câmera chega (só com tempo para isso)
    case "aproximacao": return dur >= 2 ? [{ som, dt: dur - SONS_DE_EFEITO[som]?.duracao, motivo: "câmera chega", forca: 0.7 }] : [];
    case "motion": return sonsDaCena(pr, som);
    default: return null;
  }
}

/** O que o dn.estudio ouviu do vídeo (passo 4, 16/10; o serviço mede, a prévia não tem): a voz em volta de cada
    instante e as batidas da música. Sem isso, os sons entram no volume de sempre. */
export interface Ouvido {
  /** volume da voz (dB RMS) em volta do segundo t do vídeo final; null = sem medida ali */
  voz(t: number): number | null;
  /** a voz típica do vídeo (mediana de quando há fala); null = não deu para medir */
  vozTipica: number | null;
  /** a música já bate forte perto do segundo t */
  batida(t: number): boolean;
}

/** Volume do som na medida da voz daquele instante, em decibéis: fala mais baixa que a típica abaixa o som junto
    (até −6 dB), fala mais forte sobe um pouco (até +2 dB), e na pausa o som fica 3 dB abaixo (sozinho ele aparece
    mais). A altura geral da voz o motor já acerta (medidaDaVoz); aqui é só a variação ao longo do vídeo. */
export function volumeNaVoz(base: number, t: number, ouvido?: Ouvido): number {
  if (!ouvido || ouvido.vozTipica === null) return base;
  const v = ouvido.voz(t);
  if (v === null) return base;
  const db = v < ouvido.vozTipica - 15 ? -3 : Math.max(-6, Math.min(2, v - ouvido.vozTipica));
  return Math.round(base * 10 ** (db / 20) * 1000) / 1000;
}

export interface SomAutomatico { som: string; t: number; volume: number; motivo: string }

/** Onde a edição pede som: entrada dos efeitos (e, dentro deles, cada item, dígito, cartão), viradas com transição.
    Com o `ouvido` (passo 4): o volume segue a voz daquele instante e o impacto que cairia em cima de uma batida da
    música sai (a música já marca ali). Um som por instante: do mesmo efeito, a 0,08 s do anterior; de efeitos
    diferentes, a 0,3 s. */
export function sonsAutomaticos(linha: LinhaDoTempo, ouvido?: Ouvido): SomAutomatico[] {
  const lista: (SomAutomatico & { grupo: string })[] = [];
  const por = (som: string, t: number, motivo: string, grupo: string, forca = 1) => {
    const s = SONS_DE_EFEITO[som];
    if (!s || t < 0.05) return;
    if (ouvido?.batida(t) && s.categoria === "impacto") return; // a música já bate aqui
    lista.push({ som, t, volume: volumeNaVoz(s.volume * forca, t, ouvido), motivo, grupo });
  };
  for (const e of linha.efeitos) {
    const pr = (e.parametros ?? {}) as Record<string, unknown>;
    const modelo = e.receita === "motion" ? String(pr.modelo ?? "") : "";
    // o efeito pode pedir o som dele (estilo de edição: "nenhum" = entra calado)
    if (pr.som === "nenhum") continue;
    const som = (typeof pr.som === "string" && SONS_DE_EFEITO[pr.som] ? pr.som : undefined) ?? SOM_DA_CENA[modelo] ?? SOM_DO_EFEITO[e.receita];
    if (!som || !SONS_DE_EFEITO[som] || e.inicio < 0.05) continue; // "nenhum" (ou som que não existe) = calado
    // o que o efeito mostra de verdade: campo vazio fica com o padrão da receita (senão o odômetro sem valor escrito
    // contava 1 dígito e a pilha sem cartões escritos ficava calada)
    const batidas = batidasDoEfeito(e.receita, parametrosEfetivos(e.receita, pr) as Record<string, unknown>, som, e.fim - e.inicio);
    if (!batidas) { por(som, e.inicio, `entrada do efeito ${e.receita}`, e.id); continue; }
    for (const b of batidas) if (e.inicio + b.dt < e.fim) por(b.som, e.inicio + b.dt, `${b.motivo} (${e.receita})`, e.id, b.forca);
  }
  for (const p of linha.pedacos) {
    const tipo = p.transicao?.tipo;
    if (!tipo || tipo === "corte" || p.inicio < 0.05) continue;
    // o woosh centra na passagem: a parte mais forte dele (o meio) cai em cima do corte (15/10; antes 0,2 s fixo)
    por("woosh", Math.max(0.05, p.inicio - SONS_DE_EFEITO.woosh.duracao / 2), `transição ${tipo}`, `passagem:${p.id}`);
  }
  // troca por mergulho (29/10): o woosh do mergulho já marca a passagem; a entrada da cena seguinte, colada nele
  // (até 0,8 s depois), fica calada — senão tocavam dois woosh embolados em cada troca
  const wooshs = lista.filter((x) => x.som === "woosh");
  const calados = new Set(lista.filter((x) => x.som === "woosh" && /^entrada d/.test(x.motivo)
    && wooshs.some((y) => y !== x && y.grupo !== x.grupo && x.t - y.t >= 0 && x.t - y.t <= 0.8)));
  if (calados.size) for (let i = lista.length - 1; i >= 0; i--) if (calados.has(lista[i])) lista.splice(i, 1);
  lista.sort((a, b) => a.t - b.t);
  const out: SomAutomatico[] = [];
  let ultimo: (SomAutomatico & { grupo: string }) | null = null;
  for (const x of lista) {
    if (ultimo && x.t - ultimo.t < (x.grupo === ultimo.grupo ? 0.08 : 0.3)) continue;
    out.push({ som: x.som, t: Math.round(x.t * 1000) / 1000, volume: x.volume, motivo: x.motivo });
    ultimo = x;
  }
  return out;
}
