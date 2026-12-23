/* Cartões do dn.estudio no chat (02/10). O agente cola o bloco
   ```estudio-video {...}``` que a ferramenta editar_video devolve pronto; o
   dn.os desenha: montagem (cenas com prévia por trecho), proposta (etapas 2 e 3), amostra e final.
   Puro: só lê e confere o JSON. Quem desenha é CartaoDoEstudio.tsx. */

export const LINGUAGENS_DO_ESTUDIO = new Set(["estudio-video", "estudio_video", "estúdio-video", "estudio"]);

export interface CenaDoCartao { nome: string; inicio: number; fim: number }
/** Etapa da edição em que o vídeo está (05/10); cartão antigo, sem o campo, é desenhado sem a régua. */
export interface EtapaNoCartao { etapa?: 1 | 2 | 3; aprovadas?: number[] }
export interface PresetDaProposta { id: string; nome: string; descricao: string }
/** Item da proposta. Na etapa 2 (08/10) é um momento do roteiro visual: função, recurso, texto visual, tempo e a fala. */
export interface ItemDaProposta { texto: string; onde: string; n?: number; funcao?: string; recurso?: string; visual?: string; de?: number; fala?: string;
  /** etapa 3 (18/11): o que a pessoa pode ouvir (a trilha escolhida ou o efeito sonoro) e ver (o quadro da capa) antes de aprovar */
  ouvir?: { tipo: "musica" | "som"; nome: string; url: string }; ver?: string;
  /** a trilha por baixo da voz, nos primeiros segundos do vídeo (19/11): fica pronta um pouco depois do cartão */
  mistura?: string }
/** Kit do vídeo (14/11) na proposta da etapa 2: a letra, a cor de destaque (null = a de cada efeito) e os recursos, pelo nome. */
export interface KitNoCartao { letra: string; cor: string | null; recursos: string[] }
export type CartaoDoEstudio =
  | ({ tipo: "montagem"; projeto: string; nome: string; duracao: number; cenas: CenaDoCartao[];
      apoios: { inicio: number; fim: number; motivo?: string }[]; perguntas: string[]; avisos: string[];
      fora: { texto: string; motivo: string }[]; estado_url?: string; editor?: string; conferido?: string[];
      /** modo direto (19/11): a pessoa pediu para ir direto ao final; "Aprovar e ir direto ao final" vira o botão principal */
      direto?: boolean } & EtapaNoCartao)
  | ({ tipo: "amostra" | "final"; projeto: string; nome: string; url: string; janela?: { de: number; ate: number } | null; editor?: string; conferido?: string[] } & EtapaNoCartao)
  | ({ tipo: "proposta"; projeto: string; nome: string; presets: PresetDaProposta[]; itens: ItemDaProposta[]; editor?: string;
      estado_url?: string; miniaturas_desde?: string; kit?: KitNoCartao } & EtapaNoCartao)
  /** Dois ganchos (16/10): o começo do vídeo de dois jeitos; a pessoa escolhe e o mind segue no clima escolhido. */
  | { tipo: "ganchos"; projeto: string; nome: string; ate?: number; editor?: string; opcoes: OpcaoDeGancho[] };
export interface OpcaoDeGancho { letra: "A" | "B"; nome: string; descricao: string; url: string }

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const str = (x: unknown) => (typeof x === "string" ? x : "");
const http = (x: unknown) => (typeof x === "string" && /^(https?:)?\/\//.test(x) ? x : typeof x === "string" && x.startsWith("/") ? x : undefined);

/** O que cada botão de aprovação manda ao mind. O texto do botão é uma ordem: em 18/11, "Aprovar corte" mandava
 *  sempre "mande a proposta da etapa 2" e atropelou o pedido de ir direto ao final. */
export const APROVAR_CORTE = "Aprovo o corte (etapa 1). Pode seguir para o visual: mande a proposta da etapa 2 no cartão (editar_video acao propor, etapa 2, com presets e efeitos).";
export const SEGUIR_DIRETO = "Siga direto até o vídeo final, sem parar na proposta do visual, na amostra nem na proposta de som: decida você, pelo meu gosto e pelos meus vídeos aprovados, confira cada momento por foto (acao olhar) antes de gerar, gere o final uma vez (gerar final com confirmar sim) e me mostre só o cartão do final, dizendo em poucas linhas o que decidiu.";
export const APROVAR_CORTE_DIRETO = `Aprovo o corte (etapa 1). ${SEGUIR_DIRETO}`;

export function lerCartaoDoEstudio(texto: string): CartaoDoEstudio | null {
  let j: Record<string, unknown>;
  // 08/10: o executor transforma link solto de vídeo em anexo e deixava "MEDIA:[https://…]" dentro do JSON do
  // cartão (o card virava bloco de código). O link volta ao normal antes de ler.
  const limpo = texto.trim().replace(/MEDIA:\[?(https?:\/\/[^\]"\s]+)\]?/g, "$1");
  try { j = JSON.parse(limpo); } catch { return null; }
  if (!j || typeof j !== "object") return null;
  const projeto = str(j.projeto), nome = str(j.nome) || "Vídeo";
  if (!projeto) return null;
  const etapa: EtapaNoCartao = j.etapa === 1 || j.etapa === 2 || j.etapa === 3
    ? { etapa: j.etapa, aprovadas: (Array.isArray(j.aprovadas) ? j.aprovadas : []).filter((n): n is number => n === 1 || n === 2 || n === 3) } : {};
  const lista = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string" && !!y.trim()) : []);
  if (j.tipo === "proposta") {
    const itens: ItemDaProposta[] = (Array.isArray(j.itens) ? j.itens : []).map((x: Record<string, unknown>) => ({ texto: str(x?.texto), onde: str(x?.onde),
      ...(str(x?.funcao_nome) ? { n: num(x?.n) ?? undefined, funcao: str(x.funcao_nome), recurso: str(x?.recurso_nome), visual: str(x?.visual), de: num(x?.de) ?? undefined, fala: str(x?.fala) } : {}),
      ...((() => { const o = x?.ouvir as Record<string, unknown> | undefined, u = http(o?.url); return o && u && u.startsWith("http") ? { ouvir: { tipo: o.tipo === "musica" ? "musica" as const : "som" as const, nome: str(o.nome) || "ouvir", url: u } } : {}; })()),
      ...(http(x?.ver)?.startsWith("http") ? { ver: http(x?.ver) } : {}),
      ...(http(x?.mistura)?.startsWith("http") ? { mistura: http(x?.mistura) } : {}) })).filter((x) => x.texto);
    if (!itens.length) return null;
    const presets = (Array.isArray(j.presets) ? j.presets : []).map((x: Record<string, unknown>) => ({ id: str(x?.id), nome: str(x?.nome), descricao: str(x?.descricao) })).filter((x) => x.id && x.nome);
    const k = j.kit as Record<string, unknown> | undefined;
    const kit: KitNoCartao | undefined = k && str(k.letra) ? { letra: str(k.letra), cor: /^#[0-9a-f]{6}$/i.test(str(k.cor)) ? str(k.cor).toUpperCase() : null, recursos: lista(k.recursos).slice(0, 8) } : undefined;
    return { tipo: "proposta", projeto, nome, presets, itens, editor: http(j.editor), estado_url: http(j.estado_url), miniaturas_desde: str(j.miniaturas_desde) || undefined, ...(kit ? { kit } : {}), ...etapa };
  }
  if (j.tipo === "montagem") {
    const cenas = (Array.isArray(j.cenas) ? j.cenas : []).map((c: Record<string, unknown>) => ({ nome: str(c?.nome), inicio: num(c?.inicio), fim: num(c?.fim) }))
      .filter((c): c is CenaDoCartao => !!c.nome && c.inicio !== null && c.fim !== null && c.fim > c.inicio);
    if (!cenas.length) return null;
    return {
      tipo: "montagem", projeto, nome, duracao: num(j.duracao) ?? cenas[cenas.length - 1].fim, cenas,
      apoios: (Array.isArray(j.apoios) ? j.apoios : []).map((a: Record<string, unknown>) => ({ inicio: num(a?.inicio) ?? 0, fim: num(a?.fim) ?? 0, motivo: str(a?.motivo) || undefined })),
      perguntas: lista(j.perguntas), avisos: lista(j.avisos),
      fora: (Array.isArray(j.fora) ? j.fora : []).map((f: Record<string, unknown>) => ({ texto: str(f?.texto), motivo: str(f?.motivo) })).filter((f) => f.texto),
      estado_url: http(j.estado_url), editor: http(j.editor), conferido: lista(j.conferido), ...(j.direto === true ? { direto: true } : {}), ...etapa,
    };
  }
  if (j.tipo === "ganchos") {
    const opcoes = (Array.isArray(j.opcoes) ? j.opcoes : []).map((o: Record<string, unknown>) => ({ letra: o?.letra === "B" ? "B" as const : "A" as const, nome: str(o?.nome), descricao: str(o?.descricao), url: http(o?.url) ?? "" }))
      .filter((o) => o.url && o.nome);
    if (opcoes.length !== 2 || opcoes[0].letra === opcoes[1].letra) return null;
    return { tipo: "ganchos", projeto, nome, ate: num(j.ate) ?? undefined, editor: http(j.editor), opcoes };
  }
  if (j.tipo === "amostra" || j.tipo === "final") {
    const url = http(j.url);
    if (!url) return null;
    const jan = j.janela as Record<string, unknown> | null | undefined;
    return { tipo: j.tipo, projeto, nome, url, editor: http(j.editor), conferido: lista(j.conferido), ...etapa,
      janela: jan && num(jan.de) !== null && num(jan.ate) !== null ? { de: num(jan.de)!, ate: num(jan.ate)! } : null };
  }
  return null;
}

export const fmtSeg = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Endereço do projeto no serviço do dn.estudio, tirado do link do editor (…/a/<assinatura>/<projeto>). */
export function servicoDoEditor(editor?: string): string | undefined {
  if (!editor) return undefined;
  try {
    const caminho = new URL(editor, "http://x").searchParams.get("projeto") ?? "";
    return /^https?:\/\/.+\/a\/[^/]+\/[a-z0-9-]+\/projeto\.json$/.test(caminho) ? caminho.replace(/\/projeto\.json$/, "") : undefined;
  } catch { return undefined; }
}

/** A conversa em que a pessoa está, para o projeto lembrar de onde veio (só chat de agente ou de projeto). */
export function conversaAtual(loc: { pathname: string; search: string }): { chat: string; agente?: string } | null {
  const q = new URLSearchParams(loc.search);
  // Gaveta do chat dentro do editor do dn.estudio (15/10): a conversa vem em ?chat=/chat?agent=cora.
  // Antes voltava null e o vídeo mandado dali nascia sem origem: a análise acabava e o mind não era avisado.
  if (loc.pathname.startsWith("/estudio")) {
    const daGaveta = q.get("chat");
    if (!daGaveta || !/^\/(chat|projetos)(\/|\?|$)/.test(daGaveta)) return null;
    const [caminho, busca = ""] = daGaveta.split("?");
    return conversaAtual({ pathname: caminho, search: busca ? `?${busca}` : "" });
  }
  if (!/^\/(chat|projetos)(\/|$)/.test(loc.pathname)) return null;
  const chat = loc.pathname.startsWith("/chat") ? (q.get("agent") ? `/chat?agent=${q.get("agent")}` : q.get("channel") ? `/chat?channel=${q.get("channel")}` : "/chat") : loc.pathname;
  return { chat, agente: q.get("agent") ?? undefined };
}

/** Quando o link assinado do dn.estudio vence (…/a/<expira>.<escopo>.<assinatura>/…); null se não é link do dn.estudio. */
export function expiraEm(url?: string): number | null {
  const m = /\/a\/(\d+)\.[le]\.[^/]+\/[a-z0-9-]{3,64}(\/|$)/.exec(url ?? "");
  return m ? Number(m[1]) * 1000 : null;
}
/** Vencido ou vencendo no próximo minuto. */
export const linkVencido = (url?: string, agora = Date.now()) => { const e = expiraEm(url); return e !== null && e < agora + 60_000; };
/** O mesmo arquivo com o endereço novo do projeto (base = …/a/<assinatura nova>/<projeto>). */
export function trocarBase(url: string, base: string): string {
  return url.replace(/^.*?\/a\/[^/]+\/[a-z0-9-]{3,64}(?=\/|$)/, base);
}
