/* Linha do tempo calculada a partir do projeto (02/10): onde cada pedaço, apoio,
   efeito, nota e palavra da legenda cai no vídeo final. O projeto guarda só a
   receita (tempos da mídia + âncoras); isto aqui é o que o editor desenha e o
   que o motor renderiza. Também resolve o estilo de cada pedaço (preset +
   mudanças do vídeo inteiro < cena < pedaço). */
import { EMENDA_A_MOLDURA, RECEITAS, itemDoQuadro, parametrosEfetivos, precisaDoRosto } from "./efeitos";
import { pecasDaMetafora } from "./metaforas-3d";
import { noQuadro, rostoInterpolado, rostoNaMidia } from "./rosto";
import type { Apoio, Efeito, Enquadramento, Nota, PapelDaPalavra, Pedaco, Projeto, Som, Transicao } from "./projeto";
import { FONTES_LIVRES, presetEfetivo } from "./presets";

export interface PedacoNoTempo { id: string; cena: string; midia: string; de: number; ate: number; inicio: number; fim: number; enquadramento: Enquadramento; transicao?: Transicao; volume?: number; velocidade?: number }

/* Velocidade da fala (05/10): um pedaço a 1,5× ocupa (ate − de) / 1,5 no vídeo final.
   `de`/`ate` continuam em segundos da MÍDIA; `inicio`/`fim` são do vídeo final.
   Toda conversão entre os dois passa por estas funções (nunca "p.de + (t − p.inicio)" direto). */
export const velocidadeDe = (p: { velocidade?: number }) => (p.velocidade && p.velocidade > 0 ? p.velocidade : 1);
/** Segundo da mídia que aparece no instante `t` do vídeo final, dentro do pedaço. */
export const midiaEm = (p: { de: number; inicio: number; velocidade?: number }, t: number) => p.de + (t - p.inicio) * velocidadeDe(p);
/** Instante do vídeo final em que o segundo `mt` da mídia aparece, dentro do pedaço. */
export const tempoEm = (p: { de: number; inicio: number; velocidade?: number }, mt: number) => p.inicio + (mt - p.de) / velocidadeDe(p);
/** Quanto o pedaço dura no vídeo final. */
export const duracaoNoVideo = (p: { de: number; ate: number; velocidade?: number }) => (p.ate - p.de) / velocidadeDe(p);
export interface ApoioNoTempo extends Apoio { inicio: number; fim: number }
export interface EfeitoNoTempo extends Efeito { inicio: number; fim: number }
export interface NotaNoTempo extends Nota { tempo: number }
export interface SomNoTempo extends Som { inicio: number; fim: number }
export interface PalavraNoTempo { midia: string; de_midia: number; ate_midia: number; inicio: number; fim: number; texto: string; pedaco: string; corrigida: boolean; destaque: boolean; papel?: PapelDaPalavra;
  desloc?: number; estica?: number; // tempo do bloco que começa nesta palavra (arrastado na faixa Texto)
  pos?: { x: number; y: number }; // lugar próprio do bloco que começa nesta palavra (11/10)
  pessoa?: string } // quem fala (17/10): das vozes cadastradas, pelos falantes da mídia
export interface CenaNoTempo { id: string; nome: string; estado: string; inicio: number; fim: number }

export interface LinhaDoTempo {
  duracao: number;
  cenas: CenaNoTempo[];
  pedacos: PedacoNoTempo[];
  apoios: ApoioNoTempo[];
  efeitos: EfeitoNoTempo[];
  notas: NotaNoTempo[];
  sons: SomNoTempo[];
  legenda: PalavraNoTempo[];
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** Para cada item da lista, o segundo (contado do início do efeito) em que a fala diz a 1ª palavra que importa do
    item ("Novo roteiro" → "roteiro"), na ordem; null = a fala não diz (o item segue o ritmo de 0,5 s). */
export function temposDosItens(itens: string[], fala: { texto: string; inicio: number }[], inicio: number): (number | null)[] {
  let desde = 0;
  return itens.slice(0, 5).map((item) => {
    const chaves = item.split(/\s+/).map(semAcento).filter((w) => w.length >= 4);
    if (!chaves.length) return null;
    const raiz = (w: string) => w.slice(0, Math.min(w.length, 5));
    const k = fala.findIndex((w, i) => i >= desde && chaves.some((c) => semAcento(w.texto).startsWith(raiz(c))));
    if (k < 0) return null;
    desde = k + 1;
    return Math.round(Math.max(0.3, fala[k].inicio - inicio) * 1000) / 1000;
  });
}

export function linhaDoTempo(p: Projeto): LinhaDoTempo {
  const c = p.conteudo;
  const inicioDe = new Map<string, PedacoNoTempo>();
  let t = 0;
  const pedacos = c.pedacos.map((x: Pedaco) => {
    const dur = duracaoNoVideo(x);
    const item: PedacoNoTempo = { id: x.id, cena: x.cena, midia: x.midia, de: x.de, ate: x.ate, inicio: r3(t), fim: r3(t + dur), enquadramento: x.enquadramento, ...(x.transicao ? { transicao: x.transicao } : {}), ...(x.volume !== undefined ? { volume: x.volume } : {}), ...(x.velocidade && x.velocidade !== 1 ? { velocidade: x.velocidade } : {}) };
    inicioDe.set(x.id, item);
    t += dur;
    return item;
  });
  const duracao = r3(t);
  const noTempo = (ancora: string, desloc: number) => r3((inicioDe.get(ancora)?.inicio ?? 0) + desloc);

  const apoios = c.apoios.map((a) => {
    const inicio = noTempo(a.ancora, a.deslocamento);
    return { ...a, inicio, fim: r3(Math.min(duracao, inicio + (a.ate - a.de))) };
  }).sort((a, b) => a.inicio - b.inicio);
  const efeitos = c.efeitos.map((e) => {
    // barra de progresso: vale o vídeo inteiro, onde quer que esteja presa
    if (RECEITAS[e.receita]?.inteira) return { ...e, inicio: 0, fim: duracao };
    const inicio = noTempo(e.ancora, e.deslocamento);
    const fim = r3(Math.min(duracao, inicio + e.duracao));
    // bolinha de quem fala (06/10): o vídeo por cima mostra o trecho da fala embaixo, no mesmo segundo
    const pp = e.parametros as Record<string, unknown>;
    if ((e.receita === "video" && (pp?.da_fala === true || pp?.da_fala === "sim")) || (e.receita === "janela-apresentador" && !pp?.midia)) {
      const sob = pedacos.find((x) => inicio >= x.inicio - 0.001 && inicio < x.fim) ?? pedacos[pedacos.length - 1];
      if (sob) return { ...e, inicio, fim, parametros: { ...pp, midia: sob.midia, inicio_midia: r3(midiaEm(sob, inicio)) } };
    }
    return { ...e, inicio, fim };
  }).sort((a, b) => a.inicio - b.inicio);
  const notas = c.notas.map((n) => ({ ...n, tempo: noTempo(n.ancora, n.deslocamento) })).sort((a, b) => a.tempo - b.tempo);
  const sons = (c.sons ?? []).map((s) => {
    const inicio = noTempo(s.ancora, s.deslocamento);
    return { ...s, inicio, fim: r3(Math.min(duracao, inicio + (s.ate - s.de))) };
  }).filter((s) => s.fim > s.inicio).sort((a, b) => a.inicio - b.inicio);

  // Legenda: palavras da fala que caem dentro de algum pedaço, já no tempo final.
  const correcao = new Map(c.correcoes.map((x) => [`${x.midia}@${x.de.toFixed(2)}`, x]));
  const midias = new Map(p.midias.map((m) => [m.id, m]));
  const legenda: PalavraNoTempo[] = [];
  for (const x of pedacos) {
    for (const w of midias.get(x.midia)?.transcricao ?? []) {
      const meio = (w.de + w.ate) / 2;
      if (w.de < x.de - 0.05 || meio >= x.ate) continue;
      const chave = `${x.midia}@${w.de.toFixed(2)}`;
      const k = correcao.get(chave);
      const texto = k?.texto !== undefined ? k.texto : w.texto.trim();
      if (!texto) continue;
      const pessoa = midias.get(x.midia)?.falantes?.find((f) => meio >= f.de && meio < f.ate)?.pessoa;
      legenda.push({ midia: x.midia, de_midia: w.de, ate_midia: Math.min(w.ate, x.ate), inicio: r3(tempoEm(x, Math.max(x.de, w.de))), ...(pessoa ? { pessoa } : {}),
        fim: r3(tempoEm(x, Math.min(w.ate, x.ate))), texto, pedaco: x.id,
        corrigida: k?.texto !== undefined, destaque: !!k?.destaque, ...(k?.destaque && k.papel ? { papel: k.papel } : {}), ...(k?.desloc ? { desloc: k.desloc } : {}), ...(k?.estica ? { estica: k.estica } : {}), ...(k?.pos ? { pos: k.pos } : {}) });
    }
  }

  // lista que se marca (15/10): cada item marca quando é dito, não a cada 0,5 s (só quando ninguém pôs os tempos)
  for (const e of efeitos) {
    const pp = (e.parametros ?? {}) as Record<string, unknown>;
    // parede de palavras (15/10): cada palavra troca quando é dita, com a mesma conta
    const lista = e.receita === "checklist" && Array.isArray(pp.itens) ? pp.itens.map(String)
      // moldura + quadro (21/11): cada item entra quando é dito ("lampada: Ideia" procura "Ideia")
      // metáfora em 3D (21/11): cada peça acende quando a fala diz o nome dela ou o que ela significa
      : e.receita === "metafora-3d" ? pecasDaMetafora(String(pp.objeto ?? "carro"), String(pp.pecas ?? RECEITAS["metafora-3d"].padrao.pecas ?? "")).map((x) => `${x.nome} ${x.valor}`)
      : e.receita === "moldura-cartoes" ? (Array.isArray(pp.itens) ? pp.itens : RECEITAS["moldura-cartoes"].padrao.itens ?? []).map((x) => itemDoQuadro(String(x)).texto)
      : e.receita === "parede-palavras" ? String(pp.palavras ?? "").split("|").map((x) => x.trim()).filter(Boolean)
      : e.receita === "celular-3d" ? String(pp.toques ?? "").split("|").map((x) => x.trim()).filter(Boolean)
      // passo 2 (16/10): cada cartão cai e cada plaquinha aparece quando é dita
      : e.receita === "pilha-cartoes" ? String(pp.cartoes ?? "").split("|").map((x) => x.trim()).filter(Boolean)
      : e.receita === "plaquinhas" ? String(pp.rotulos ?? "").split("|").map((x) => x.trim()).filter(Boolean)
      : e.receita === "cartoes-ligados" ? String(pp.cartoes ?? "").split("|").map((x) => x.trim()).filter(Boolean) : null;
    if (!lista?.length || Array.isArray(pp.tempos)) continue;
    const tempos = temposDosItens(lista, legenda.filter((w) => w.inicio >= e.inicio - 0.3 && w.inicio < e.fim), e.inicio);
    if (tempos.some((t) => t !== null)) e.parametros = { ...pp, tempos };
  }

  // emenda (21/11, estilo aula): moldura que começa onde a anterior acaba, com a mesma janela, não volta à tela cheia
  // entre as duas; só o quadro troca (efeitos.ts: progressoDaJanela)
  const comJanela = efeitos.filter((e) => EMENDA_A_MOLDURA.has(e.receita) && RECEITAS[e.receita]?.janela && e.fim > e.inicio);
  const janelaDe = (e: (typeof efeitos)[number]) => JSON.stringify(RECEITAS[e.receita].janela!(parametrosEfetivos(e.receita, e.parametros as Record<string, unknown>)));
  for (const e of comJanela) {
    const { _emenda_inicio: _a, _emenda_fim: _b, ...pp } = (e.parametros ?? {}) as Record<string, unknown>;
    e.parametros = pp;
  }
  // cena cheia (sem pessoa): embaixo não há nada para ver, então folga curta é buraco, e no fim do vídeo ela segura
  const FOLGA = 0.5, cheia = (e: (typeof efeitos)[number]) => (e.parametros as Record<string, unknown>)?.arranjo === "cheia";
  for (const a of comJanela.filter(cheia)) {
    const depois = efeitos.some((b) => b !== a && !RECEITAS[b.receita]?.inteira && b.fim > a.fim);
    if (depois || duracao - a.fim > FOLGA) continue;
    a.fim = duracao;
    a.parametros = { ...(a.parametros as Record<string, unknown>), _emenda_fim: true };
  }
  for (const a of comJanela) for (const b of comJanela) {
    if (a === b || Math.abs(b.inicio - a.fim) > (cheia(a) && cheia(b) ? FOLGA : 0.05) || janelaDe(a) !== janelaDe(b)) continue;
    // encostados de verdade: sem buraco (piscaria a tela cheia) nem sobra (as duas janelas somariam no motor)
    a.fim = b.inicio;
    a.parametros = { ...(a.parametros as Record<string, unknown>), _emenda_fim: true };
    b.parametros = { ...(b.parametros as Record<string, unknown>), _emenda_inicio: true };
  }

  // kit do vídeo (14/11): cada efeito leva a letra e a cor do kit; quem desenha usa quando o efeito não escolheu a dele
  // (efeitos.ts: parametrosEfetivos e trocarFonte; motion.ts: montarMotion). Sem kit, tira o que tiver sobrado.
  const kit = kitDoProjeto(p);
  for (const e of efeitos) {
    const { kit_fonte: _f, kit_cor: _c, ...pp } = (e.parametros ?? {}) as Record<string, unknown>;
    if (kit) e.parametros = { ...pp, kit_fonte: kit.familia, ...(kit.cor ? { kit_cor: kit.cor } : {}) };
    else if (_f !== undefined || _c !== undefined) e.parametros = pp;
  }

  // efeito que precisa saber onde está o rosto (15/10): holofote e apagão (a luz) e os de texto/cartão (desviam dele)
  for (const e of efeitos) {
    const pp = (e.parametros ?? {}) as Record<string, unknown>;
    if (!precisaDoRosto(e.receita) || pp.rosto) continue;
    const ped = pedacos.find((x) => e.inicio >= x.inicio - 0.001 && e.inicio < x.fim);
    const m = ped && p.midias.find((x) => x.id === ped.midia);
    if (!ped || !m?.rostos?.length) continue;
    const t = Math.min(ped.fim - 0.01, e.inicio + Math.min(0.5, (e.fim - e.inicio) / 2));
    const caixa = rostoNaMidia(m, midiaEm(ped, t));
    if (!caixa) continue;
    const frac = ped.fim > ped.inicio ? Math.max(0, Math.min(1, (t - ped.inicio) / (ped.fim - ped.inicio))) : 0;
    const zoom = ped.enquadramento.zoom + ((ped.enquadramento.zoom_fim ?? ped.enquadramento.zoom) - ped.enquadramento.zoom) * frac;
    const r = noQuadro(caixa, m, p.saida, ped.enquadramento, zoom);
    e.parametros = { ...pp, rosto: { x: r3(r.x), y: r3(r.y), w: r3(r.w), h: r3(r.h) } };
  }

  // rastreio (16/10): o rosto a cada 0,1 s do efeito, no quadro final ([dt, x, y, w, h], dt desde o início do
  // efeito) — a etiqueta no corpo, os cartões ligados e as plaquinhas seguem a pessoa
  for (const e of efeitos) {
    if (!RECEITAS[e.receita]?.rastreia) continue;
    const trilha: number[][] = [];
    for (let t = e.inicio; t <= e.fim + 1e-6; t += 0.1) {
      const ped = pedacos.find((x) => t >= x.inicio - 0.001 && t < x.fim);
      const m = ped && p.midias.find((x) => x.id === ped.midia);
      if (!ped || !m?.rostos?.length) continue;
      const caixa = rostoInterpolado(m, midiaEm(ped, t));
      if (!caixa) continue;
      const frac = ped.fim > ped.inicio ? Math.max(0, Math.min(1, (t - ped.inicio) / (ped.fim - ped.inicio))) : 0;
      const zoom = ped.enquadramento.zoom + ((ped.enquadramento.zoom_fim ?? ped.enquadramento.zoom) - ped.enquadramento.zoom) * frac;
      const q = noQuadro(caixa, m, p.saida, ped.enquadramento, zoom);
      trilha.push([r3(t - e.inicio), r3(q.x), r3(q.y), r3(q.w), r3(q.h)]);
    }
    if (trilha.length) e.parametros = { ...(e.parametros ?? {}), trilha };
  }

  const cenas = c.cenas.map((cena) => {
    const meus = pedacos.filter((x) => x.cena === cena.id);
    return { id: cena.id, nome: cena.nome, estado: cena.estado, inicio: meus[0]?.inicio ?? 0, fim: meus[meus.length - 1]?.fim ?? 0 };
  });

  return { duracao, cenas, pedacos, apoios, efeitos, notas, sons, legenda };
}

/** Estilo valendo num pedaço: mudanças do vídeo inteiro, depois da cena, depois do pedaço.
    O preset em si (valores de base) é resolvido por quem desenha (editor e motor). */
/** Cor "viva" (serve de destaque): não é branco, preto nem cinza. */
export function corViva(hex: string): boolean {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  return d > 0 && d / (1 - Math.abs(2 * l - 1)) >= 0.3 && l <= 0.9 && l >= 0.12;
}

/** O kit do vídeo resolvido (14/11): a letra e a cor de destaque que os efeitos e as cenas herdam. null = projeto sem
    kit (os de antes), nada muda. `fonte` "legenda" = a família da legenda do vídeo; `cor` null = a legenda não tem cor
    de destaque viva e ninguém escolheu uma: cada efeito fica com a cor dele. */
export interface KitEfetivo { fonte: string; familia: string; cor: string | null; recursos: string[] }
export function kitDoProjeto(p: Projeto): KitEfetivo | null {
  const k = p.conteudo.estilo.kit;
  if (!k) return null;
  const e = estiloDoPedaco(p, p.conteudo.pedacos[0]?.id ?? "");
  const leg = presetEfetivo(e.preset, e.propriedades).legenda;
  const livre = k.fonte && k.fonte !== "legenda" ? FONTES_LIVRES.find((f) => f.id === k.fonte) : undefined;
  const escolhida = k.cor && /^#[0-9a-f]{6}$/i.test(k.cor) ? k.cor : null;
  const cor = escolhida ?? (corViva(leg.destaque.cor) ? leg.destaque.cor : null);
  return { fonte: livre ? livre.id : "legenda", familia: (livre?.fonte ?? leg.fonte).familia, cor: cor ? cor.toUpperCase() : null, recursos: k.recursos ?? [] };
}

export function estiloDoPedaco(p: Projeto, pedacoId: string): { preset: string; propriedades: Record<string, Record<string, unknown>> } {
  const pedaco = p.conteudo.pedacos.find((x) => x.id === pedacoId);
  const peso = { projeto: 0, cena: 1, pedaco: 2 } as const;
  const vale = p.conteudo.estilo.mudancas
    .filter((m) => m.alcance.tipo === "projeto"
      || (m.alcance.tipo === "cena" && m.alcance.id === pedaco?.cena)
      || (m.alcance.tipo === "pedaco" && m.alcance.id === pedacoId))
    .map((m, i) => ({ m, i }))
    .sort((a, b) => peso[a.m.alcance.tipo] - peso[b.m.alcance.tipo] || a.i - b.i);
  const propriedades: Record<string, Record<string, unknown>> = {};
  for (const { m } of vale) for (const [g, v] of Object.entries(m.propriedades)) propriedades[g] = { ...propriedades[g], ...v };
  return { preset: p.conteudo.estilo.preset, propriedades };
}
