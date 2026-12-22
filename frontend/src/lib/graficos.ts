/*
 * Gráficos na bolha do chat — o contrato e a montagem.
 *
 * O agente manda DADO em JSON num bloco ```chart; o HS.OS desenha com o
 * ECharts. Nada do que o agente escreve executa no navegador de quem lê — por
 * isso gráfico aparece na conversa, e artefato HTML fica atrás de um clique.
 *
 * Este arquivo é puro (sem DOM, sem ECharts em runtime): normaliza o JSON
 * tolerante que o LLM manda e monta a `option` do ECharts a partir de um tema
 * de cores já resolvidas. Testa-se sem navegador. Quem desenha é o
 * `EChart` (chunk carregado tarde) dentro do `ChartBlock`.
 *
 * Contrato (tolerante de propósito — o LLM varia entre pt e en):
 *   comum:      { "tipo": ..., "titulo": "...", "prefixo": "R$", "sufixo": "%" }
 *   cartesiano: barra | barra-horizontal | empilhada | linha | area
 *               { "dados": [{ "nome": "Jan", "valor": 120 }], "series": [...]? }
 *   pizza/rosca { "dados": [{ "nome": "A", "valor": 10 }] }
 *   funil       { "etapas": [{ "nome": "Leads", "valor": 1000 }] }
 *   gauge       { "valor": 78, "min": 0, "max": 100, "meta": 90, "rotulo": "Meta do mês" }
 *   radar       { "dimensoes": ["A","B"], "series": [{ "nome": "Atual", "valores": [3,4] }] }
 *   treemap     { "dados": [{ "nome": "Comercial", "valor": 500, "filhos": [...] }] }
 *   heatmap     { "x": ["Seg","Ter"], "y": ["9h","10h"], "valores": [[1,2],[3,4]] }
 *   sankey      { "nos": ["Meta","Site"], "links": [{ "origem": "Meta", "destino": "Site", "valor": 800 }] }
 *   dispersao   { "dados": [{ "x": 5, "y": 1200, "rotulo": "Empresa A", "grupo": "SP" }] }
 *   organograma { "raiz": { "nome": "CEO", "cargo": "...", "tipo": "humano|agente", "filhos": [...] } }
 *
 * Cor e fonte NUNCA vêm do agente: vêm do design system, por tema. É a regra
 * que mantém o padrão visual inteiro nas mãos do HS.OS.
 */

import type { EChartsOption } from "echarts";

// Os formatters do ECharts recebem parâmetros tipados de forma ampla (valor
// pode ser número, data, objeto…). O dado aqui é nosso e conhecido: tipo
// folgado só nesses callbacks, para não espalhar casts pelo arquivo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Params = any;

export type TipoDeGrafico =
  | "barra" | "barra-horizontal" | "empilhada" | "linha" | "area"
  | "pizza" | "rosca" | "funil" | "gauge" | "radar" | "treemap"
  | "heatmap" | "sankey" | "dispersao" | "organograma";

export interface Formato { prefixo?: string; sufixo?: string }
export interface Serie {
  chave: string;
  nome: string;
  /** Tipo desta série quando difere do gráfico (barra de receita com linha de meta por cima). */
  tipo?: "barra" | "linha" | "area";
  /** "direita" = segundo eixo Y (receita em R$ e conversão em % no mesmo gráfico). */
  eixo?: "esquerda" | "direita";
  /** Formato próprio (uma série em R$, outra em %). Sem ele, vale o do gráfico. */
  formato?: Formato;
}
export interface Anotacao { x: string; texto: string; serie?: string }
export interface Meta { valor: number; rotulo?: string }
export interface No { nome: string; valor?: number; filhos?: No[] }
export interface Pessoa { nome: string; cargo?: string; tipo: "humano" | "agente"; filhos: Pessoa[] }
export interface Ponto { x: number; y: number; rotulo?: string; tamanho?: number }

/** Insight de IA como componente (recipe §7): 1 conclusão + 1 implicação, ação opcional. */
export interface Insight { rotulo?: string; conclusao: string; implicacao?: string; agente?: string; acao?: string }
interface Base { titulo?: string; formato: Formato; /** Subtítulo de leitura: o que mudou, não repete o título. */ leitura?: string; insight?: Insight }
export type GraficoNormalizado =
  | (Base & {
      tipo: "barra" | "barra-horizontal" | "empilhada" | "linha" | "area" | "pizza" | "rosca";
      eixo: string; dados: Array<Record<string, unknown>>; series: Serie[];
      /** Contrato amplo (fase 3): estrutura sim, identidade visual não. */
      meta?: Meta; anotacoes?: Anotacao[]; limites?: { min?: number; max?: number }; percentual?: boolean;
    })
  | (Base & { tipo: "funil"; etapas: Array<{ nome: string; valor: number }> })
  | (Base & { tipo: "gauge"; valor: number; min: number; max: number; meta?: number; rotulo?: string })
  | (Base & { tipo: "radar"; dimensoes: string[]; series: Array<{ nome: string; valores: number[] }> })
  | (Base & { tipo: "treemap"; nos: No[] })
  | (Base & { tipo: "heatmap"; x: string[]; y: string[]; valores: number[][] })
  | (Base & { tipo: "sankey"; nos: string[]; links: Array<{ origem: string; destino: string; valor: number }> })
  | (Base & { tipo: "dispersao"; series: Array<{ nome: string; pontos: Ponto[] }>; eixoX?: string; eixoY?: string })
  | (Base & { tipo: "organograma"; raiz: Pessoa });

/** Nomes que o LLM usa para cada tipo. Tudo minúsculo, sem acento, sem espaço extra. */
const TIPOS: Record<string, TipoDeGrafico> = {
  barra: "barra", barras: "barra", bar: "barra", bars: "barra", column: "barra", columns: "barra", coluna: "barra", colunas: "barra",
  "barra-horizontal": "barra-horizontal", "barra horizontal": "barra-horizontal", "barras horizontais": "barra-horizontal", horizontal: "barra-horizontal", barh: "barra-horizontal", hbar: "barra-horizontal", "bar-horizontal": "barra-horizontal",
  empilhada: "empilhada", empilhado: "empilhada", empilhadas: "empilhada", "barra empilhada": "empilhada", stacked: "empilhada", stack: "empilhada", "stacked-bar": "empilhada",
  "empilhada-100": "empilhada", "empilhada 100": "empilhada", "empilhada-percentual": "empilhada", "100%": "empilhada", "stacked-100": "empilhada", "percent-stacked": "empilhada",
  linha: "linha", linhas: "linha", line: "linha", lines: "linha",
  area: "area", areas: "area",
  pizza: "pizza", pie: "pizza",
  rosca: "rosca", donut: "rosca", doughnut: "rosca", anel: "rosca", ring: "rosca",
  funil: "funil", funnel: "funil",
  gauge: "gauge", velocimetro: "gauge", medidor: "gauge", meta: "gauge", progresso: "gauge",
  radar: "radar", aranha: "radar", spider: "radar",
  treemap: "treemap", "mapa de arvore": "treemap", "tree-map": "treemap",
  heatmap: "heatmap", "mapa de calor": "heatmap", calor: "heatmap", "heat-map": "heatmap",
  sankey: "sankey", fluxo: "sankey", flow: "sankey",
  dispersao: "dispersao", scatter: "dispersao", bolhas: "dispersao", bubble: "dispersao", bubbles: "dispersao", pontos: "dispersao",
  organograma: "organograma", orgchart: "organograma", "org-chart": "organograma", "org chart": "organograma", arvore: "organograma", tree: "organograma", hierarquia: "organograma", organogram: "organograma",
};

/** Lista para a documentação e para o detector de bloco sem linguagem. */
export const NOMES_DE_TIPO = Object.keys(TIPOS);

function primeiro<T>(...valores: Array<T | undefined | null>): T | undefined {
  for (const v of valores) if (v !== undefined && v !== null) return v as T;
  return undefined;
}
const ehNumero = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const texto = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
function numero(v: unknown): number | undefined {
  if (ehNumero(v)) return v;
  if (typeof v === "string") { const n = Number(v.replace(/\./g, "").replace(",", ".")); if (Number.isFinite(n)) return n; }
  return undefined;
}
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function normalizarInsight(bruto: unknown): Insight | undefined {
  if (typeof bruto === "string") return bruto.trim() ? { conclusao: bruto.trim() } : undefined;
  if (!ehObjeto(bruto)) return undefined;
  const conclusao = texto(primeiro(bruto.conclusao, bruto.texto, bruto.text, bruto.titulo, bruto.title, bruto.mensagem));
  if (!conclusao) return undefined;
  return {
    conclusao,
    rotulo: texto(primeiro(bruto.rotulo, bruto.label, bruto.nivel, bruto.tipo)),
    implicacao: texto(primeiro(bruto.implicacao, bruto.detalhe, bruto.porque, bruto.descricao, bruto.subtitulo)),
    agente: texto(primeiro(bruto.agente, bruto.agent)),
    acao: texto(primeiro(bruto.acao, bruto.action, bruto.link)),
  };
}

export function tipoDeGrafico(bruto: unknown): TipoDeGrafico | null {
  if (typeof bruto !== "string") return null;
  return TIPOS[semAcento(bruto)] ?? null;
}

/**
 * O formato do Chart.js (`labels` + `datasets`, soltos ou dentro de `data`) no
 * nosso (`dados` + `series`). Quem o usa é o Guardi, que não recebe o contrato
 * dos gráficos e escreve o que o modelo conhece. Fora dele, devolve como veio.
 */
function doChartJs(obj: Record<string, unknown>): Record<string, unknown> {
  const fonte = ehObjeto(obj.data) ? obj.data : obj;
  const { labels, datasets } = fonte;
  if (!Array.isArray(labels) || !Array.isArray(datasets)) return obj;
  const conjuntos = datasets.filter(ehObjeto).filter((d) => Array.isArray(d.data));
  return {
    ...obj, data: undefined, eixo: "rotulo",
    dados: labels.map((rotulo, i) => ({
      rotulo: String(rotulo),
      ...Object.fromEntries(conjuntos.map((d, n) => [`s${n}`, (d.data as unknown[])[i] ?? null])),
    })),
    series: conjuntos.map((d, n) => ({ chave: `s${n}`, nome: texto(d.label) ?? "Valor", tipo: d.type })),
  };
}

/**
 * Devolve null quando não dá para desenhar. Quem chama trata null como "mostra
 * o código", nunca como erro na cara do usuário — no streaming o JSON está
 * incompleto quase o tempo todo.
 */
export function normalizarGrafico(bruto: string): GraficoNormalizado | null {
  let obj: unknown;
  try { obj = JSON.parse(bruto); } catch { return null; }
  if (!ehObjeto(obj)) return null;
  obj = doChartJs(obj);
  if (!ehObjeto(obj)) return null;

  const tipo = tipoDeGrafico(primeiro(obj.tipo, obj.type)) ?? "barra";
  const base: Base = {
    titulo: texto(primeiro(obj.titulo, obj.title)),
    formato: { prefixo: texto(primeiro(obj.prefixo, obj.prefix, obj.moeda)), sufixo: texto(primeiro(obj.sufixo, obj.suffix, obj.unidade, obj.unit)) },
    leitura: texto(primeiro(obj.leitura, obj.subtitulo, obj.subtitle, obj.descricao, obj.resumo)),
    insight: normalizarInsight(primeiro(obj.insight, obj.insightIA, obj.insight_ia)),
  };

  switch (tipo) {
    case "funil": return funil(obj, base);
    case "gauge": return gauge(obj, base);
    case "radar": return radar(obj, base);
    case "treemap": return treemap(obj, base);
    case "heatmap": return heatmap(obj, base);
    case "sankey": return sankey(obj, base);
    case "dispersao": return dispersao(obj, base);
    case "organograma": return organograma(obj, base);
    default: return cartesiano(obj, base, tipo);
  }
}

function linhas(obj: Record<string, unknown>): Array<Record<string, unknown>> | null {
  const brutos = primeiro<unknown>(obj.dados, obj.data, obj.linhas, obj.rows, obj.itens, obj.items, obj.valores, obj.values);
  if (!Array.isArray(brutos) || brutos.length === 0) return null;
  const dados = brutos.filter(ehObjeto);
  return dados.length ? dados : null;
}

function cartesiano(obj: Record<string, unknown>, base: Base, tipo: "barra" | "barra-horizontal" | "empilhada" | "linha" | "area" | "pizza" | "rosca"): GraficoNormalizado | null {
  let dados = linhas(obj); if (!dados) return null;
  const primeiraLinha = dados[0];
  const chaves = Object.keys(primeiraLinha);

  // Eixo: o campo declarado, ou a primeira chave que não é número.
  const eixoDeclarado = primeiro(obj.eixo, obj.eixoX, obj.xKey, obj.x, obj.categoria);
  const eixo =
    (typeof eixoDeclarado === "string" && chaves.includes(eixoDeclarado) ? eixoDeclarado : null) ??
    chaves.find((k) => !ehNumero(primeiraLinha[k])) ?? chaves[0];

  // Séries: as declaradas, ou toda chave numérica que não seja o eixo.
  const seriesBrutas = primeiro<unknown>(obj.series, obj.serie);
  let series: Serie[] = [];
  if (Array.isArray(seriesBrutas)) {
    series = seriesBrutas.map((sb): Serie | null => {
      if (typeof sb === "string") return { chave: sb, nome: sb };
      if (ehObjeto(sb)) {
        const chave = primeiro(sb.chave, sb.key, sb.dataKey, sb.campo);
        if (typeof chave !== "string") return null;
        const nome = primeiro(sb.nome, sb.name, sb.label);
        // Tipo por série: só barra/linha/área fazem sentido misturados.
        const t = tipoDeGrafico(primeiro(sb.tipo, sb.type));
        const tipoS = t === "barra" || t === "linha" || t === "area" ? t : undefined;
        const e = semAcento(String(primeiro(sb.eixo, sb.eixoY, sb.axis, sb.yAxis) ?? ""));
        const prefixo = texto(primeiro(sb.prefixo, sb.prefix, sb.moeda)), sufixo = texto(primeiro(sb.sufixo, sb.suffix, sb.unidade, sb.unit));
        return {
          chave, nome: typeof nome === "string" ? nome : chave, tipo: tipoS,
          eixo: /direit|right|y2|secund|2/.test(e) ? "direita" : undefined,
          formato: prefixo || sufixo ? { prefixo, sufixo } : undefined,
        };
      }
      return null;
    }).filter((x): x is Serie => !!x && chaves.includes(x.chave));
  }
  if (series.length === 0) series = chaves.filter((k) => k !== eixo && ehNumero(primeiraLinha[k])).map((k) => ({ chave: k, nome: k }));
  if (series.length === 0) return null;

  // Ordenação e limite (pela primeira série): "top 10", "do maior para o menor".
  const ordem = semAcento(String(primeiro(obj.ordenar, obj.ordem, obj.sort, obj.order) ?? ""));
  if (/desc|decresc|maior/.test(ordem)) dados = [...dados].sort((x, y) => (numero(y[series[0].chave]) ?? 0) - (numero(x[series[0].chave]) ?? 0));
  else if (/asc|cresc|menor/.test(ordem)) dados = [...dados].sort((x, y) => (numero(x[series[0].chave]) ?? 0) - (numero(y[series[0].chave]) ?? 0));
  const limite = numero(primeiro(obj.limite, obj.limit, obj.top, obj.maximoDeItens));
  if (limite && limite > 0 && dados.length > limite) dados = dados.slice(0, Math.floor(limite));

  // Linha de meta / referência.
  const metaBruta = primeiro<unknown>(obj.meta, obj.goal, obj.target, obj.referencia, obj.linhaDeMeta);
  const meta: Meta | undefined = ehObjeto(metaBruta)
    ? (() => { const v = numero(primeiro(metaBruta.valor, metaBruta.value)); return v === undefined ? undefined : { valor: v, rotulo: texto(primeiro(metaBruta.rotulo, metaBruta.label, metaBruta.nome)) }; })()
    : numero(metaBruta) !== undefined ? { valor: numero(metaBruta)! } : undefined;

  // Anotações: "campanha começou aqui" num ponto.
  const anotacoesBrutas = primeiro<unknown>(obj.anotacoes, obj.annotations, obj.marcas, obj.marcadores, obj.notas);
  const anotacoes = Array.isArray(anotacoesBrutas)
    ? anotacoesBrutas.map((an): Anotacao | null => {
        if (!ehObjeto(an)) return null;
        const x = texto(primeiro(an.x, an.em, an.categoria, an.ponto, an.data)), textoAn = texto(primeiro(an.texto, an.text, an.rotulo, an.label, an.nome));
        return x && textoAn ? { x, texto: textoAn, serie: texto(primeiro(an.serie, an.series)) } : null;
      }).filter((an): an is Anotacao => !!an)
    : [];

  const min = numero(primeiro(obj.min, obj.minimo, obj.eixoMin)), max = numero(primeiro(obj.max, obj.maximo, obj.eixoMax));
  const tipoBruto = semAcento(String(primeiro(obj.tipo, obj.type) ?? ""));
  const percentual = tipo === "empilhada" && (/100|percent/.test(tipoBruto) || primeiro(obj.percentual, obj.percent) === true);

  return {
    ...base, tipo, eixo, dados, series,
    meta, anotacoes: anotacoes.length ? anotacoes : undefined,
    limites: min !== undefined || max !== undefined ? { min, max } : undefined,
    percentual: percentual || undefined,
  };
}

function paresNomeValor(brutos: unknown): Array<{ nome: string; valor: number }> {
  if (!Array.isArray(brutos)) return [];
  return brutos.map((e) => {
    if (!ehObjeto(e)) return null;
    const nome = texto(primeiro(e.nome, e.name, e.etapa, e.stage, e.label, e.rotulo));
    const valor = numero(primeiro(e.valor, e.value, e.total, e.quantidade, e.count));
    return nome && valor !== undefined ? { nome, valor } : null;
  }).filter((e): e is { nome: string; valor: number } => !!e);
}

function funil(obj: Record<string, unknown>, base: Base): GraficoNormalizado | null {
  const etapas = paresNomeValor(primeiro(obj.etapas, obj.stages, obj.steps, obj.dados, obj.data, obj.itens));
  return etapas.length >= 2 ? { ...base, tipo: "funil", etapas } : null;
}

function gauge(obj: Record<string, unknown>, base: Base): GraficoNormalizado | null {
  const valor = numero(primeiro(obj.valor, obj.value, obj.atual, obj.current));
  if (valor === undefined) return null;
  const min = numero(primeiro(obj.min, obj.minimo)) ?? 0;
  const meta = numero(primeiro(obj.meta, obj.goal, obj.target, obj.objetivo));
  const max = numero(primeiro(obj.max, obj.maximo)) ?? Math.max(100, valor, meta ?? 0);
  return { ...base, tipo: "gauge", valor, min, max, meta, rotulo: texto(primeiro(obj.rotulo, obj.label, obj.nome, obj.name)) };
}

function radar(obj: Record<string, unknown>, base: Base): GraficoNormalizado | null {
  const dimsBrutas = primeiro<unknown>(obj.dimensoes, obj.dimensions, obj.indicadores, obj.indicators, obj.eixos, obj.axes);
  const seriesBrutas = primeiro<unknown>(obj.series, obj.serie);
  if (Array.isArray(dimsBrutas) && Array.isArray(seriesBrutas)) {
    const dimensoes = dimsBrutas.map((d) => (ehObjeto(d) ? texto(primeiro(d.nome, d.name)) : texto(d))).filter((d): d is string => !!d);
    const series = seriesBrutas.map((s): { nome: string; valores: number[] } | null => {
      if (!ehObjeto(s)) return null;
      const nome = texto(primeiro(s.nome, s.name, s.label)) ?? "";
      const valores = (Array.isArray(s.valores) ? s.valores : Array.isArray(s.values) ? s.values : Array.isArray(s.value) ? s.value : Array.isArray(s.dados) ? s.dados : [])
        .map((v: unknown) => numero(v) ?? 0);
      return valores.length ? { nome, valores } : null;
    }).filter((s): s is { nome: string; valores: number[] } => !!s);
    return dimensoes.length >= 3 && series.length ? { ...base, tipo: "radar", dimensoes, series } : null;
  }
  // Forma de tabela: cada linha é uma série, cada coluna numérica uma dimensão.
  const dados = linhas(obj); if (!dados) return null;
  const chaves = Object.keys(dados[0]);
  const chaveNome = chaves.find((k) => !ehNumero(dados[0][k]));
  const dimensoes = chaves.filter((k) => k !== chaveNome && ehNumero(dados[0][k]));
  if (dimensoes.length < 3) return null;
  const series = dados.map((d, i) => ({ nome: chaveNome ? String(d[chaveNome]) : `Série ${i + 1}`, valores: dimensoes.map((k) => numero(d[k]) ?? 0) }));
  return { ...base, tipo: "radar", dimensoes, series };
}

function nosDeTreemap(brutos: unknown, profundidade = 0): No[] {
  if (!Array.isArray(brutos) || profundidade > 6) return [];
  return brutos.map((n): No | null => {
    if (!ehObjeto(n)) return null;
    const nome = texto(primeiro(n.nome, n.name, n.label)); if (!nome) return null;
    const filhos = nosDeTreemap(primeiro(n.filhos, n.children, n.itens), profundidade + 1);
    const valor = numero(primeiro(n.valor, n.value, n.total));
    if (valor === undefined && !filhos.length) return null;
    return { nome, valor, filhos: filhos.length ? filhos : undefined };
  }).filter((n): n is No => !!n);
}
function treemap(obj: Record<string, unknown>, base: Base): GraficoNormalizado | null {
  const nos = nosDeTreemap(primeiro(obj.dados, obj.data, obj.itens, obj.items, obj.nos, obj.nodes));
  return nos.length ? { ...base, tipo: "treemap", nos } : null;
}

function heatmap(obj: Record<string, unknown>, base: Base): GraficoNormalizado | null {
  const xs = primeiro<unknown>(obj.x, obj.colunas, obj.columns, obj.eixoX);
  const ys = primeiro<unknown>(obj.y, obj.linhas, obj.rows, obj.eixoY);
  const vs = primeiro<unknown>(obj.valores, obj.values, obj.matriz, obj.matrix, obj.dados, obj.data);
  if (Array.isArray(xs) && Array.isArray(ys) && Array.isArray(vs) && vs.every(Array.isArray)) {
    const x = xs.map(String), y = ys.map(String);
    const valores = (vs as unknown[][]).slice(0, y.length).map((linha) => x.map((_, i) => numero(linha[i]) ?? 0));
    return x.length && y.length && valores.length ? { ...base, tipo: "heatmap", x, y, valores } : null;
  }
  // Forma longa: [{ x, y, valor }]
  if (Array.isArray(vs)) {
    const celulas = vs.filter(ehObjeto).map((c) => ({ x: texto(primeiro(c.x, c.coluna)) ?? "", y: texto(primeiro(c.y, c.linha)) ?? "", v: numero(primeiro(c.valor, c.value)) ?? 0 })).filter((c) => c.x && c.y);
    if (!celulas.length) return null;
    const x = [...new Set(celulas.map((c) => c.x))], y = [...new Set(celulas.map((c) => c.y))];
    const valores = y.map((yy) => x.map((xx) => celulas.find((c) => c.x === xx && c.y === yy)?.v ?? 0));
    return { ...base, tipo: "heatmap", x, y, valores };
  }
  return null;
}

function sankey(obj: Record<string, unknown>, base: Base): GraficoNormalizado | null {
  const linksBrutos = primeiro<unknown>(obj.links, obj.ligacoes, obj.fluxos, obj.flows, obj.dados, obj.data);
  if (!Array.isArray(linksBrutos)) return null;
  const links = linksBrutos.map((l) => {
    if (!ehObjeto(l)) return null;
    const origem = texto(primeiro(l.origem, l.source, l.de, l.from)), destino = texto(primeiro(l.destino, l.target, l.para, l.to));
    const valor = numero(primeiro(l.valor, l.value, l.quantidade));
    return origem && destino && valor !== undefined && origem !== destino ? { origem, destino, valor } : null;
  }).filter((l): l is { origem: string; destino: string; valor: number } => !!l);
  if (!links.length) return null;
  const declarados = primeiro<unknown>(obj.nos, obj.nodes);
  const nomes = Array.isArray(declarados) ? declarados.map((n) => (ehObjeto(n) ? texto(primeiro(n.nome, n.name)) : texto(n))).filter((n): n is string => !!n) : [];
  const nos = [...new Set([...nomes, ...links.flatMap((l) => [l.origem, l.destino])])];
  return { ...base, tipo: "sankey", nos, links };
}

function dispersao(obj: Record<string, unknown>, base: Base): GraficoNormalizado | null {
  const dados = linhas(obj); if (!dados) return null;
  const pontos = dados.map((d): (Ponto & { grupo?: string }) | null => {
    const x = numero(primeiro(d.x, d.eixoX)), y = numero(primeiro(d.y, d.eixoY));
    if (x === undefined || y === undefined) return null;
    return { x, y, rotulo: texto(primeiro(d.rotulo, d.label, d.nome, d.name)), tamanho: numero(primeiro(d.tamanho, d.size, d.z)), grupo: texto(primeiro(d.grupo, d.group, d.serie, d.categoria)) };
  }).filter((p): p is Ponto & { grupo?: string } => !!p);
  if (!pontos.length) return null;
  const grupos = [...new Set(pontos.map((p) => p.grupo ?? ""))];
  const series = grupos.map((g) => ({ nome: g, pontos: pontos.filter((p) => (p.grupo ?? "") === g).map(({ x, y, rotulo, tamanho }) => ({ x, y, rotulo, tamanho })) }));
  return { ...base, tipo: "dispersao", series, eixoX: texto(primeiro(obj.eixoX, obj.xLabel, obj.rotuloX)), eixoY: texto(primeiro(obj.eixoY, obj.yLabel, obj.rotuloY)) };
}

function pessoa(bruto: unknown, profundidade = 0): Pessoa | null {
  if (!ehObjeto(bruto) || profundidade > 8) return null;
  const nome = texto(primeiro(bruto.nome, bruto.name, bruto.titulo)); if (!nome) return null;
  const t = semAcento(String(primeiro(bruto.tipo, bruto.type, bruto.kind) ?? ""));
  const tipo: Pessoa["tipo"] = /agente|agent|ia\b|ai\b|bot/.test(t) ? "agente" : "humano";
  const filhosBrutos = primeiro<unknown>(bruto.filhos, bruto.children, bruto.equipe, bruto.time, bruto.reports, bruto.subordinados);
  const filhos = Array.isArray(filhosBrutos) ? filhosBrutos.map((f) => pessoa(f, profundidade + 1)).filter((f): f is Pessoa => !!f) : [];
  return { nome, cargo: texto(primeiro(bruto.cargo, bruto.papel, bruto.funcao, bruto.role, bruto.title)), tipo, filhos };
}
function organograma(obj: Record<string, unknown>, base: Base): GraficoNormalizado | null {
  const raiz = pessoa(primeiro(obj.raiz, obj.root, obj.dados, obj.data, obj.arvore, obj.tree));
  return raiz ? { ...base, tipo: "organograma", raiz } : null;
}

// ── montagem da opção ──────────────────────────────────────────────────────

/** Cores já resolvidas (rgb/hex): o ECharts em SVG não entende `var(--x)`. */
export interface TemaDosGraficos {
  texto: string;
  textoSuave: string;
  borda: string;
  fundo: string;
  primaria: string;
  /** Agente de IA no organograma — o "mesmo time" com cor própria. */
  agente: string;
  /** Estados semânticos (manual Luxury Intelligence): ciano, gold, vermelho, cinza. */
  positivo: string;
  atencao: string;
  critico: string;
  neutro: string;
  /** Séries, nesta ordem: azul, violeta, ciano, magenta, gold, cinza. Nunca vermelho. */
  cores: string[];
  fonte: string;
  /** Modo Luxury Intelligence (tema escuro): gradiente, glow localizado, superfícies do recipe. */
  luxo: boolean;
  fundoPagina: string;
  superficie: string;
  superficieAlt: string;
  bordaPrimaria: string;
  bordaNeutra: string;
  brilhoPrimario: string;
  brilhoIA: string;
}

export function formatarValor(v: unknown, formato: Formato = {}): string {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return String(v ?? "");
  const abs = Math.abs(n);
  let corpo: string;
  // Abreviação do manual: "2,4 mi", "286 mil", "R$ 142". Abaixo de 10 mil o
  // número inteiro ainda cabe e é mais preciso ("1.892").
  if (abs >= 10_000) corpo = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(n);
  else corpo = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: Number.isInteger(n) ? 0 : abs < 10 ? 2 : 1 }).format(n);
  corpo = corpo.replace(/[\u202f\u00a0]/g, " "); // o Intl usa espaço estreito antes de "mil"/"mi"
  return `${formato.prefixo ? formato.prefixo + " " : ""}${corpo}${formato.sufixo ? (formato.sufixo.length > 1 ? " " : "") + formato.sufixo : ""}`;
}

/**
 * Escapa texto para HTML. O balão (tooltip) do ECharts com `formatter` próprio
 * vira innerHTML: nome de série, categoria, nome de item, prefixo/sufixo — tudo
 * vem do JSON do agente, que monta a partir de dado externo. Sem escape, um
 * nome como `<img src=x onerror=...>` roda na tela de quem abre (FD-01).
 * O `params.marker` é HTML do próprio ECharts e NÃO passa por aqui.
 */
const ENTIDADES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function esc(v: unknown): string {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ENTIDADES[c]);
}

export function comAlfa(cor: string, alfa: number): string {
  const m = cor.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (m) return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${alfa})`;
  const h = cor.match(/^#([0-9a-f]{6})$/i);
  if (h) { const n = parseInt(h[1], 16); return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alfa})`; }
  return cor;
}

/** Altura natural de cada tipo na bolha; a tela cheia usa mais. */
export function alturaDoGrafico(g: GraficoNormalizado): number {
  switch (g.tipo) {
    case "organograma": { const prof = (p: Pessoa): number => 1 + Math.max(0, ...p.filhos.map(prof)); return Math.max(200, 60 + 92 * prof(g.raiz)); }
    case "heatmap": return Math.max(200, 64 + 30 * g.y.length);
    case "treemap": case "sankey": case "dispersao": case "radar": return 280;
    case "funil": return Math.max(200, 40 + 40 * g.etapas.length);
    case "gauge": return 210;
    case "pizza": case "rosca": return 250;
    default: return 230;
  }
}

/**
 * Largura mínima do desenho, quando o tipo precisa de espaço horizontal que a
 * bolha do chat não tem: o organograma espalha as folhas pela largura (irmãos
 * se sobrepunham em 330px) e o mapa de calor precisa de célula legível. O
 * ChartBlock rola na horizontal quando a bolha é mais estreita que isto.
 */
export function larguraMinima(g: GraficoNormalizado): number | undefined {
  switch (g.tipo) {
    case "organograma": { const folhas = (p: Pessoa): number => (p.filhos.length ? p.filhos.reduce((n, f) => n + folhas(f), 0) : 1); return Math.max(300, 150 * folhas(g.raiz)); }
    case "heatmap": return Math.max(300, 60 + 52 * g.x.length);
    default: return undefined;
  }
}

export function montarOpcao(g: GraficoNormalizado, tema: TemaDosGraficos): EChartsOption {
  const f = g.formato;
  const val = (v: unknown) => formatarValor(v, f);
  /** Valor formatado para dentro de HTML do balão: prefixo/sufixo vêm do agente. */
  const valH = (v: unknown) => esc(val(v));
  // O `valueFormatter` abaixo é usado pelo balão padrão do ECharts, que já escapa
  // o que ele devolve — por isso ali fica `val`, não `valH` (evita escape duplo).
  const tooltip = {
    backgroundColor: tema.superficieAlt, borderColor: tema.bordaNeutra, borderWidth: 1,
    textStyle: { color: tema.texto, fontSize: 12, fontFamily: tema.fonte },
    valueFormatter: (v: unknown) => val(v),
    confine: true,
  };
  const legenda = { top: 0, left: "center", icon: "circle", itemWidth: 8, itemHeight: 8, itemGap: 18, textStyle: { color: tema.textoSuave, fontSize: 12, fontFamily: tema.fonte } };
  const rotulo = { show: true, color: tema.texto, fontSize: 11, fontFamily: tema.fonte };
  // Recipe §2/§4: grid e eixos em borda neutra de baixa opacidade; gradiente e glow só no modo luxo.
  const linhaDeGrade = { color: tema.bordaNeutra, width: 1 };
  const mistura = (a: string, b: string, t: number) => {
    const rgb = (c: string) => { const m = c.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/); if (m) return [+m[1], +m[2], +m[3]]; const h = c.match(/^#([0-9a-f]{6})$/i); if (h) { const n = parseInt(h[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; } return [61, 97, 255]; };
    const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b);
    return `rgb(${Math.round(r1 + (r2 - r1) * t)}, ${Math.round(g1 + (g2 - g1) * t)}, ${Math.round(b1 + (b2 - b1) * t)})`;
  };
  /** Glow na intensidade da referência (imagem de 07/09): só no modo luxo. */
  const brilho = (cor: string, alfa: number, blur: number) => (tema.luxo ? { shadowBlur: blur, shadowColor: comAlfa(cor, alfa) } : {});
  /** Barra azul com gradiente vertical azul→ciano muito sutil (recipe §4), só no luxo. */
  const corDaBarra = (cor: string, i: number) => (tema.luxo && i === 0
    ? { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: mistura(cor, tema.positivo, 0.22) }, { offset: 1, color: cor }] }
    : cor);
  const comum: EChartsOption = { color: tema.cores, animation: false, textStyle: { fontFamily: tema.fonte, color: tema.texto } };

  switch (g.tipo) {
    case "barra": case "barra-horizontal": case "empilhada": case "linha": case "area": {
      const horizontal = g.tipo === "barra-horizontal";
      const ehLinhaPadrao = g.tipo === "linha" || g.tipo === "area";
      const categorias = g.dados.map((d) => String(d[g.eixo] ?? ""));
      // Empilhada em 100%: cada categoria vira percentual do próprio total.
      const totais = g.percentual ? g.dados.map((d) => g.series.reduce((t, sr) => t + (numero(d[sr.chave]) ?? 0), 0)) : null;
      const valorDe = (d: Record<string, unknown>, sr: Serie, i: number): number | null => {
        const v = numero(d[sr.chave]); if (v === undefined) return null;
        return totais ? (totais[i] ? Math.round((v / totais[i]) * 1000) / 10 : 0) : v;
      };
      const fmtDe = (sr?: Serie): Formato => (g.percentual ? { sufixo: "%" } : sr?.formato ?? f);
      const fmtVal = (sr: Serie | undefined, v: unknown) => formatarValor(v, fmtDe(sr));
      const direita = !horizontal && g.series.some((sr) => sr.eixo === "direita");
      const fmtEixo = (lado: "esquerda" | "direita") => fmtDe(g.series.find((sr) => (sr.eixo === "direita") === (lado === "direita")));
      const eixoCategoria = { type: "category" as const, data: categorias, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: tema.textoSuave, fontSize: 11, fontFamily: tema.fonte, hideOverlap: true } };
      const eixoValor = (lado: "esquerda" | "direita") => ({
        type: "value" as const,
        min: g.limites?.min, max: g.percentual ? 100 : g.limites?.max,
        axisLabel: { color: tema.textoSuave, fontSize: 11, fontFamily: tema.fonte, formatter: (v: number) => formatarValor(v, fmtEixo(lado)) },
        splitLine: { show: lado === "esquerda", lineStyle: linhaDeGrade },
      });
      const marcas = (sr: Serie, idx: number) => {
        const eProprias = (g.anotacoes ?? []).filter((an) => (an.serie ? an.serie === sr.nome || an.serie === sr.chave : idx === 0));
        const valoresDaSerie = g.dados.map((d, i) => valorDe(d, sr, i) ?? 0);
        const maximo = Math.max(1, ...valoresDaSerie);
        // Recipe §4: evento em pill pequena CONECTADA ao ponto — um ponto no dado e
        // um traço fino até a pill, que fica na ponta do traço.
        const pontos = eProprias.map((an) => { const i = categorias.indexOf(an.x); const v = i >= 0 ? valoresDaSerie[i] : 0; return { an, i, v }; }).filter((x) => x.i >= 0);
        const markPoint = pontos.length ? {
          symbol: "circle", symbolSize: 9, itemStyle: { color: tema.primaria, borderColor: tema.superficie, borderWidth: 2, ...brilho(tema.primaria, 0.5, 16) },
          label: { show: false },
          data: pontos.map(({ an, v }) => (horizontal ? { name: an.texto, coord: [v, an.x] } : { name: an.texto, coord: [an.x, v] })),
        } : undefined;
        const pill = { show: true, position: horizontal ? "end" : "end", color: tema.texto, fontSize: 11, fontFamily: tema.fonte, backgroundColor: tema.superficieAlt, borderColor: tema.bordaPrimaria, borderWidth: 1, borderRadius: 10, padding: [4, 9], formatter: (p: Params) => p.name };
        const conectores = pontos.map(({ an, v }) => (horizontal
          ? [{ coord: [v, an.x] }, { coord: [Math.min(maximo * 1.2, v + maximo * 0.3), an.x], name: an.texto, label: pill }]
          : [{ coord: [an.x, v] }, { coord: [an.x, Math.min(maximo * 1.18, v + maximo * 0.3)], name: an.texto, label: pill }]));
        // Recipe §4: meta em branco/cinza a 40–60%, pontilhada, 1 px, secundária.
        const meta = idx === 0 && g.meta ? [{ ...(horizontal ? { xAxis: g.meta.valor } : { yAxis: g.meta.valor }), lineStyle: { type: "dotted", color: comAlfa(tema.texto, 0.5), width: 1 }, label: { show: true, position: "insideEndTop", color: tema.textoSuave, fontSize: 11, fontFamily: tema.fonte, formatter: () => g.meta!.rotulo ?? "meta" } }] : [];
        const markLine = meta.length || conectores.length ? {
          silent: true, symbol: "none", lineStyle: { color: comAlfa(tema.primaria, 0.55), width: 1, type: "solid" as const },
          label: { show: false },
          data: [...meta, ...conectores],
        } : undefined;
        return { markPoint, markLine };
      };
      const algumaLinha = g.series.some((sr) => (sr.tipo ?? (ehLinhaPadrao ? "linha" : "barra")) !== "barra");
      return {
        ...comum,
        grid: { left: 8, right: horizontal ? 40 : direita ? 8 : 16, top: g.series.length > 1 ? 34 : 24, bottom: 4, containLabel: true },
        legend: g.series.length > 1 ? legenda : undefined,
        tooltip: {
          ...tooltip, trigger: "axis",
          axisPointer: { type: algumaLinha ? "line" : "shadow", lineStyle: { color: tema.borda }, shadowStyle: { color: comAlfa(tema.texto, 0.06) } },
          // Formato por série: cada linha do tooltip usa o prefixo/sufixo da própria série.
          formatter: (ps: Params) => { const lista = Array.isArray(ps) ? ps : [ps]; const cab = lista[0]?.axisValueLabel ?? lista[0]?.name ?? ""; return [`<b>${esc(cab)}</b>`, ...lista.map((p: Params) => `${p.marker} ${esc(p.seriesName)}: <b>${esc(fmtVal(g.series[p.seriesIndex], p.value))}</b>`)].join("<br/>"); },
        },
        xAxis: horizontal ? eixoValor("esquerda") : eixoCategoria,
        yAxis: horizontal ? eixoCategoria : direita ? [eixoValor("esquerda"), eixoValor("direita")] : eixoValor("esquerda"),
        series: g.series.map((sr, idx) => {
          const tipoS = sr.tipo ?? (ehLinhaPadrao ? g.tipo : "barra");
          const linha = tipoS === "linha" || tipoS === "area";
          const empilha = g.tipo === "empilhada" && !linha;
          const valores = g.dados.map((d, i) => valorDe(d, sr, i));
          // Manual: em linha temporal, destaque início, fim e pontos de mudança;
          // não rotule cada ponto. Aqui: primeiro, último, máximo, mínimo e os
          // anotados ganham símbolo e valor; o resto fica limpo (tooltip cobre).
          const numericos = valores.map((v, i) => [v ?? Number.NaN, i] as const).filter(([v]) => Number.isFinite(v));
          const iMax = numericos.length ? numericos.reduce((m, c) => (c[0] > m[0] ? c : m))[1] : -1;
          const iMin = numericos.length ? numericos.reduce((m, c) => (c[0] < m[0] ? c : m))[1] : -1;
          const anotados = new Set((g.anotacoes ?? []).map((an) => categorias.indexOf(an.x)));
          const destaque = (i: number) => i === 0 || i === valores.length - 1 || i === iMax || i === iMin || anotados.has(i);
          const corSerie = tema.cores[idx % tema.cores.length];
          // Recipe §4/§5: pontos e glow só nos valores-chave; o resto da linha fica limpo.
          // Recipe: glow só em ponto ativo/chave, suave. A linha em si não brilha.
          const pontoChave = { borderColor: tema.superficie, borderWidth: 2, ...brilho(corSerie, 0.5, 16) };
          const dadosDaSerie = linha && valores.length > 3
            ? valores.map((v, i) => ({ value: v, symbolSize: destaque(i) ? 8 : 0, label: { show: destaque(i) }, itemStyle: destaque(i) ? pontoChave : undefined }))
            : linha ? valores.map((v) => ({ value: v, itemStyle: pontoChave })) : valores;
          return {
            name: sr.nome,
            type: linha ? "line" : "bar",
            yAxisIndex: direita && sr.eixo === "direita" ? 1 : 0,
            data: dadosDaSerie,
            smooth: linha ? 0.3 : undefined,
            showSymbol: true,
            symbol: "circle", symbolSize: 7,
            z: linha ? 3 : 2,
            lineStyle: linha ? { width: 2.5, ...(idx === 0 ? brilho(corSerie, 0.18, 10) : {}) } : undefined,
            areaStyle: tipoS === "area" ? { opacity: 0.08 } : undefined,
            stack: empilha ? "total" : undefined,
            barMaxWidth: 40,
            itemStyle: linha ? undefined : {
              borderRadius: empilha ? 0 : horizontal ? [0, 8, 8, 0] : [8, 8, 0, 0],
              color: empilha ? corSerie : corDaBarra(corSerie, idx),
              // Recipe §4: glow nas barras no máximo 8–16%, restrito à base/contorno.
              // Recipe §4: só a série principal, 8–16%, restrito à base; empilhada não brilha.
              ...(idx === 0 && !empilha ? brilho(corSerie, 0.14, 12) : {}), shadowOffsetY: tema.luxo && idx === 0 && !empilha ? 3 : 0,
            },
            // Rótulo de valor sempre (decisão de 19/08): número na tela, não só régua.
            label: { ...rotulo, position: empilha ? "inside" : horizontal ? "right" : "top", formatter: (p: Params) => (p.value === null || (p.value === 0 && empilha) ? "" : fmtVal(sr, p.value)) },
            labelLayout: { hideOverlap: true },
            emphasis: { focus: "series" },
            ...(marcas(sr, idx) as Params),
          };
        }),
      };
    }
    case "pizza": case "rosca": {
      const s = g.series[0];
      // Manual: donut com no máximo 5–6 fatias. Acima disso, as menores viram "Outros".
      // Recipe §6: no máximo 4–5 categorias (as menores viram "Outros"), ordem
      // azul → violeta → ciano → magenta, fatias separadas por 2–4 px do FUNDO,
      // rótulo fora com linha fina mostrando nome + % uma única vez, glow só na
      // fatia principal.
      let fatias: Array<{ name: string; value: number; itemStyle?: Record<string, unknown> }> = g.dados.map((d) => ({ name: String(d[g.eixo] ?? ""), value: numero(d[s.chave]) ?? 0 }));
      if (fatias.length > 5) {
        const ordenadas = [...fatias].sort((x, y) => y.value - x.value);
        const resto = ordenadas.slice(4).reduce((t, f) => t + f.value, 0);
        fatias = [...ordenadas.slice(0, 4), { name: "Outros", value: resto }];
      }
      const iPrincipal = fatias.reduce((m, f, i) => (f.value > fatias[m].value ? i : m), 0);
      // Recipe §6: highlight/glow apenas na fatia principal.
      if (tema.luxo && fatias[iPrincipal]) fatias[iPrincipal] = { ...fatias[iPrincipal], itemStyle: { ...brilho(tema.primaria, 0.28, 22) } };
      const jaEhPercentual = f.sufixo === "%";
      return {
        ...comum,
        tooltip: { ...tooltip, trigger: "item", formatter: (p: Params) => (jaEhPercentual ? `${esc(p.name)}: ${esc(p.percent)}%` : `${esc(p.name)}: ${valH(p.value)} (${esc(p.percent)}%)`) },
        series: [{
          type: "pie",
          radius: g.tipo === "rosca" ? ["48%", "76%"] : "76%",
          center: ["50%", "52%"],
          data: fatias,
          label: { ...rotulo, formatter: (p: Params) => (jaEhPercentual ? `${p.name}\n${p.percent}%` : `${p.name}\n${val(p.value)} · ${p.percent}%`), lineHeight: 15 },
          labelLine: { length: 16, length2: 12, lineStyle: { color: comAlfa(tema.textoSuave, 0.45), width: 1 } },
          itemStyle: { borderColor: tema.superficie, borderWidth: 3, borderRadius: 3 },
          avoidLabelOverlap: true,
          emphasis: { scale: false },
        }],
      };
    }
    case "funil": {
      const primeiro = g.etapas[0]?.valor || 1;
      return {
        ...comum,
        tooltip: { ...tooltip, trigger: "item", formatter: (p: Params) => `${esc(p.name)}: ${valH(p.value)} · ${Math.round((p.value / primeiro) * 100)}% do topo` },
        series: [{
          type: "funnel", sort: "descending", gap: 3, left: "6%", width: "88%", top: 6, bottom: 6, minSize: "12%",
          data: g.etapas.map((e) => ({ name: e.nome, value: e.valor })),
          label: { show: true, position: "inside", formatter: (p: Params) => `${p.name}  ${val(p.value)}`, color: "#fff", fontSize: 11, fontFamily: tema.fonte, fontWeight: 600 },
          itemStyle: { borderColor: tema.fundo, borderWidth: 2 },
          emphasis: { label: { fontSize: 12 } },
        }],
      };
    }
    case "gauge": {
      const meta = g.meta;
      const series: NonNullable<EChartsOption["series"]> = [{
        type: "gauge", min: g.min, max: g.max, startAngle: 205, endAngle: -25, radius: "100%", center: ["50%", "60%"],
        progress: { show: true, width: 14, roundCap: true, itemStyle: { color: tema.primaria, ...brilho(tema.primaria, 0.3, 16) } },
        axisLine: { roundCap: true, lineStyle: { width: 14, color: [[1, comAlfa(tema.texto, 0.08)]] } },
        axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, pointer: { show: false }, anchor: { show: false },
        title: { show: !!g.rotulo, offsetCenter: [0, "24%"], color: tema.textoSuave, fontSize: 11, fontFamily: tema.fonte },
        detail: { valueAnimation: false, offsetCenter: [0, "-10%"], fontSize: 28, fontWeight: 600, color: tema.texto, fontFamily: tema.fonte, formatter: (v: number) => val(v) },
        data: [{ value: g.valor, name: g.rotulo ?? "" }],
      }];
      if (meta !== undefined) {
        series.push({
          type: "gauge", min: g.min, max: g.max, startAngle: 205, endAngle: -25, radius: "100%", center: ["50%", "60%"],
          axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, detail: { show: false }, title: { show: false },
          pointer: { show: true, icon: "triangle", length: 10, width: 10, offsetCenter: [0, "-80%"], itemStyle: { color: tema.neutro } },
          data: [{ value: meta, name: "meta" }],
        });
      }
      return {
        ...comum,
        tooltip: { ...tooltip, trigger: "item", formatter: (p: Params) => (p.seriesIndex === 1 ? `Meta: ${valH(p.value)}` : valH(p.value)) },
        title: meta !== undefined ? { text: `meta ${val(meta)}`, left: "center", bottom: 0, textStyle: { fontSize: 11, fontWeight: 400, color: tema.textoSuave, fontFamily: tema.fonte } } : undefined,
        series,
      };
    }
    case "radar": {
      const maximo = Math.max(1, ...g.series.flatMap((s) => s.valores));
      const teto = Math.ceil(maximo * 1.1);
      return {
        ...comum,
        legend: g.series.length > 1 ? legenda : undefined,
        tooltip: { ...tooltip, trigger: "item" },
        radar: {
          indicator: g.dimensoes.map((d) => ({ name: d, max: teto })),
          radius: "62%", center: ["50%", g.series.length > 1 ? "56%" : "52%"],
          axisName: { color: tema.textoSuave, fontSize: 10, fontFamily: tema.fonte },
          splitLine: { lineStyle: { color: tema.borda } }, splitArea: { show: false }, axisLine: { lineStyle: { color: tema.borda } },
        },
        series: [{
          type: "radar",
          data: g.series.map((s) => ({ name: s.nome, value: s.valores })),
          symbolSize: 5, lineStyle: { width: 2.5 }, areaStyle: { opacity: 0.16 },
          label: { ...rotulo, fontSize: 9, formatter: (p: Params) => val(p.value) },
        }],
      };
    }
    case "treemap": {
      const mapear = (n: No): Record<string, unknown> => ({ name: n.nome, value: n.valor, children: n.filhos?.map(mapear) });
      return {
        ...comum,
        tooltip: { ...tooltip, trigger: "item" },
        series: [{
          type: "treemap", roam: false, nodeClick: false, breadcrumb: { show: false }, left: 0, right: 0, top: 0, bottom: 0,
          data: g.nos.map(mapear),
          label: { show: true, formatter: (p: Params) => `${p.name}\n${val(p.value)}`, fontSize: 11, fontFamily: tema.fonte, color: "#fff", lineHeight: 15 },
          upperLabel: { show: true, height: 20, color: "#fff", fontSize: 10, fontFamily: tema.fonte, formatter: (p: Params) => (p.name ? `${p.name} · ${val(p.value)}` : "") },
          itemStyle: { borderColor: tema.fundo, borderWidth: 2, gapWidth: 2 },
          levels: [{ itemStyle: { borderWidth: 0, gapWidth: 3 }, color: tema.cores }, { colorSaturation: [0.35, 0.6], itemStyle: { borderColorSaturation: 0.5 } }],
        }],
      };
    }
    case "heatmap": {
      const todos = g.valores.flat();
      return {
        ...comum,
        tooltip: { ...tooltip, trigger: "item", formatter: (p: Params) => `${esc(g.y[p.value[1]])} · ${esc(g.x[p.value[0]])}: ${valH(p.value[2])}` },
        grid: { left: 8, right: 8, top: 8, bottom: 40, containLabel: true },
        xAxis: { type: "category", data: g.x, splitArea: { show: false }, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: tema.textoSuave, fontSize: 10, fontFamily: tema.fonte } },
        yAxis: { type: "category", data: g.y, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: tema.textoSuave, fontSize: 10, fontFamily: tema.fonte } },
        visualMap: { min: Math.min(...todos), max: Math.max(...todos), calculable: false, orient: "horizontal", left: "center", bottom: 0, itemHeight: 90, itemWidth: 10, inRange: { color: [comAlfa(tema.primaria, 0.12), tema.primaria] }, textStyle: { color: tema.textoSuave, fontSize: 10, fontFamily: tema.fonte }, formatter: (v: number) => val(v) },
        series: [{
          type: "heatmap",
          data: g.valores.flatMap((linha, yi) => linha.map((v, xi) => [xi, yi, v])),
          label: { ...rotulo, formatter: (p: Params) => val(p.value[2]) },
          itemStyle: { borderColor: tema.fundo, borderWidth: 2, borderRadius: 3 },
        }],
      };
    }
    case "sankey": {
      return {
        ...comum,
        tooltip: { ...tooltip, trigger: "item", formatter: (p: Params) => (p.dataType === "edge" ? `${esc(p.data.source)} → ${esc(p.data.target)}: ${valH(p.value)}` : `${esc(p.name)}: ${valH(p.value)}`) },
        series: [{
          type: "sankey", left: 8, right: 100, top: 8, bottom: 8, nodeWidth: 14, nodeGap: 12, draggable: false,
          emphasis: { focus: "adjacency" },
          data: g.nos.map((n) => ({ name: n })),
          links: g.links.map((l) => ({ source: l.origem, target: l.destino, value: l.valor })),
          lineStyle: { color: "gradient", opacity: 0.35, curveness: 0.5 },
          label: { ...rotulo, formatter: (p: Params) => `${p.name}  ${val(p.value)}` },
          itemStyle: { borderWidth: 0 },
        }],
      };
    }
    case "dispersao": {
      const tamanhos = g.series.flatMap((s) => s.pontos.map((p) => p.tamanho ?? 0));
      const maxT = Math.max(0, ...tamanhos);
      const eixo = (nome?: string, vertical = false) => ({ type: "value" as const, name: nome, nameLocation: vertical ? "end" as const : "middle" as const, nameGap: vertical ? 14 : 24, nameTextStyle: { color: tema.textoSuave, fontSize: 10, fontFamily: tema.fonte }, axisLabel: { color: tema.textoSuave, fontSize: 10, fontFamily: tema.fonte, formatter: (v: number) => val(v) }, splitLine: { lineStyle: linhaDeGrade }, axisLine: { show: false }, axisTick: { show: false }, scale: true });
      return {
        ...comum,
        legend: g.series.length > 1 ? legenda : undefined,
        tooltip: { ...tooltip, trigger: "item", formatter: (p: Params) => `${esc(p.data[3] || p.seriesName)}<br/>${esc(g.eixoX ?? "x")}: ${valH(p.data[0])} · ${esc(g.eixoY ?? "y")}: ${valH(p.data[1])}` },
        grid: { left: 8, right: 16, top: g.series.length > 1 ? 40 : g.eixoY ? 30 : 16, bottom: g.eixoX ? 30 : 8, containLabel: true },
        xAxis: eixo(g.eixoX),
        yAxis: eixo(g.eixoY, true),
        series: g.series.map((s) => ({
          type: "scatter", name: s.nome,
          data: s.pontos.map((p) => [p.x, p.y, p.tamanho ?? 0, p.rotulo ?? ""]),
          symbolSize: (d: Params) => (maxT > 0 && d[2] ? 8 + 28 * Math.sqrt(d[2] / maxT) : 10),
          itemStyle: { opacity: 0.85 },
          label: { ...rotulo, position: "top", formatter: (p: Params) => p.data[3] },
          labelLayout: { hideOverlap: true },
        })),
      };
    }
    case "organograma": {
      const mapear = (p: Pessoa): Record<string, unknown> => ({
        name: p.nome, value: p.cargo ?? "", tipo: p.tipo,
        // Brand OS §8.2: agente é presença com significado — só o agente ganha halo suave.
        itemStyle: { color: p.tipo === "agente" ? tema.agente : tema.primaria, borderWidth: 0, ...(p.tipo === "agente" ? brilho(tema.agente, 0.3, 16) : {}) },
        children: p.filhos.map(mapear),
      });
      return {
        ...comum,
        tooltip: { ...tooltip, trigger: "item", formatter: (p: Params) => `${esc(p.name)}${p.value ? " · " + esc(p.value) : ""}<br/><span style="opacity:.7">${p.data.tipo === "agente" ? "agente de IA" : "humano"}</span>` },
        series: [{
          type: "tree", orient: "TB", layout: "orthogonal", edgeShape: "polyline", edgeForkPosition: "50%",
          top: 24, bottom: 30, left: 8, right: 8,
          symbol: "roundRect", symbolSize: [108, 38],
          expandAndCollapse: false, initialTreeDepth: -1, roam: false,
          lineStyle: { color: tema.borda, width: 1.5, curveness: 0 },
          label: {
            position: "inside", align: "center", verticalAlign: "middle", width: 100, overflow: "truncate",
            formatter: (p: Params) => (p.value ? `{n|${p.name}}\n{c|${p.value}}` : `{n|${p.name}}`),
            rich: { n: { fontSize: 10, fontWeight: 600, color: "#fff", fontFamily: tema.fonte, lineHeight: 14 }, c: { fontSize: 9, color: "rgba(255,255,255,0.82)", fontFamily: tema.fonte, lineHeight: 12 } },
          },
          leaves: { label: { position: "inside", align: "center", verticalAlign: "middle" } },
          data: [mapear(g.raiz)],
        }],
      };
    }
  }
}
