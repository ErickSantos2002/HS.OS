/* Roteiro visual da etapa 2 (08/10, passo 2 da direção editorial). A Cora entregava propostas genéricas
   ("zoom na frase forte") e efeitos com o texto padrão do modelo. Agora cada item da proposta da etapa 2 é um
   momento com função (por que entra), recurso (o efeito ou a cena), o texto visual e o tempo; o serviço recusa
   item sem isso, texto que repete a legenda ou texto padrão. Antes da amostra, efeito fora do roteiro gera aviso
   e efeito com texto padrão é recusado. Critérios na skill dnos-estudio-direcao. */
import type { LinhaDoTempo } from "./linha-do-tempo";
import { RECEITAS, efeitoFixo } from "./efeitos";
import type { ResumoDoTexto } from "./texto-na-tela";
import { MODELOS_DE_MOTION } from "./motion";
import { trocasDaCena } from "./sons";

export const FUNCOES_DO_ROTEIRO: Record<string, string> = {
  gancho: "Gancho", tese: "Tese", dado: "Dado", virada: "Virada", erro: "Erro comum", exemplo: "Exemplo", lista: "Lista",
  prova: "Prova", apresentacao: "Apresentação", pergunta: "Pergunta", sintese: "Síntese", chamada: "Chamada final", ritmo: "Ritmo",
};
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const SINONIMOS: Record<string, string> = { "erro comum": "erro", alerta: "erro", "chamada final": "chamada", cta: "chamada", exemplo_real: "exemplo",
  passos: "lista", produto: "prova", resumo: "sintese", forma: "ritmo", respiro: "ritmo" };
const EM_SEQUENCIA = new Set(["tela-de-produto", "letreiro-de-produto", "frase-grande", "celular-notificacoes"]);
export function funcaoDoRoteiro(x: unknown): string | null {
  const s = sem(String(x ?? ""));
  if (FUNCOES_DO_ROTEIRO[s]) return s;
  return SINONIMOS[s] ?? null;
}

/** Recursos que não levam texto (forma, imagem, vídeo): no roteiro, o texto visual é opcional. */
const SEM_TEXTO = new Set(["zoom-seco", "zoom-impacto", "flash", "progresso", "scanner", "seta", "circulo", "imagem", "imagem-por-cima", "video",
  "tela-dividida", "demo-e-pessoa", "telas-flutuantes", "cartao", "moldura", "icone-desenha", "colagem_fundo"]);

/** "palavra-gigante", "motion:cromada" ou só "cromada" → o id do recurso, o nome e se ele leva texto. */
export function recursoDoRoteiro(x: unknown): { id: string; nome: string; modelo?: string; temTexto: boolean } | null {
  const s = sem(String(x ?? "")).replace(/^motion[:/ ]+/, "");
  if (MODELOS_DE_MOTION[s]) return { id: "motion", modelo: s, nome: MODELOS_DE_MOTION[s].nome, temTexto: !SEM_TEXTO.has(s) };
  if (RECEITAS[s] && s !== "motion") return { id: s, nome: RECEITAS[s].nome, temTexto: !SEM_TEXTO.has(s) };
  return null;
}

// textos padrão dos modelos e efeitos (o exemplo que vem neles): no vídeo, sempre erro
const GENERICOS_DA_CENA: Record<string, string[]> = { comente: ["antes", "entregue"], conversa: ["entregue", "reacao"], numero: ["antes", "depois", "prefixo", "sufixo"],
  topico: ["antes", "ligacao"], episodio: ["episodio"], colagem: ["icone"] };
const CHAVES_DE_TEXTO_DO_EFEITO = ["titulo", "subtitulo", "destaque", "rotulo"];
export function camposPadrao(): { modelo: string; chave: string; valor: string }[] {
  const out: { modelo: string; chave: string; valor: string }[] = [];
  for (const [id, m] of Object.entries(MODELOS_DE_MOTION))
    for (const c of m.campos) if (c.tipo === "texto" && typeof c.valor === "string" && c.valor.trim().length > 2 && !(GENERICOS_DA_CENA[id] ?? []).includes(c.chave)) out.push({ modelo: id, chave: c.chave, valor: c.valor });
  for (const [id, r] of Object.entries(RECEITAS)) {
    if (id === "motion") continue;
    for (const k of CHAVES_DE_TEXTO_DO_EFEITO) { const v = (r.padrao as Record<string, unknown> | undefined)?.[k]; if (typeof v === "string" && v.trim().length > 2) out.push({ modelo: id, chave: k, valor: v }); }
  }
  return out;
}
const limpo = (s: string) => sem(s).replace(/[|/“”"'.,!?…:;()]/g, " ").replace(/\s+/g, " ").trim();
let padroesEmCache: Set<string> | null = null;
const ehTextoPadrao = (s: string) => (padroesEmCache ??= new Set(camposPadrao().map((x) => limpo(x.valor)))).has(limpo(s));

export interface ItemDoRoteiro { n: number; funcao: string; funcao_nome: string; recurso: string; modelo?: string; recurso_nome: string; visual: string; de: number; fala: string; texto: string; onde: string }

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** "0:12", "12", 12 → segundos do vídeo final. */
export function segundosDoRoteiro(x: unknown): number | null {
  if (typeof x === "number" && Number.isFinite(x)) return x;
  const s = String(x ?? "").trim().split(/[–-]/)[0].trim();
  const m = /^(\d+):(\d{1,2}(?:[.,]\d+)?)$/.exec(s);
  if (m) return Number(m[1]) * 60 + Number(m[2].replace(",", "."));
  const n = Number(s.replace(",", ".").replace(/s$/, ""));
  return Number.isFinite(n) && s !== "" ? n : null;
}

/** Valida e completa as propostas da etapa 2. Devolve os itens (com a fala daquele momento) ou os erros, um por item. */
export function validarRoteiro(propostas: unknown[], linha: LinhaDoTempo): { itens: ItemDoRoteiro[]; erros: string[] } {
  const erros: string[] = [], itens: ItemDoRoteiro[] = [];
  const falaInteira = ` ${limpo(linha.legenda.map((w) => w.texto).join(" "))} `;
  // 16/10 (teste com IMG_3077): o corte em 10 itens jogava fora em silêncio os momentos do fim (chamada final
  // "fora do roteiro"). O limite cresce com o vídeo (um a cada ~5 s, no mínimo 10) e passar dele é erro explicado.
  const limite = Math.max(10, Math.ceil(linha.duracao / 5));
  if ((propostas ?? []).length > limite) erros.push(`o roteiro tem ${(propostas ?? []).length} momentos; para ${Math.round(linha.duracao)} s, no máximo ${limite} (um a cada ~5 s) — junte ou tire momentos, respiro também é direção`);
  (propostas ?? []).slice(0, limite).forEach((bruto, i) => {
    const x = (bruto ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const funcao = funcaoDoRoteiro(x.funcao);
    if (!funcao) { erros.push(`item ${n}: "funcao" é uma destas: ${Object.keys(FUNCOES_DO_ROTEIRO).join(", ")}`); return; }
    const recurso = recursoDoRoteiro(x.recurso);
    if (!recurso) { erros.push(`item ${n}: "recurso" é o id de um efeito ou de uma cena animada do catalogo (ex.: palavra-gigante, cromada, conversa)`); return; }
    const visual = String(x.visual ?? x.texto_visual ?? "").trim().slice(0, 120);
    if (recurso.temTexto && !visual) { erros.push(`item ${n}: "visual" é o texto que aparece no efeito (${recurso.nome} leva texto)`); return; }
    if (visual) {
      const palavras = limpo(visual).split(" ").filter(Boolean);
      if (palavras.length > (recurso.modelo === "cromada" || recurso.modelo === "conversa" || recurso.modelo === "ficha" ? 14 : 8)) { erros.push(`item ${n}: texto visual longo demais (${palavras.length} palavras): no máximo 5 a 8, é uma frase visual, não a fala`); return; }
      if (ehTextoPadrao(visual)) { erros.push(`item ${n}: "${visual}" é o texto de exemplo do modelo: escreva o texto deste vídeo`); return; }
      if (palavras.length >= 4 && falaInteira.includes(` ${palavras.join(" ")} `)) { erros.push(`item ${n}: "${visual}" repete a legenda: o efeito traduz a ideia (o número, o contraste, a consequência), não repete a fala`); return; }
    }
    const de = segundosDoRoteiro(x.de ?? x.tempo);
    if (de === null || de < 0 || de > linha.duracao + 0.5) { erros.push(`item ${n}: "de" é o segundo do vídeo final onde o momento começa (0 a ${linha.duracao.toFixed(1)})`); return; }
    const fala = linha.legenda.filter((w) => w.inicio >= de - 0.3).slice(0, 6).map((w) => w.texto).join(" ");
    const funcao_nome = FUNCOES_DO_ROTEIRO[funcao];
    itens.push({ n, funcao, funcao_nome, recurso: recurso.id, ...(recurso.modelo ? { modelo: recurso.modelo } : {}), recurso_nome: recurso.nome, visual, de: Math.round(de * 10) / 10, fala,
      // texto/onde: o formato antigo do cartão (dn.os sem o cartão novo continua lendo)
      texto: `${funcao_nome} · ${recurso.nome}${visual ? ` · "${visual}"` : ""}`, onde: `${fmt(de)}${fala ? ` · "${fala}…"` : ""}` });
  });
  if (!(propostas ?? []).length) erros.push("mande o roteiro visual em propostas: um momento por item, com funcao, recurso, visual e de");
  return { itens, erros };
}

/** Efeitos que estão no vídeo com o texto padrão do modelo (o exemplo que vem nele). */
export function efeitosComTextoPadrao(linha: LinhaDoTempo): string[] {
  const porModelo = new Map<string, { chave: string; valor: string }[]>();
  for (const x of camposPadrao()) porModelo.set(x.modelo, [...(porModelo.get(x.modelo) ?? []), x]);
  const out: string[] = [];
  for (const e of linha.efeitos) {
    const p = (e.parametros ?? {}) as Record<string, unknown>;
    const modelo = e.receita === "motion" ? String(p.modelo ?? "") : e.receita;
    const valores = e.receita === "motion"
      ? new Map(((Array.isArray(p.campos_motion) ? p.campos_motion : []) as { chave?: string; valor?: unknown }[]).map((c) => [String(c.chave), String(c.valor ?? "")]))
      : new Map(Object.entries(p).map(([k, v]) => [k, String(v ?? "")]));
    for (const c of porModelo.get(modelo) ?? []) {
      const v = valores.has(c.chave) ? valores.get(c.chave)! : c.valor;
      if (limpo(v) === limpo(c.valor)) { out.push(`${e.receita === "motion" ? MODELOS_DE_MOTION[modelo]?.nome ?? modelo : RECEITAS[modelo]?.nome ?? modelo} em ${fmt(e.inicio)} (${c.chave}: "${c.valor}")`); break; }
    }
  }
  return out;
}

/** Efeitos que a Cora pôs e que não estão no roteiro aprovado (os do estilo e os da pessoa não contam). */
export function efeitosForaDoRoteiro(linha: LinhaDoTempo, roteiro: { recurso: string; modelo?: string }[], autor: string): string[] {
  const no = new Set(roteiro.map((r) => (r.recurso === "motion" ? `motion:${r.modelo}` : r.recurso)));
  const FORMA = new Set(["progresso", "zoom-seco", "zoom-impacto"]);
  return linha.efeitos.filter((e) => {
    const p = (e.parametros ?? {}) as Record<string, unknown>;
    if (typeof p.do_estilo === "string" || FORMA.has(e.receita) || (e as { criado_por?: string }).criado_por !== autor) return false;
    return !no.has(e.receita === "motion" ? `motion:${p.modelo}` : e.receita);
  }).map((e) => `${e.receita === "motion" ? MODELOS_DE_MOTION[String((e.parametros ?? {}).modelo)]?.nome ?? "cena" : RECEITAS[e.receita]?.nome ?? e.receita} em ${fmt(e.inicio)}`);
}

/** Texto que o mind pôs num efeito e que a pessoa não aprovou no roteiro nem disse naquele trecho (19/11). No
 *  experimento de 18/11 a cena do número saiu com "de trabalho do time" e barras "antes / com a dn.ia": dado inventado,
 *  achado só depois de gerar o final. Um campo é acusado quando a maior parte das palavras dele não está no texto
 *  aprovado daquele momento nem na fala em volta (4 s). Sem roteiro aprovado (modo direto), não há o que comparar. */
export function textoForaDoRoteiro(linha: LinhaDoTempo, itens: { recurso: string; modelo?: string; visual?: string; de?: number }[], autor = "cora"): string[] {
  const out: string[] = [];
  const palavras = (t: string) => limpo(t).split(" ").filter((w) => w.length >= 4 || /\d/.test(w));
  const TIPOS_DE_BLOCO = /(^|\|)\s*(rotulo|rótulo|titulo|título|texto|numero|número|barra|barras|lista|botao|botão|selo|linha|logo|imagem)\s*:/gi;
  for (const e of linha.efeitos) {
    const p = (e.parametros ?? {}) as Record<string, unknown>;
    if ((e as { criado_por?: string }).criado_por !== autor || typeof p.do_estilo === "string") continue;
    const chave = chaveDoEfeito(e);
    const momento = itens.filter((r) => (r.recurso === "motion" ? `motion:${r.modelo}` : r.recurso) === chave && typeof r.de === "number" && !!r.visual)
      .sort((x, y) => Math.abs(x.de! - e.inicio) - Math.abs(y.de! - e.inicio))[0];
    if (!momento || Math.abs(momento.de! - e.inicio) > 4) continue;
    const sabido = new Set([...palavras(momento.visual!), ...linha.legenda.filter((w) => w.fim > e.inicio - 4 && w.inicio < e.fim + 4).flatMap((w) => palavras(w.texto))]);
    let campos: string[] = [];
    if (e.receita === "motion") {
      const modelo = MODELOS_DE_MOTION[String(p.modelo)];
      const deTexto = new Set((modelo?.campos ?? []).filter((c) => c.tipo === "texto").map((c) => c.chave));
      for (const c of (Array.isArray(p.campos_motion) ? p.campos_motion : []) as { chave?: string; valor?: unknown }[]) {
        if (typeof c?.valor !== "string" || !deTexto.has(String(c.chave)) || /^(alinhamento|posicao|fundo|cor)$/.test(String(c.chave))) continue;
        // cena de blocos: cada bloco é um texto; o nome do tipo ("titulo:") não é texto da tela
        if (p.modelo === "blocos" && c.chave === "blocos") campos.push(...c.valor.split(/\/\/|\|/).map((b) => b.replace(TIPOS_DE_BLOCO, "$1").trim()));
        else campos.push(c.valor);
      }
    } else campos = CHAVES_DE_TEXTO_DO_EFEITO.map((k) => p[k]).filter((x): x is string => typeof x === "string");
    const sobrando = campos.filter((t) => { const ws = palavras(t); if (!ws.length) return false; const fora = ws.filter((w) => !sabido.has(w)).length; return fora / ws.length >= 0.5; });
    if (sobrando.length) out.push(`${nomeDoEfeito(e)} em ${fmt(e.inicio)} (${sobrando.slice(0, 4).map((t) => `"${t.replace(/\s+/g, " ").trim().slice(0, 32)}"`).join(", ")})`);
  }
  return out;
}

// ---------- conferência antes de mostrar (08/10, passo 4): o que o serviço mede sozinho no que foi gerado, e onde
// tirar um quadro de cada efeito para a Cora olhar o vídeo de verdade antes de colar o cartão.
const DE_FORMA = new Set(["progresso"]);
export const nomeDoEfeito = (e: { receita: string; parametros?: Record<string, unknown> }) =>
  e.receita === "motion" ? (typeof (e.parametros ?? {}).nome_modelo === "string" && (e.parametros ?? {}).nome_modelo ? String((e.parametros ?? {}).nome_modelo) : MODELOS_DE_MOTION[String((e.parametros ?? {}).modelo)]?.nome ?? "Cena animada") : RECEITAS[e.receita]?.nome ?? e.receita;
const chaveDoEfeito = (e: { receita: string; parametros?: Record<string, unknown> }) => (e.receita === "motion" ? `motion:${(e.parametros ?? {}).modelo}` : e.receita);
/** Cena animada escrita à mão (código próprio, sem modelo) ou montada com a cena de blocos: cada uma é um desenho diferente. Antes todas contavam
 *  como "motion:undefined" e um vídeo só de cenas próprias saía com o mesmo aviso de "dois iguais seguidos" em todo
 *  render (14 avisos repetidos em 12 renders seguidos, 18/11): aviso que é sempre falso deixa de ser lido. */
const cenaPropria = (e: { receita: string; parametros?: Record<string, unknown> }) => e.receita === "motion" && (!(e.parametros ?? {}).modelo || (e.parametros ?? {}).modelo === "blocos");

export interface Conferencia { quadros: { t: number; rotulo: string; efeito: string }[]; avisos: string[] }

/** Medidas do gosto da casa (16/10): regras que a pessoa aprovou e que dá para conferir com número. */
export interface MedidasDoGosto { musica_max?: number; efeitos_por_minuto_max?: number }
type Faixa = [number, number] | null;
/** Vídeos aprovados como referência (17/10): a faixa de cada medida nos finais aprovados (da pessoa ou da marca) e a edição atual. */
export interface FaixasDasReferencias {
  de: string; quantas: number; efeitos_por_minuto: Faixa; atras_por_minuto: Faixa; cortes_por_minuto: Faixa; musica: Faixa;
  atual: { efeitos_por_minuto: number; atras_por_minuto: number; cortes_por_minuto: number; musica: number | null };
}

/* Ritmo da imagem (14/11): os instantes em que a tela muda de verdade — corte visível (outro trecho da mídia, outro
   enquadramento, transição), entrada de efeito ou de apoio, saída de efeito de tela cheia. Pedaços que só continuam a
   mesma tomada no mesmo enquadramento não contam. É a medida do "ficou só ele olhando para a câmera" do Rodrigo. */
export function mudancasDeImagem(linha: LinhaDoTempo): number[] {
  const ts: number[] = [];
  linha.pedacos.forEach((p, i) => {
    const a = linha.pedacos[i - 1];
    if (!a) return;
    const continua = a.midia === p.midia && Math.abs(p.de - a.ate) < 0.08 && JSON.stringify(a.enquadramento) === JSON.stringify(p.enquadramento) && !p.transicao;
    if (!continua) ts.push(p.inicio);
  });
  for (const e of linha.efeitos) {
    if (RECEITAS[e.receita]?.inteira) continue;
    ts.push(e.inicio);
    if (efeitoFixo(e.receita, e.parametros as Record<string, unknown>)) ts.push(e.fim);
  }
  for (const a of linha.apoios) ts.push(a.inicio, a.fim);
  return [...new Set(ts.map((t) => Math.round(t * 100) / 100))].sort((x, y) => x - y);
}
/** O maior trecho sem nenhuma mudança de imagem dentro de [de, ate]. */
export function maiorTrechoParado(linha: LinhaDoTempo, de = 0, ate = linha.duracao): { de: number; ate: number; segundos: number } {
  let maior = { de, ate: de, segundos: 0 }, desde = de;
  for (const t of [...mudancasDeImagem(linha).filter((x) => x > de && x < ate), ate]) {
    if (t - desde > maior.segundos) maior = { de: desde, ate: t, segundos: Math.round((t - desde) * 10) / 10 };
    desde = t;
  }
  return maior;
}

export function conferenciaAutomatica(linha: LinhaDoTempo, janela: { de: number; ate: number } | null, roteiro?: { itens?: { recurso: string; modelo?: string }[]; autor?: string } | null,
  extra?: { musica?: number | null; temFala?: boolean; gosto?: MedidasDoGosto; referencias?: FaixasDasReferencias;
    /** o que o motor mediu no render (texto-na-tela.ts); os tempos contam do começo do vídeo gerado */
    texto?: ResumoDoTexto | null;
    /** o ritmo que o estilo de edição em uso pede (estilos-de-edicao.ts, ritmoDoEstilo); sem estilo, não se confere */
    ritmo?: { nome: string; parado_max: number } | null;
    /** kit do vídeo (linha-do-tempo.ts, kitDoProjeto): com recursos escolhidos, avisa o que entrou fora deles */
    kit?: { recursos: string[] } | null;
    /** a legenda do vídeo (o preset): as da identidade da dn.ia (B e D) só pintam palavra-chave */
    legenda?: { preset?: string | null } | null }): Conferencia {
  const de = janela?.de ?? 0, ate = janela?.ate ?? linha.duracao;
  const efs = linha.efeitos.filter((e) => !DE_FORMA.has(e.receita) && e.fim > de && e.inicio < ate).sort((a, b) => a.inicio - b.inicio);
  const avisos: string[] = [];
  const dentro = (txt: string) => { const m = /em (\d+):(\d{2})/.exec(txt); const s = m ? Number(m[1]) * 60 + Number(m[2]) : -1; return s < 0 || (s >= Math.floor(de) && s <= ate); };
  const padrao = efeitosComTextoPadrao(linha).filter(dentro);
  if (padrao.length) avisos.push(`texto de exemplo do modelo: ${padrao.join("; ")}`);
  // 29/11: legenda B ou D sem nenhuma palavra-chave = o marca-texto azul (ou a cor) nunca aparece
  if (/^(hs|dnia)-/.test(extra?.legenda?.preset ?? "") && linha.legenda.length >= 8 && !linha.legenda.some((w) => w.destaque))
    avisos.push("legenda da identidade sem palavra-chave: a B e a D só pintam a palavra marcada. Marque uma por frase com corrigir_legenda (destaque: \"sim\"), números sempre");
  if (roteiro?.itens?.length) { const fora = efeitosForaDoRoteiro(linha, roteiro.itens, roteiro.autor ?? "cora").filter(dentro); if (fora.length) avisos.push(`fora do roteiro aprovado: ${fora.join("; ")}`); }
  if (roteiro?.itens?.length) { const a_mais = textoForaDoRoteiro(linha, roteiro.itens as { recurso: string; modelo?: string; visual?: string; de?: number }[], roteiro.autor ?? "cora").filter(dentro); if (a_mais.length) avisos.push(`texto que não estava no roteiro aprovado nem foi dito: ${a_mais.join("; ")} — tire, ou diga à pessoa por que entrou`); }
  for (let i = 1; i < efs.length; i++) {
    const a = efs[i - 1], b = efs[i];
    // vídeo de produto (29/11): telas e letreiros em sequência são o formato, não repetição
    if (chaveDoEfeito(a) === chaveDoEfeito(b) && !cenaPropria(b) && !a.receita.startsWith("zoom") && !EM_SEQUENCIA.has(b.receita) && b.inicio - a.fim < 6) avisos.push(`dois iguais seguidos: ${nomeDoEfeito(b)} em ${fmt(a.inicio)} e ${fmt(b.inicio)}`);
  }
  for (const e of efs) {
    const r = recursoDoRoteiro(e.receita === "motion" ? String((e.parametros ?? {}).modelo) : e.receita);
    if (r?.temTexto && e.fim - e.inicio < 1.2) avisos.push(`curto demais para ler: ${nomeDoEfeito(e)} em ${fmt(e.inicio)} (${(e.fim - e.inicio).toFixed(1)} s)`);
  }
  // buraco: trecho longo sem nenhum efeito (respiro de propósito é ok, mas a Cora diz que é)
  if (ate - de >= 20) {
    let livreDesde = de;
    for (const e of [...efs, { inicio: ate, fim: ate } as (typeof efs)[number]]) {
      if (e.inicio - livreDesde > 15) avisos.push(`${Math.round(e.inicio - livreDesde)} s sem nenhum efeito (${fmt(livreDesde)}–${fmt(e.inicio)}): respiro de propósito?`);
      livreDesde = Math.max(livreDesde, e.fim);
    }
  }
  // música e quantidade de efeitos (16/10): o padrão é música até 10% com fala; a regra do gosto da casa aperta
  const g = extra?.gosto ?? {};
  if (extra?.temFala && typeof extra.musica === "number") {
    const max = g.musica_max ?? 0.1;
    if (extra.musica > max + 1e-6) avisos.push(`música em ${Math.round(extra.musica * 100)}% com fala (${g.musica_max !== undefined ? "a regra da casa é" : "o limite é"} ${Math.round(max * 100)}%): baixe com volume → musica`);
  }
  if (g.efeitos_por_minuto_max && ate - de >= 20) {
    const porMinuto = (efs.length / (ate - de)) * 60;
    if (porMinuto > g.efeitos_por_minuto_max + 0.05) avisos.push(`${porMinuto.toFixed(1)} efeitos por minuto (a regra da casa é até ${g.efeitos_por_minuto_max}): tire os que só decoram`);
  }
  // longe dos vídeos aprovados (17/10): só no vídeo inteiro (a amostra é curta demais para medir ritmo). Folga de 30%
  // (50% com uma referência só); avisa, não trava: o vídeo pode pedir outra coisa, a Cora diz por quê
  const ref = extra?.referencias;
  if (ref && !janela && linha.duracao >= 20) {
    const folga = ref.quantas > 1 ? 0.3 : 0.5, quem = ref.de === "marca" ? "da marca" : `de ${ref.de}`;
    const longe = (nome: string, v: number | null, f: Faixa, casas = 1) => {
      if (v === null || !f) return;
      const [a, b] = f, txt = (x: number) => x.toFixed(casas).replace(".", ",");
      if (v > b * (1 + folga) + 0.05) avisos.push(`${nome}: ${txt(v)}, acima dos vídeos aprovados ${quem} (${txt(a)}–${txt(b)})`);
      else if (v < a * (1 - folga) - 0.05) avisos.push(`${nome}: ${txt(v)}, abaixo dos vídeos aprovados ${quem} (${txt(a)}–${txt(b)})`);
    };
    longe("efeitos por minuto", ref.atual.efeitos_por_minuto, ref.efeitos_por_minuto);
    longe("momentos atrás da pessoa por minuto", ref.atual.atras_por_minuto, ref.atras_por_minuto);
    longe("cortes por minuto", ref.atual.cortes_por_minuto, ref.cortes_por_minuto);
    if (ref.atual.musica !== null && ref.musica) longe("música (%)", ref.atual.musica * 100, [ref.musica[0] * 100, ref.musica[1] * 100], 0);
  }
  // acabamento medido no render (14/11): texto em cima da legenda, legenda mal quebrada, letras e cores demais
  const tx = extra?.texto;
  if (tx) {
    const porId = new Map(linha.efeitos.map((e) => [e.id, e]));
    const nomeDe = (id: string) => { const e = porId.get(id); return e ? nomeDoEfeito(e) : "efeito"; };
    const onde = (ids: string[]) => [...new Set(ids.map((id) => (id === "legenda" ? "legenda" : nomeDe(id))))].slice(0, 3).join(", ");
    const frases = (xs: { t: number; texto: string }[]) => xs.slice(0, 3).map((x) => `"${x.texto.slice(0, 40)}" em ${fmt(x.t + de)}`).join("; ") + (xs.length > 3 ? ` e mais ${xs.length - 3}` : "");
    for (const c of tx.colisoes) {
      avisos.push(`texto em cima da legenda: ${nomeDe(c.efeito)} em ${fmt(c.de + de)}${c.texto ? ` ("${c.texto.slice(0, 30)}")` : ""} — esconda a legenda nesse efeito (esconde_legenda: "sim") ou mude o efeito de lugar`);
    }
    if (tx.legenda.tres_linhas.length) avisos.push(`legenda em 3 linhas: ${frases(tx.legenda.tres_linhas)} — diminua as palavras por bloco ou o tamanho da legenda`);
    if (tx.legenda.orfas.length) avisos.push(`palavra sozinha na linha de baixo da legenda: ${frases(tx.legenda.orfas)}`);
    const letras = tx.familias.filter((f) => f.segundos >= 1.5);
    if (letras.length > 2) avisos.push(`${letras.length} letras diferentes no vídeo: ${letras.map((f) => `${f.familia} (${onde(f.onde)})`).join("; ")} — fique na letra da legenda e, no máximo, mais uma (ajustar_efeito com fonte)`);
    const cores = tx.cores.filter((c) => c.segundos >= 1.5);
    if (cores.length > 2) avisos.push(`${cores.length} cores de destaque no texto: ${cores.map((c) => `${c.cor} (${onde(c.onde)})`).join("; ")} — fique em uma cor de destaque e, no máximo, mais uma`);
  }
  // kit do vídeo (14/11): recurso que o mind pôs fora dos escolhidos para este vídeo (forma e os do estilo não contam)
  if (extra?.kit?.recursos.length) {
    const fora = efeitosForaDoRoteiro(linha, extra.kit.recursos.map((r) => (r.startsWith("motion:") ? { recurso: "motion", modelo: r.slice(7) } : { recurso: r })), roteiro?.autor ?? "cora").filter(dentro);
    if (fora.length) avisos.push(`fora do kit do vídeo: ${fora.join("; ")} — troque por um recurso do kit ou ponha este no kit (operar → kit)`);
  }
  // variedade demais (14/11): vídeo coeso repete poucos recursos; mais de 6 tipos diferentes postos pelo mind vira colcha
  {
    const autor = roteiro?.autor ?? "cora", FORMA = new Set(["progresso", "zoom-seco", "zoom-impacto", "aproximacao", "flash"]);
    const tipos = new Set(efs.filter((e) => (e as { criado_por?: string }).criado_por === autor && !FORMA.has(e.receita) && typeof (e.parametros ?? {}).do_estilo !== "string").map(chaveDoEfeito));
    if (tipos.size > 6 && ate - de <= 120) avisos.push(`${tipos.size} tipos de recurso diferentes no vídeo: um vídeo coeso fica em 4 a 6 e repete — tire os que aparecem uma vez só para enfeitar`);
  }
  // ritmo da imagem (14/11): só quando o estilo de edição pede um ritmo; vídeo inteiro ou amostra de 20 s ou mais
  if (extra?.ritmo && ate - de >= 20) {
    const p = maiorTrechoParado(linha, de, ate);
    if (p.segundos > extra.ritmo.parado_max + 0.5) avisos.push(`${Math.round(p.segundos)} s na mesma imagem (${fmt(p.de)}–${fmt(p.ate)}): o estilo ${extra.ritmo.nome} pede uma mudança a cada ${Math.round(extra.ritmo.parado_max)} s no máximo (corte, enquadramento, zoom ou efeito)`);
  }
  // um quadro no meio de cada efeito (no máximo 12, espalhados)
  const passo = Math.max(1, Math.ceil(efs.length / 12));
  const r2 = (t: number) => Math.round(t * 100) / 100;
  type Q = { t: number; efeito: string; marca?: string };
  const lista: Q[] = efs.filter((_, i) => i % passo === 0).slice(0, 12).map((e) => ({
    t: r2(Math.min(ate - 0.05, Math.max(de, (Math.max(e.inicio, de) + Math.min(e.fim, ate)) / 2))), efeito: `${nomeDoEfeito(e)} (${fmt(e.inicio)})`,
  }));
  // 29/10: cena animada longa (um filme inteiro numa cena só) com um quadro no meio não mostrava nada: a Cora tirava
  // quadros à mão. Agora vai um por segundo, mais os pontos de troca (logo depois de cada golpe e de cada mergulho,
  // onde apareceram tela preta e quadro velho) e o último quadro. Até 24 no total; se passar, o "por segundo" rareia.
  const porSegundo: Q[] = [];
  for (const e of efs) {
    if (e.receita !== "motion" || e.fim - e.inicio < 3) continue;
    const a = Math.max(e.inicio, de), b = Math.min(e.fim, ate), nome = nomeDoEfeito(e);
    for (const x of trocasDaCena(String((e.parametros ?? {}).codigo ?? ""))) {
      const t = e.inicio + x.dt + 0.08;
      if (t > a && t < b) lista.push({ t: r2(t), efeito: `${nome} · logo depois do ${x.motivo}`, marca: "troca" });
    }
    if (b - 0.05 > a) lista.push({ t: r2(b - 0.05), efeito: `${nome} · fim`, marca: "fim" });
    for (let t = a + 0.5; t < b - 0.3; t += 1) porSegundo.push({ t: r2(t), efeito: `${nome} · ${Math.floor(t - e.inicio)} s` });
  }
  const perto = (q: Q, xs: Q[]) => xs.some((x) => Math.abs(x.t - q.t) < 0.3);
  const fortes: Q[] = [];
  for (const q of lista.sort((x, y) => x.t - y.t)) if (!perto(q, fortes)) fortes.push(q);
  const vagas = Math.max(0, 24 - fortes.length), livres = porSegundo.filter((q) => !perto(q, fortes));
  const escolhidos = livres.length <= vagas ? livres
    : vagas === 1 ? [livres[Math.floor(livres.length / 2)]]
    : Array.from({ length: vagas }, (_, i) => livres[Math.round((i * (livres.length - 1)) / (vagas - 1))]);
  const quadros = [...fortes.slice(0, 24), ...escolhidos].sort((x, y) => x.t - y.t).map((q, k) => ({
    t: q.t, rotulo: `${k + 1} - ${q.t.toFixed(1).replace(".", ",")}s${q.marca ? ` ${q.marca}` : ""}`, efeito: q.efeito,
  }));
  return { quadros, avisos };
}
