/*
 * Blocos visuais que NÃO são gráfico — fase 2 dos artefatos (06/09/2026).
 *
 * Mesmo caminho do gráfico: o agente manda DADO em JSON (bloco ```chart, ou
 * data-grafico) e o `tipo` decide. Aqui ficam
 * os seis componentes que todo dashboard tem e cada agente montava do seu jeito:
 *
 *   kpis           { "itens": [{ "rotulo": "Receita", "valor": 152300, "prefixo": "R$", "variacao": 12, "nota": "vs mês anterior" }] }
 *   comparacao     { "a": "Antes", "b": "Depois", "itens": [{ "metrica": "CPA", "a": 45, "b": 38, "melhor": "menor", "prefixo": "R$" }] }
 *   progresso      { "itens": [{ "nome": "Diagnóstico", "concluido": 100 }, { "nome": "Implementação", "concluido": 40, "nota": "3 de 8" }] }
 *   linha-do-tempo { "eventos": [{ "data": "Semana 1", "titulo": "Onboarding", "descricao": "...", "estado": "feito|atual|futuro" }] }
 *   callout        { "nivel": "info|sucesso|alerta|erro|destaque", "titulo": "...", "texto": "..." }
 *   agenda         { "eventos": [{ "data": "2026-09-10", "hora": "14:00", "titulo": "...", "descricao": "..." }] }
 *
 * Puro: normaliza e só. Quem desenha é `Blocos.tsx` (React com estilo embutido,
 * para servir o chat e o HTML do artefato com o mesmo código).
 */

export type TipoDeBloco = "kpis" | "comparacao" | "progresso" | "linha-do-tempo" | "callout" | "agenda";

export interface Kpi { rotulo: string; valor: number | string; prefixo?: string; sufixo?: string; variacao?: number; nota?: string; /** "menor" quando cair é bom (CPA, churn). */ melhor?: "maior" | "menor" }
export interface ItemDeComparacao { metrica: string; a: number | string; b: number | string; prefixo?: string; sufixo?: string; melhor?: "a" | "b" | "maior" | "menor" | "nenhum" }
export interface ItemDeProgresso { nome: string; concluido: number; nota?: string }
export interface Evento { data: string; hora?: string; titulo: string; descricao?: string; estado?: "feito" | "atual" | "futuro" }
export type NivelDeCallout = "info" | "sucesso" | "alerta" | "erro" | "destaque";

interface Base { titulo?: string }
export type BlocoNormalizado =
  | (Base & { tipo: "kpis"; itens: Kpi[] })
  | (Base & { tipo: "comparacao"; a: string; b: string; itens: ItemDeComparacao[] })
  | (Base & { tipo: "progresso"; itens: ItemDeProgresso[] })
  | (Base & { tipo: "linha-do-tempo"; eventos: Evento[] })
  | (Base & { tipo: "callout"; nivel: NivelDeCallout; texto: string })
  | (Base & { tipo: "agenda"; eventos: Evento[] });

const TIPOS: Record<string, TipoDeBloco> = {
  kpis: "kpis", kpi: "kpis", "kpi-grid": "kpis", "kpi grid": "kpis", indicadores: "kpis", metricas: "kpis", metrics: "kpis", scorecard: "kpis", numeros: "kpis", cards: "kpis",
  comparacao: "comparacao", comparison: "comparacao", compare: "comparacao", "a vs b": "comparacao", versus: "comparacao", "antes-depois": "comparacao", "antes e depois": "comparacao",
  progresso: "progresso", progress: "progresso", andamento: "progresso", execucao: "progresso", checklist: "progresso", plano: "progresso",
  "linha-do-tempo": "linha-do-tempo", "linha do tempo": "linha-do-tempo", timeline: "linha-do-tempo", cronologia: "linha-do-tempo", jornada: "linha-do-tempo", historico: "linha-do-tempo",
  callout: "callout", aviso: "callout", alerta: "callout", destaque: "callout", nota: "callout", note: "callout", insight: "callout",
  agenda: "agenda", calendario: "agenda", calendar: "agenda", eventos: "agenda", compromissos: "agenda", schedule: "agenda",
};

export const NOMES_DE_BLOCO = Object.keys(TIPOS);

function primeiro<T>(...valores: Array<T | undefined | null>): T | undefined {
  for (const v of valores) if (v !== undefined && v !== null) return v as T;
  return undefined;
}
const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const texto = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined);
// Texto só vira número quando É um número (com moeda/percentual opcional):
// "2 + 3 agentes" fica texto, "R$ 1.200,50" e "40%" viram número.
const PARECE_NUMERO = /^\s*(?:R\$|US\$|€|\$)?\s*-?\d{1,3}(?:\.\d{3})*(?:,\d+)?\s*%?\s*$|^\s*-?\d+(?:\.\d+)?\s*%?\s*$/;
function numero(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && PARECE_NUMERO.test(v)) {
    const limpo = v.replace(/[^\d,.-]/g, "");
    const n = Number(/,\d+$/.test(limpo) ? limpo.replace(/\./g, "").replace(",", ".") : limpo.replace(/,/g, ""));
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function tipoDeBloco(bruto: unknown): TipoDeBloco | null {
  if (typeof bruto !== "string") return null;
  return TIPOS[semAcento(bruto)] ?? null;
}

export function normalizarBloco(bruto: string): BlocoNormalizado | null {
  let obj: unknown;
  try { obj = JSON.parse(bruto); } catch { return null; }
  if (!ehObjeto(obj)) return null;
  const tipo = tipoDeBloco(primeiro(obj.tipo, obj.type));
  if (!tipo) return null;
  const titulo = texto(primeiro(obj.titulo, obj.title));
  const lista = (...chaves: unknown[]): unknown[] => { const l = primeiro<unknown>(...chaves); return Array.isArray(l) ? l : []; };

  switch (tipo) {
    case "kpis": {
      const itens = lista(obj.itens, obj.items, obj.kpis, obj.dados, obj.data, obj.indicadores).map((k): Kpi | null => {
        if (!ehObjeto(k)) return null;
        const rotulo = texto(primeiro(k.rotulo, k.label, k.nome, k.name, k.titulo)); if (!rotulo) return null;
        const bruto = primeiro(k.valor, k.value, k.numero);
        const valor = numero(bruto) ?? texto(bruto); if (valor === undefined) return null;
        const melhorBruto = semAcento(String(primeiro(k.melhor, k.better, k.direcao) ?? ""));
        return {
          rotulo, valor,
          prefixo: texto(primeiro(k.prefixo, k.prefix, k.moeda)), sufixo: texto(primeiro(k.sufixo, k.suffix, k.unidade, k.unit)),
          variacao: numero(primeiro(k.variacao, k.change, k.delta, k.variation)),
          nota: texto(primeiro(k.nota, k.note, k.descricao, k.legenda, k.sub)),
          melhor: /menor|lower|down|baixo/.test(melhorBruto) ? "menor" : "maior",
        };
      }).filter((k): k is Kpi => !!k);
      return itens.length ? { tipo, titulo, itens } : null;
    }
    case "comparacao": {
      const a = texto(primeiro(obj.a, obj.nomeA, obj.esquerda, obj.antes, obj.before)) ?? "A";
      const b = texto(primeiro(obj.b, obj.nomeB, obj.direita, obj.depois, obj.after)) ?? "B";
      const itens = lista(obj.itens, obj.items, obj.metricas, obj.dados, obj.data, obj.linhas).map((i): ItemDeComparacao | null => {
        if (!ehObjeto(i)) return null;
        const metrica = texto(primeiro(i.metrica, i.metric, i.nome, i.name, i.rotulo)); if (!metrica) return null;
        const va = primeiro(i.a, i.antes, i.before, i.esquerda), vb = primeiro(i.b, i.depois, i.after, i.direita);
        const av = numero(va) ?? texto(va), bv = numero(vb) ?? texto(vb);
        if (av === undefined || bv === undefined) return null;
        const m = semAcento(String(primeiro(i.melhor, i.better, i.vencedor, i.winner) ?? ""));
        const melhor: ItemDeComparacao["melhor"] = m === "a" ? "a" : m === "b" ? "b" : /menor|lower|down/.test(m) ? "menor" : /maior|higher|up/.test(m) ? "maior" : "nenhum";
        return { metrica, a: av, b: bv, melhor, prefixo: texto(primeiro(i.prefixo, i.prefix)), sufixo: texto(primeiro(i.sufixo, i.suffix, i.unidade)) };
      }).filter((i): i is ItemDeComparacao => !!i);
      return itens.length ? { tipo, titulo, a, b, itens } : null;
    }
    case "progresso": {
      const itens = lista(obj.itens, obj.items, obj.etapas, obj.steps, obj.dados, obj.data, obj.tarefas).map((i): ItemDeProgresso | null => {
        if (!ehObjeto(i)) return null;
        const nome = texto(primeiro(i.nome, i.name, i.rotulo, i.titulo, i.etapa)); if (!nome) return null;
        let concluido = numero(primeiro(i.concluido, i.percentual, i.progresso, i.progress, i.done, i.valor, i.value));
        if (concluido === undefined) { const feito = primeiro(i.feito, i.completo, i.ok); concluido = feito === true ? 100 : feito === false ? 0 : undefined; }
        if (concluido === undefined) return null;
        return { nome, concluido: Math.max(0, Math.min(100, Math.round(concluido))), nota: texto(primeiro(i.nota, i.note, i.descricao, i.status)) };
      }).filter((i): i is ItemDeProgresso => !!i);
      return itens.length ? { tipo, titulo, itens } : null;
    }
    case "linha-do-tempo": case "agenda": {
      const eventos = lista(obj.eventos, obj.events, obj.itens, obj.items, obj.marcos, obj.dados, obj.data).map((e): Evento | null => {
        if (!ehObjeto(e)) return null;
        const tituloEv = texto(primeiro(e.titulo, e.title, e.nome, e.name, e.evento)); if (!tituloEv) return null;
        const est = semAcento(String(primeiro(e.estado, e.status, e.state) ?? ""));
        return {
          data: texto(primeiro(e.data, e.date, e.quando, e.periodo, e.dia)) ?? "",
          hora: texto(primeiro(e.hora, e.time, e.horario)),
          titulo: tituloEv,
          descricao: texto(primeiro(e.descricao, e.description, e.desc, e.detalhe, e.local, e.texto)),
          estado: /feito|done|conclu|ok|passado/.test(est) ? "feito" : /atual|current|agora|andamento|hoje/.test(est) ? "atual" : /futuro|next|proximo|planejado|pendente/.test(est) ? "futuro" : undefined,
        };
      }).filter((e): e is Evento => !!e);
      return eventos.length ? (tipo === "agenda" ? { tipo, titulo, eventos } : { tipo, titulo, eventos }) : null;
    }
    case "callout": {
      const n = semAcento(String(primeiro(obj.nivel, obj.level, obj.tipoDeAviso, obj.tom, obj.variant) ?? "info"));
      const nivel: NivelDeCallout = /sucesso|success|ok|bom/.test(n) ? "sucesso" : /alerta|warn|atencao|cuidado/.test(n) ? "alerta" : /erro|error|risco|critico|danger/.test(n) ? "erro" : /destaque|highlight|insight|dica/.test(n) ? "destaque" : "info";
      const textoDo = texto(primeiro(obj.texto, obj.text, obj.conteudo, obj.mensagem, obj.descricao, obj.corpo));
      if (!textoDo && !titulo) return null;
      return { tipo, titulo, nivel, texto: textoDo ?? "" };
    }
  }
}
