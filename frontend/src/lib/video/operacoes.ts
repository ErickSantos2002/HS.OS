/* Operações do projeto de vídeo (02/10). É a ÚNICA forma de mudar um projeto:
   o editor (você arrastando, apagando, trocando preset) e a Cora (pelo chat)
   chamam estas mesmas funções. Cada operação vira um passo no histórico com o
   antes e o depois de cada item tocado, e qualquer passo pode ser desfeito por
   qualquer um — desde que nenhum passo posterior ainda valendo tenha mexido no
   mesmo item (aí o desfazer recusa e diz qual passo atrapalha). */
import {
  lerProjeto, problemasDoProjeto, nomeDeMidiaValido, PAPEIS_DA_PALAVRA, type PapelDaPalavra,
  type Alcance, type Apoio, type Capa, type Cena, type Conteudo, type Efeito, type Enquadramento, type KitDoVideo,
  type Midia, type Musica, type Nota, type Palavra, type Passo, type Pedaco, type Projeto, type Transicao,
} from "./projeto";
import { RECEITAS } from "./efeitos";
import { MODELOS_DE_MOTION } from "./motion";
import { FONTES_LIVRES, PRESETS } from "./presets";
import { duracaoNoVideo, kitDoProjeto, linhaDoTempo, velocidadeDe } from "./linha-do-tempo";

const NOME_DO_PAPEL: Record<PapelDaPalavra, string> = { numero: "número", nome: "nome", enfase: "ênfase", cta: "palavra do comente" };
import { TRANSICOES } from "./transicoes";
import { ESTILOS_DE_VIDEO, type EstiloDeVideo } from "./estilos-de-video";
import { ESTILOS_DE_EDICAO, efeitosDoEstilo, pacoteDeVideo, palavrasChave, tituloDaCapa } from "./estilos-de-edicao";
import { sonsAutomaticos, SONS_DE_EFEITO } from "./sons";

type NovoPedaco = { midia: string; de: number; ate: number; enquadramento?: Partial<Enquadramento>; motivo?: string };

export type Operacao =
  | { tipo: "montar"; cenas: { nome: string; motivo?: string; pedacos: NovoPedaco[] }[] }
  | { tipo: "reordenar_cena"; cena: string; posicao: number }
  | { tipo: "estado_da_cena"; cena: string; estado: Cena["estado"] }
  | { tipo: "trocar_take"; pedaco: string; midia: string; de: number; ate: number }
  | { tipo: "aparar"; pedaco: string; de?: number; ate?: number }
  | { tipo: "dividir"; pedaco: string; em: number }
  | { tipo: "apagar_fala"; midia: string; de: number; ate: number }
  | { tipo: "remover"; id: string; levar?: boolean } // levar (pedaço): o que está preso a ele sai junto, em vez de ir para o vizinho
  | { tipo: "por_apoio"; ancora: string; deslocamento: number; midia: string; de: number; ate: number;
      enquadramento?: Partial<Enquadramento>; modo?: Apoio["modo"]; janela?: Apoio["janela"]; motivo?: string }
  | { tipo: "enquadrar"; alvo: string; enquadramento: Partial<Enquadramento> }
  | { tipo: "mover"; id: string; ancora: string; deslocamento: number }
  | { tipo: "transicao"; pedaco: string; transicao: Transicao | null }
  | { tipo: "efeito"; ancora: string; deslocamento: number; duracao: number; receita: string;
      parametros?: Record<string, unknown>; motivo?: string; camada?: number }
  | { tipo: "aplicar_estilo"; alcance: Alcance; propriedades: Record<string, Record<string, unknown>> }
  | { tipo: "trocar_preset"; preset: string; manter_mudancas?: boolean }
  | { tipo: "corrigir_legenda"; midia: string; de: number; texto?: string; destaque?: boolean; papel?: PapelDaPalavra | "nenhum" }
  | { tipo: "falantes_da_midia"; midia: string; falantes: { de: number; ate: number; pessoa: string }[] } // quem fala (17/10): o serviço identifica pelas vozes cadastradas
  | { tipo: "corrigir_falante"; midia: string; de: number; ate: number; pessoa: string } // "aqui quem fala é o Carlos" (17/10)
  | { tipo: "rostos_da_midia"; midia: string; rostos: number[][]; largura?: number; altura?: number } // onde está o rosto (15/10): o serviço mede e grava (com as medidas já do jeito que o vídeo aparece)
  | { tipo: "alternar_enquadramento"; forca: number } // trecho sim, trecho não mais fechado (parece outra câmera); 0 desliga
  | { tipo: "texto_do_bloco"; palavras: { midia: string; de: number; texto: string }[] } // bloco da legenda reescrito na prévia (um passo só)
  | { tipo: "ajustar_efeito"; id: string; duracao?: number; parametros?: Record<string, unknown>; camada?: number }
  | { tipo: "musica"; musica: Musica | null }
  | { tipo: "volume"; alvo: string; volume: number } // alvo: "voz" (a faixa inteira), "musica" ou id de um pedaço
  | { tipo: "trocar_transcricao"; midia: string; de: number; ate: number; palavras: Palavra[] } // trecho transcrito de novo (acao retranscrever)
  | { tipo: "tempo_da_legenda"; midia: string; de: number; desloc?: number; estica?: number } // bloco que começa na palavra (midia, de)
  | { tipo: "velocidade"; alvo: string; velocidade: number } // alvo: "voz" (todos os pedaços), uma cena ou um pedaço; 1 a 2 (voz sem ficar fina)
  | { tipo: "remover_midia"; midia: string }
  | { tipo: "por_som"; ancora: string; deslocamento: number; midia: string; de: number; ate: number; volume?: number; auto?: boolean } // narração / som solto / efeito sonoro
  | { tipo: "tirar_sons_automaticos" } // tira de uma vez os efeitos sonoros postos pelo "sons automáticos"
  | { tipo: "ajustar_som"; id: string; de?: number; ate?: number; volume?: number; midia?: string } // midia: trocar o som (efeito sonoro por outro)
  | { tipo: "duplicar"; id: string }
  // trecho novo no vídeo (04/10): um vídeo ou imagem da Mídia entra como trecho, depois de outro (ou no fim);
  // com nova_cena, numa cena própria logo depois da cena daquele trecho (vídeo gerado pela Cora, take extra…)
  | { tipo: "inserir_trecho"; midia: string; de?: number; ate?: number; depois_de?: string; nova_cena?: string } // trecho, apoio, efeito, som ou nota: a cópia entra logo depois do original
  | { tipo: "capa"; capa: Capa | null } // capa do vídeo (quadro ou imagem + título)
  | { tipo: "renomear"; nome: string }
  // lugar de blocos da legenda (11/10): cada um pela 1ª palavra (midia + de); sem x/y o bloco volta ao lugar da legenda toda
  | { tipo: "posicao_da_legenda"; blocos: { midia: string; de: number; x?: number; y?: number }[] } // nome do vídeo (10/10: clique no nome no topo do editor; o agente dá um nome curto)
  | { tipo: "formato"; largura: number; altura: number } // proporção do vídeo final (9:16, 1:1, 4:5, 16:9)
  | { tipo: "estilo_de_video"; estilo: string; pacote?: EstiloDeVideo } // pacote: preset da equipe (vem do serviço)
  | { tipo: "estilo_de_edicao"; estilo: string } // pacote inteiro (legenda, cor, zooms, cenas, sons); "livre" tira o que o estilo pôs
  // kit do vídeo (14/11): a letra e a cor de destaque que os efeitos herdam, e os recursos escolhidos; null tira o kit
  // (o vídeo volta a ter cada efeito com a letra e a cor dele). Campo que não vem fica como está; "" volta ao automático.
  | { tipo: "kit"; kit: { fonte?: string; cor?: string; recursos?: string[] } | null }
  | { tipo: "adicionar_midia"; midia: Omit<Midia, "id" | "etiquetas" | "transcricao"> & Partial<Pick<Midia, "etiquetas" | "transcricao">> }
  | { tipo: "nota"; ancora: string; deslocamento: number; texto: string; ponto?: Nota["ponto"] }
  | { tipo: "resolver_nota"; nota: string }
  | { tipo: "desfazer"; passo: string };

export interface Resultado { projeto: Projeto; passo: Passo; criado?: string }

/** Recurso do kit do vídeo: o id de um efeito ("palavra-gigante") ou de um modelo de cena ("motion:numero"). */
/** Nome da mídia lisa que a máquina cria no vídeo sem gravação (`novo` com `so_motion`, em servico.mjs). */
const FUNDO_SEM_GRAVACAO = "fundo-do-motion.mp4";
export const recursoDoKit = (r: string) => (r.startsWith("motion:") ? !!MODELOS_DE_MOTION[r.slice(7)] : r !== "motion" && !!RECEITAS[r]);

const COLECOES = ["cenas", "pedacos", "apoios", "efeitos", "notas", "correcoes", "sons"] as const;
type Colecao = (typeof COLECOES)[number];
const ORDENADAS: Colecao[] = ["cenas", "pedacos"];
const copia = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** Cada item do conteúdo vira uma chave ("pedacos:p3", "ordem:pedacos", "estilo"; e "midias:m3" para as mídias do projeto). */
function fotografar(p: Projeto): Map<string, string> {
  const c = p.conteudo;
  const m = new Map<string, string>();
  for (const x of p.midias) m.set(`midias:${x.id}`, JSON.stringify(x));
  for (const col of COLECOES) for (const item of c[col] as { id: string }[]) m.set(`${col}:${item.id}`, JSON.stringify(item));
  for (const col of ORDENADAS) m.set(`ordem:${col}`, JSON.stringify((c[col] as { id: string }[]).map((x) => x.id)));
  m.set("estilo", JSON.stringify(c.estilo));
  m.set("musica", JSON.stringify(c.musica));
  m.set("saida", JSON.stringify(p.saida));
  m.set("capa", JSON.stringify(c.capa ?? null));
  m.set("nome", JSON.stringify(p.nome ?? ""));
  return m;
}

function diferenca(a: Map<string, string>, b: Map<string, string>) {
  const antes: Record<string, unknown> = {}, depois: Record<string, unknown> = {};
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    if (a.get(k) === b.get(k)) continue;
    antes[k] = a.has(k) ? JSON.parse(a.get(k)!) : null;
    depois[k] = b.has(k) ? JSON.parse(b.get(k)!) : null;
  }
  return { antes, depois };
}

function restaurar(p: Projeto, valores: Record<string, unknown>) {
  const c = p.conteudo;
  for (const [k, v] of Object.entries(valores)) {
    if (k.startsWith("midias:")) {
      const id = k.slice(7), i = p.midias.findIndex((x) => x.id === id);
      if (v === null) { if (i >= 0) p.midias.splice(i, 1); } else if (i >= 0) p.midias[i] = v as Midia; else p.midias.push(v as Midia);
      continue;
    }
    if (k === "estilo") { c.estilo = v as Conteudo["estilo"]; continue; }
    if (k === "musica") { c.musica = v as Conteudo["musica"]; continue; }
    if (k === "saida") { if (v) p.saida = v as Projeto["saida"]; continue; }
    if (k === "capa") { c.capa = (v as Conteudo["capa"]) ?? null; continue; }
    if (k === "nome") { if (typeof v === "string" && v) p.nome = v; continue; }
    if (k.startsWith("ordem:")) continue;
    const [col, id] = k.split(/:(.*)/s) as [Colecao, string];
    const lista = c[col] as { id: string }[];
    const i = lista.findIndex((x) => x.id === id);
    if (v === null) { if (i >= 0) lista.splice(i, 1); }
    else if (i >= 0) lista[i] = v as { id: string };
    else lista.push(v as { id: string });
  }
  for (const col of ORDENADAS) {
    const ordem = valores[`ordem:${col}`] as string[] | null | undefined;
    if (!ordem) continue;
    const lista = c[col] as { id: string }[];
    const pos = new Map(ordem.map((id, i) => [id, i]));
    lista.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
  }
}

// ---------- ajudantes de montagem

function achar<T extends { id: string }>(lista: T[], id: string, oQue: string): T {
  const x = lista.find((i) => i.id === id);
  if (!x) throw Error(`${oQue} ${id} não existe neste projeto.`);
  return x;
}

// duração no VÍDEO FINAL (com a velocidade da fala): é nela que os deslocamentos das âncoras são medidos
const duracaoDe = (p: Pedaco) => duracaoNoVideo(p);

/** Itens presos a um pedaço (apoios, efeitos, notas). */
function presos(c: Conteudo, pedaco: string) {
  return [...c.apoios, ...c.efeitos, ...c.notas, ...c.sons].filter((x) => x.ancora === pedaco) as (Apoio | Efeito | Nota)[];
}

/** O pedaço vai sumir: o que estava preso a ele passa para o vizinho (o anterior, ou o seguinte). */
function reancorar(c: Conteudo, saindo: string) {
  const i = c.pedacos.findIndex((p) => p.id === saindo);
  const vizinho = c.pedacos[i - 1] ?? c.pedacos[i + 1];
  for (const x of presos(c, saindo)) {
    if (!vizinho) throw Error("Não dá para tirar o último pedaço com notas, apoios ou efeitos presos a ele.");
    x.ancora = vizinho.id;
    x.deslocamento = c.pedacos[i - 1] ? Math.max(0, duracaoDe(vizinho) - 0.01) : 0;
  }
}

function novoId(p: Projeto, prefixo: string) { return `${prefixo}${p.proximo_id++}`; }

/** Corta o pedaço em `em` (segundos da mídia). Devolve o id da segunda metade. */
function cortar(p: Projeto, pedaco: Pedaco, em: number): string {
  const c = p.conteudo;
  if (em <= pedaco.de + 0.01 || em >= pedaco.ate - 0.01) throw Error(`O corte em ${em}s fica fora do pedaço ${pedaco.id}.`);
  const segundo: Pedaco = { ...copia(pedaco), id: novoId(p, "p"), de: em, transicao: undefined };
  delete (segundo as Partial<Pedaco>).transicao;
  const corteNoPedaco = (em - pedaco.de) / velocidadeDe(pedaco);
  pedaco.ate = em;
  c.pedacos.splice(c.pedacos.indexOf(pedaco) + 1, 0, segundo);
  for (const x of presos(c, pedaco.id)) {
    if (x.deslocamento >= corteNoPedaco) { x.ancora = segundo.id; x.deslocamento = +(x.deslocamento - corteNoPedaco).toFixed(3); }
  }
  return segundo.id;
}

/** Tira de um pedaço o trecho [de, ate] da mídia (pode sobrar 0, 1 ou 2 pedaços). */
function tirarTrecho(p: Projeto, pedaco: Pedaco, de: number, ate: number) {
  const c = p.conteudo;
  if (ate <= pedaco.de || de >= pedaco.ate) return;
  if (de <= pedaco.de && ate >= pedaco.ate) { reancorar(c, pedaco.id); c.pedacos.splice(c.pedacos.indexOf(pedaco), 1); return; }
  if (de <= pedaco.de) { aparar(c, pedaco, ate, pedaco.ate); return; }
  if (ate >= pedaco.ate) { aparar(c, pedaco, pedaco.de, de); return; }
  const segundoId = cortar(p, pedaco, ate);
  aparar(c, pedaco, pedaco.de, de);
  void segundoId;
}

function aparar(c: Conteudo, pedaco: Pedaco, de: number, ate: number) {
  if (ate - de < 0.05) throw Error(`O pedaço ${pedaco.id} ficaria sem duração.`);
  const deslocou = (de - pedaco.de) / velocidadeDe(pedaco);
  pedaco.de = +de.toFixed(3); pedaco.ate = +ate.toFixed(3);
  const dur = duracaoDe(pedaco);
  for (const x of presos(c, pedaco.id)) x.deslocamento = +Math.min(Math.max(0, x.deslocamento - deslocou), dur).toFixed(3);
}

/** Pedaços ficam agrupados na ordem das cenas (a ordem dentro da cena é mantida). */
function ordenarPorCena(c: Conteudo) {
  const ordem = new Map(c.cenas.map((x, i) => [x.id, i]));
  c.pedacos = c.pedacos.map((x, i) => ({ x, i }))
    .sort((a, b) => (ordem.get(a.x.cena)! - ordem.get(b.x.cena)!) || a.i - b.i)
    .map((o) => o.x);
}

const enq = (e?: Partial<Enquadramento>): Enquadramento => ({ zoom: 1, foco_x: 0.5, foco_y: 0.5, ...e });

/** Ao aplicar estilo para um alcance largo, as mesmas propriedades somem dos alcances menores
    ("aplicar em todas as legendas" vale mesmo para todas). */
function limparAbaixo(c: Conteudo, alcance: Alcance, props: Record<string, Record<string, unknown>>) {
  const cobre = (a: Alcance) => {
    if (alcance.tipo === "projeto") return a.tipo !== "projeto";
    if (alcance.tipo === "cena" && a.tipo === "pedaco") return c.pedacos.find((x) => x.id === a.id)?.cena === alcance.id;
    return false;
  };
  for (const m of c.estilo.mudancas) {
    if (!cobre(m.alcance)) continue;
    for (const [grupo, valores] of Object.entries(props)) {
      if (!m.propriedades[grupo]) continue;
      for (const k of Object.keys(valores)) delete m.propriedades[grupo][k];
      if (!Object.keys(m.propriedades[grupo]).length) delete m.propriedades[grupo];
    }
  }
  c.estilo.mudancas = c.estilo.mudancas.filter((m) => Object.keys(m.propriedades).length);
}

// ---------- cada operação: muda o rascunho e devolve um resumo legível

function executar(p: Projeto, op: Operacao, autor: string): { resumo: string; criado?: string } {
  const c = p.conteudo;
  switch (op.tipo) {
    case "montar": {
      if (!op.cenas.length) throw Error("A montagem precisa de pelo menos uma cena.");
      c.cenas = []; c.pedacos = []; c.apoios = []; c.efeitos = []; c.notas = [];
      for (const cena of op.cenas) {
        const id = novoId(p, "c");
        c.cenas.push({ id, nome: cena.nome, estado: "a_revisar", ...(cena.motivo ? { motivo: cena.motivo } : {}) });
        for (const x of cena.pedacos) {
          c.pedacos.push({ id: novoId(p, "p"), cena: id, midia: x.midia, de: x.de, ate: x.ate,
            enquadramento: enq(x.enquadramento), criado_por: autor, ...(x.motivo ? { motivo: x.motivo } : {}) });
        }
      }
      return { resumo: `montou ${c.cenas.length} cenas com ${c.pedacos.length} pedaços` };
    }
    case "reordenar_cena": {
      const cena = achar(c.cenas, op.cena, "Cena");
      const pos = Math.max(0, Math.min(op.posicao, c.cenas.length - 1));
      c.cenas.splice(c.cenas.indexOf(cena), 1); c.cenas.splice(pos, 0, cena);
      ordenarPorCena(c);
      return { resumo: `moveu a cena "${cena.nome}" para a posição ${pos + 1}` };
    }
    case "estado_da_cena": {
      const cena = achar(c.cenas, op.cena, "Cena");
      cena.estado = op.estado;
      return { resumo: `marcou a cena "${cena.nome}" como ${op.estado === "aprovada" ? "aprovada" : "a revisar"}` };
    }
    case "trocar_take": {
      const x = achar(c.pedacos, op.pedaco, "Pedaço");
      x.midia = op.midia; aparar(c, x, op.de, op.ate);
      return { resumo: `trocou o take d${oTrecho(c, x).slice(1)}` };
    }
    case "aparar": {
      const x = achar(c.pedacos, op.pedaco, "Pedaço");
      aparar(c, x, op.de ?? x.de, op.ate ?? x.ate);
      return { resumo: `aparou ${oTrecho(c, x)} para ${x.de.toFixed(2)}–${x.ate.toFixed(2)} s` };
    }
    case "dividir": {
      const x = achar(c.pedacos, op.pedaco, "Pedaço");
      const criado = cortar(p, x, op.em);
      return { resumo: `dividiu ${oTrecho(c, x)} em ${op.em.toFixed(2)} s`, criado };
    }
    case "apagar_fala": {
      if (op.ate <= op.de) throw Error("O trecho a apagar precisa ter fim depois do início.");
      const alvos = c.pedacos.filter((x) => x.midia === op.midia && op.de < x.ate && op.ate > x.de);
      if (!alvos.length) throw Error("Esse trecho da fala não está no vídeo.");
      for (const x of alvos) tirarTrecho(p, x, op.de, op.ate);
      if (!c.pedacos.length) throw Error("Apagar esse trecho deixaria o vídeo vazio.");
      const palavras = p.midias.find((m) => m.id === op.midia)?.transcricao
        .filter((w) => w.de >= op.de - 0.05 && w.ate <= op.ate + 0.05).map((w) => w.texto.trim()).join(" ");
      return { resumo: `apagou da fala ${palavras ? `"${palavras}"` : `${op.de.toFixed(2)}–${op.ate.toFixed(2)}s`}` };
    }
    case "remover": {
      for (const col of ["apoios", "efeitos", "notas", "sons", "pedacos"] as const) {
        const lista = c[col] as { id: string }[];
        const i = lista.findIndex((x) => x.id === op.id);
        if (i < 0) continue;
        const qual = descreverItem(c, op.id);
        let junto = 0;
        if (col === "pedacos") {
          if (c.pedacos.length === 1) throw Error("O vídeo precisa de pelo menos um pedaço.");
          // 08/10 (Rodrigo): apagar um trecho do vídeo na tela leva junto o que está nele (efeitos, apoios, notas,
          // sons); o resto do vídeo anda para trás inteiro. Sem levar (agentes, montagem), o preso vai para o vizinho.
          if (op.levar) {
            const ids = new Set(presos(c, op.id).map((x) => x.id));
            junto = ids.size;
            c.apoios = c.apoios.filter((x) => !ids.has(x.id)); c.efeitos = c.efeitos.filter((x) => !ids.has(x.id));
            c.notas = c.notas.filter((x) => !ids.has(x.id)); c.sons = c.sons.filter((x) => !ids.has(x.id));
          } else reancorar(c, op.id);
        }
        lista.splice(lista.findIndex((x) => x.id === op.id), 1);
        if (junto) return { resumo: `removeu ${qual} e o que estava nele (${junto} ${junto === 1 ? "item" : "itens"})` };
        return { resumo: `removeu ${qual}` };
      }
      throw Error(`Nada com o id ${op.id} neste projeto.`);
    }
    case "por_apoio": {
      achar(c.pedacos, op.ancora, "Pedaço");
      const id = novoId(p, "a");
      c.apoios.push({ id, ancora: op.ancora, deslocamento: op.deslocamento ?? 0, midia: op.midia, de: op.de, ate: op.ate,
        enquadramento: enq(op.enquadramento), modo: op.modo ?? "tela_cheia", ...(op.janela ? { janela: op.janela } : {}),
        criado_por: autor, ...(op.motivo ? { motivo: op.motivo } : {}) });
      return { resumo: `pôs uma cena de apoio (${op.de.toFixed(2)}–${op.ate.toFixed(2)}s de ${op.midia}) por cima`, criado: id };
    }
    case "enquadrar": {
      const x = c.pedacos.find((i) => i.id === op.alvo) ?? c.apoios.find((i) => i.id === op.alvo);
      if (!x) throw Error(`Nada com o id ${op.alvo} para enquadrar.`);
      x.enquadramento = enq({ ...x.enquadramento, ...op.enquadramento });
      return { resumo: `ajustou o enquadramento d${descreverItem(c, op.alvo)}` };
    }
    case "mover": {
      // apoio, efeito ou nota arrastado para outro ponto (outra âncora e/ou deslocamento)
      const x = [...c.apoios, ...c.efeitos, ...c.notas, ...c.sons].find((i) => i.id === op.id);
      if (!x) throw Error(`Nada com o id ${op.id} para mover (só apoio, efeito, nota ou som).`);
      const destino = achar(c.pedacos, op.ancora, "Pedaço");
      x.ancora = destino.id;
      x.deslocamento = +Math.max(0, Math.min(op.deslocamento, duracaoDe(destino))).toFixed(3);
      return { resumo: `moveu ${descreverItem(c, op.id)}` };
    }
    case "transicao": {
      const x = achar(c.pedacos, op.pedaco, "Pedaço");
      const tipo = op.transicao ? TRANSICOES[op.transicao.tipo] : undefined;
      if (op.transicao && !tipo) throw Error(`Não conheço a transição "${op.transicao.tipo}". As que existem: ${Object.keys(TRANSICOES).join(", ")}.`);
      // "corte" = sem transição
      if (op.transicao && tipo?.xfade) x.transicao = { tipo: tipo.id, duracao: Math.max(0.1, Math.min(1.5, op.transicao.duracao || tipo.duracao)) };
      else delete x.transicao;
      return { resumo: x.transicao ? `pôs a transição "${tipo!.nome}" na entrada d${oTrecho(c, x).slice(1)}` : `deixou corte seco na entrada d${oTrecho(c, x).slice(1)}` };
    }
    case "efeito": {
      if (!RECEITAS[op.receita]) throw Error(`Não conheço o efeito "${op.receita}". Os que existem: ${Object.keys(RECEITAS).join(", ")}.`);
      const pedaco = achar(c.pedacos, op.ancora, "Pedaço");
      // vídeo sem gravação (o trecho é o fundo liso que a máquina criou): não há pessoa para a moldura
      const semPessoa = op.receita === "cena-pronta" && op.parametros?.arranjo === undefined && p.midias.find((m) => m.id === pedaco.midia)?.nome === FUNDO_SEM_GRAVACAO;
      const id = novoId(p, "e");
      c.efeitos.push({ id, ancora: op.ancora, deslocamento: op.deslocamento ?? 0, duracao: op.duracao, receita: op.receita,
        parametros: { ...(op.parametros ?? {}), ...(semPessoa ? { arranjo: "cheia" } : {}) }, criado_por: autor, ...(op.motivo ? { motivo: op.motivo } : {}),
        ...(Number.isInteger(op.camada) && op.camada! >= 0 ? { camada: Math.min(30, op.camada!) } : {}) });
      return { resumo: `pôs o efeito "${nomeDoEfeito(op.receita, op.parametros as Record<string, unknown>)}"`, criado: id };
    }
    case "aplicar_estilo": {
      if (op.alcance.tipo === "cena") achar(c.cenas, op.alcance.id, "Cena");
      if (op.alcance.tipo === "pedaco") achar(c.pedacos, op.alcance.id, "Pedaço");
      // fonte da legenda pelo nome (05/10, agente): "playfair" vira a fonte (e o itálico, se o estilo usa um na palavra-chave)
      const leg = op.propriedades.legenda as Record<string, unknown> | undefined;
      if (leg && typeof leg.fonte === "string") {
        const base = PRESETS[c.estilo.preset] ?? PRESETS.moderno;
        const l = FONTES_LIVRES.find((x) => x.id === leg.fonte || x.nome.toLowerCase() === String(leg.fonte).toLowerCase());
        if (!l && leg.fonte !== "padrao") throw Error(`Não conheço a fonte "${leg.fonte}". As que existem: ${FONTES_LIVRES.map((x) => x.id).join(", ")} (ou padrao).`);
        const peso = base.legenda.fonte.peso;
        const fonte = !l ? base.legenda.fonte : l.fonte.variavel ? { ...l.fonte, peso } : l.fonte;
        op.propriedades = { ...op.propriedades, legenda: { ...leg, fonte,
          fonte_destaque: !l ? base.legenda.fonte_destaque : base.legenda.fonte_destaque ? (l.italico ? { ...l.italico, peso } : fonte) : undefined } };
      }
      limparAbaixo(c, op.alcance, op.propriedades);
      const id = novoId(p, "s");
      c.estilo.mudancas.push({ id, alcance: op.alcance, propriedades: copia(op.propriedades), por: autor });
      const onde = op.alcance.tipo === "projeto" ? "o vídeo inteiro" : op.alcance.tipo === "cena" ? `a cena ${op.alcance.id}` : `o pedaço ${op.alcance.id}`;
      return { resumo: `mudou ${Object.keys(op.propriedades).join(", ")} para ${onde}`, criado: id };
    }
    case "trocar_preset": {
      c.estilo = { preset: op.preset, mudancas: op.manter_mudancas === false ? [] : c.estilo.mudancas, ...(c.estilo.kit ? { kit: c.estilo.kit } : {}) }; // o kit do vídeo fica
      // 29/11 (Rodrigo: "a legenda dn.ia B não está funcionando o destaque azul"): as legendas da identidade (B e D) só
      // pintam a palavra-chave, e trocar de legenda não marcava nenhuma. Vídeo sem nenhuma marcada ganha uma por frase,
      // como no estilo de edição; a pessoa tira ou troca no painel ("Palavra-chave").
      if (/^(hs|dnia)-/.test(op.preset)) {
        const linha = linhaDoTempo(p);
        if (linha.legenda.length && !linha.legenda.some((w) => w.destaque)) {
          let marcadas = 0;
          for (const w of palavrasChave(linha, PRESETS[op.preset]?.legenda.palavras_por_bloco ?? 4)) { executar(p, { tipo: "corrigir_legenda", midia: w.midia, de: w.de, destaque: true, papel: w.papel }, autor); marcadas++; }
          if (marcadas) return { resumo: `trocou o preset para "${op.preset}" e marcou ${marcadas === 1 ? "1 palavra-chave" : `${marcadas} palavras-chave`}` };
        }
      }
      return { resumo: `trocou o preset para "${op.preset}"` };
    }
    case "trocar_transcricao": {
      // o trecho [de, ate] da fala vem do Whisper de novo (05/10): nas bordas (0,4 s) ficam as palavras antigas,
      // que o trecho curto corta no meio; dentro, as novas, sem invadir a palavra antiga que ficou antes
      const m = p.midias.find((x) => x.id === op.midia);
      if (!m) throw Error(`Mídia ${op.midia} não existe neste projeto.`);
      if (!(op.ate > op.de)) throw Error("O trecho precisa de começo antes do fim.");
      const MARGEM = 0.4, ini = op.de + MARGEM, fim = op.ate - MARGEM, meio = (w: Palavra) => (w.de + w.ate) / 2;
      const fora = m.transcricao.filter((w) => meio(w) < ini || meio(w) >= fim);
      const novas = op.palavras.filter((w) => w.texto.trim() && meio(w) >= ini && meio(w) < fim).map((w) => ({ de: w.de, ate: w.ate, texto: w.texto.trim() }));
      const antesDoTrecho = fora.filter((w) => meio(w) < ini).reduce((t, w) => Math.max(t, w.ate), 0);
      if (novas[0] && novas[0].de < antesDoTrecho) novas[0] = { ...novas[0], de: Math.min(novas[0].ate - 0.05, antesDoTrecho) };
      const tirou = m.transcricao.length - fora.length;
      m.transcricao = [...fora, ...novas].sort((a, b) => a.de - b.de);
      return { resumo: `transcreveu de novo ${op.de.toFixed(1)}–${op.ate.toFixed(1)} s de ${m.nome ?? m.id} (${tirou} → ${novas.length} palavras)` };
    }
    case "tempo_da_legenda": {
      const r3 = (v: number) => Math.round(v * 1000) / 1000;
      let x = c.correcoes.find((k) => k.midia === op.midia && Math.abs(k.de - op.de) < 0.01);
      if (!x) { x = { id: novoId(p, "l"), midia: op.midia, de: op.de }; c.correcoes.push(x); }
      if (op.desloc !== undefined) { const v = r3(Math.max(-10, Math.min(10, op.desloc))); if (v) x.desloc = v; else delete x.desloc; }
      if (op.estica !== undefined) { const v = r3(Math.max(-10, Math.min(30, op.estica))); if (v) x.estica = v; else delete x.estica; }
      // ficou vazia: sai da lista
      if (x.texto === undefined && x.destaque === undefined && !x.papel && !x.desloc && !x.estica && !x.pos) c.correcoes.splice(c.correcoes.indexOf(x), 1);
      return { resumo: !x.desloc && !x.estica ? "devolveu a legenda ao tempo da fala" : `mudou o tempo de um bloco da legenda${x.desloc ? ` (${x.desloc > 0 ? "+" : ""}${x.desloc} s)` : ""}${x.estica ? `, ${x.estica > 0 ? "+" : ""}${x.estica} s na tela` : ""}` };
    }
    case "posicao_da_legenda": {
      if (!op.blocos?.length) throw Error("Diga quais blocos da legenda (midia e de da 1ª palavra de cada um).");
      const r3 = (v: number) => Math.round(Math.max(0.03, Math.min(0.97, v)) * 1000) / 1000;
      let movidos = 0, voltaram = 0;
      for (const b of op.blocos) {
        let x = c.correcoes.find((k) => k.midia === b.midia && Math.abs(k.de - b.de) < 0.01);
        const volta = b.x === undefined || b.y === undefined || !Number.isFinite(Number(b.x)) || !Number.isFinite(Number(b.y));
        if (volta) {
          if (!x?.pos) continue;
          delete x.pos; voltaram++;
          if (x.texto === undefined && x.destaque === undefined && !x.papel && !x.desloc && !x.estica) c.correcoes.splice(c.correcoes.indexOf(x), 1);
          continue;
        }
        if (!x) { x = { id: novoId(p, "l"), midia: b.midia, de: b.de }; c.correcoes.push(x); }
        x.pos = { x: r3(Number(b.x)), y: r3(Number(b.y)) }; movidos++;
      }
      if (!movidos && !voltaram) throw Error("Nenhum bloco da legenda mudou de lugar.");
      const um = (n: number) => (n === 1 ? "um bloco" : `${n} blocos`);
      return { resumo: movidos ? `mudou ${um(movidos)} da legenda de lugar${voltaram ? ` e devolveu ${um(voltaram)} ao lugar da legenda toda` : ""}` : `devolveu ${um(voltaram)} da legenda ao lugar da legenda toda` };
    }
    case "alternar_enquadramento": {
      // 07/10, referência "Claude editou 100%": cada frase num enquadramento (aberto ↔ fechado). Só mexe no que é
      // dele (alternado) ou no que está no padrão; zoom feito à mão fica como está
      const forca = Math.max(0, Math.min(0.6, Number(op.forca) || 0));
      let n = 0;
      c.pedacos.forEach((x, i) => {
        const e = x.enquadramento;
        const meu = !!e.alternado, padrao = !meu && e.zoom === 1 && e.zoom_fim === undefined;
        if (!meu && !padrao) return;
        if (forca > 0 && i % 2 === 1) { x.enquadramento = { ...e, zoom: Math.round((1 + forca) * 100) / 100, foco_y: meu || padrao ? 0.4 : e.foco_y, alternado: true }; n++; }
        else if (meu) { const { alternado: _a, ...resto } = e; x.enquadramento = { ...resto, zoom: 1, foco_y: 0.5 }; }
      });
      return { resumo: forca > 0 ? `alternou o enquadramento em ${n} trechos (${Math.round(forca * 100)}% mais perto)` : "desligou o enquadramento alternado" };
    }
    case "texto_do_bloco": {
      if (!op.palavras?.length) throw Error("Nenhuma palavra para corrigir.");
      for (const w of op.palavras) executar(p, { tipo: "corrigir_legenda", midia: w.midia, de: w.de, texto: w.texto }, autor);
      const novo = op.palavras.map((w) => w.texto).filter(Boolean).join(" ");
      if (!novo) return { resumo: "apagou a legenda de um trecho (a fala e o vídeo ficam)" };
      return { resumo: `reescreveu a legenda: "${novo.slice(0, 60)}"` };
    }
    case "falantes_da_midia": {
      const m = p.midias.find((x) => x.id === op.midia);
      if (!m) throw Error(`Mídia ${op.midia} não existe.`);
      const r2 = (v: number) => Math.round(v * 100) / 100;
      m.falantes = (op.falantes ?? []).filter((f) => Number.isFinite(f.de) && Number.isFinite(f.ate) && f.ate > f.de && typeof f.pessoa === "string" && f.pessoa.trim())
        .map((f) => ({ de: r2(f.de), ate: r2(f.ate), pessoa: f.pessoa.trim().slice(0, 40) }));
      const quem = [...new Set(m.falantes.map((f) => f.pessoa))];
      return { resumo: quem.length ? `identificou quem fala em ${m.nome ?? m.arquivo}: ${quem.join(", ")}` : `não reconheceu nenhuma voz em ${m.nome ?? m.arquivo}` };
    }
    case "corrigir_falante": {
      const m = p.midias.find((x) => x.id === op.midia);
      if (!m) throw Error(`Mídia ${op.midia} não existe.`);
      const pessoa = String(op.pessoa ?? "").trim().slice(0, 40);
      if (!pessoa || !(op.ate > op.de)) throw Error("Diga o trecho (de e ate, em segundos da mídia) e quem fala nele.");
      const r2 = (v: number) => Math.round(v * 100) / 100;
      // o trecho dito passa a ser da pessoa; o que sobra dos trechos que ele cobria continua com quem estava
      const resto = (m.falantes ?? []).flatMap((f) => f.ate <= op.de || f.de >= op.ate ? [f]
        : [...(f.de < op.de ? [{ ...f, ate: op.de }] : []), ...(f.ate > op.ate ? [{ ...f, de: op.ate }] : [])]);
      m.falantes = [...resto, { de: r2(op.de), ate: r2(op.ate), pessoa }].sort((a, b) => a.de - b.de);
      return { resumo: `marcou ${pessoa} falando de ${r2(op.de)} a ${r2(op.ate)} s em ${m.nome ?? m.arquivo}` };
    }
    case "rostos_da_midia": {
      const m = p.midias.find((x) => x.id === op.midia);
      if (!m) throw Error(`Mídia ${op.midia} não existe.`);
      // medidas como o vídeo aparece (celular girado 90°): mídia antiga entrou com largura e altura trocadas
      if (op.largura && op.altura && op.largura > 0 && op.altura > 0) { m.largura = Math.round(op.largura); m.altura = Math.round(op.altura); }
      m.rostos = (op.rostos ?? []).filter((r) => Array.isArray(r) && r.length === 5 && r.every((v) => Number.isFinite(v)))
        .map((r) => r.map((v) => Math.round(v * 1000) / 1000));
      return { resumo: m.rostos.length ? `mediu onde fica o rosto em ${m.nome ?? m.arquivo}` : `não achou rosto em ${m.nome ?? m.arquivo}` };
    }
    case "corrigir_legenda": {
      if (op.texto === undefined && op.destaque === undefined && op.papel === undefined) throw Error("Diga o texto novo, se a palavra é destaque ou o papel dela.");
      if (op.papel !== undefined && op.papel !== "nenhum" && !PAPEIS_DA_PALAVRA.includes(op.papel)) throw Error(`Papel desconhecido: ${op.papel}. Use ${PAPEIS_DA_PALAVRA.join(", ")} ou nenhum.`);
      let x = c.correcoes.find((k) => k.midia === op.midia && Math.abs(k.de - op.de) < 0.01);
      if (!x) { x = { id: novoId(p, "l"), midia: op.midia, de: op.de }; c.correcoes.push(x); }
      if (op.texto !== undefined) x.texto = op.texto;
      if (op.destaque !== undefined) x.destaque = op.destaque;
      // papel (15/10): dar papel marca como destaque; tirar o destaque tira o papel
      if (op.papel === "nenhum" || op.destaque === false) delete x.papel;
      else if (op.papel) { x.papel = op.papel; x.destaque = true; }
      if (op.texto === undefined) {
        if (op.papel && op.papel !== "nenhum") return { resumo: `marcou uma palavra como destaque (${NOME_DO_PAPEL[op.papel]})` };
        return { resumo: op.destaque || (op.papel === "nenhum" && x.destaque) ? "marcou uma palavra como destaque" : "tirou o destaque de uma palavra" };
      }
      return { resumo: op.texto ? `corrigiu a legenda para "${op.texto}"` : "escondeu uma palavra da legenda" };
    }
    case "volume": {
      const v = Math.max(0, Math.min(2, op.volume));
      if (op.alvo === "musica") {
        if (!c.musica) throw Error("Este vídeo não tem música.");
        c.musica = { ...c.musica, volume: v };
        return { resumo: v === 0 ? "silenciou a música" : `pôs a música em ${Math.round(v * 100)}%` };
      }
      const alvos = op.alvo === "voz" ? c.pedacos : [achar(c.pedacos, op.alvo, "Pedaço")];
      for (const x of alvos) { if (v === 1) delete x.volume; else x.volume = v; }
      const qual = op.alvo === "voz" ? "faixa de voz" : `pedaço ${op.alvo}`;
      return { resumo: v === 0 ? `silenciou ${op.alvo === "voz" ? "a" : "o"} ${qual}` : v === 1 ? `devolveu o som ${op.alvo === "voz" ? "da" : "do"} ${qual}` : `pôs ${op.alvo === "voz" ? "a" : "o"} ${qual} em ${Math.round(v * 100)}%` };
    }
    case "velocidade": {
      const v = Math.round(Math.max(0.5, Math.min(2, op.velocidade)) * 100) / 100;
      const alvos = op.alvo === "voz" ? c.pedacos
        : c.cenas.some((x) => x.id === op.alvo) ? c.pedacos.filter((x) => x.cena === op.alvo)
        : [achar(c.pedacos, op.alvo, "Pedaço")];
      if (!alvos.length) throw Error("Não há pedaços para mudar a velocidade.");
      for (const x of alvos) {
        // o que está preso ao pedaço continua no mesmo ponto da fala: o deslocamento (no vídeo final) acompanha
        const fator = velocidadeDe(x) / v;
        for (const preso of presos(c, x.id)) preso.deslocamento = +(preso.deslocamento * fator).toFixed(3);
        if (v === 1) delete x.velocidade; else x.velocidade = v;
      }
      const qual = op.alvo === "voz" ? "a fala inteira" : alvos.length > 1 ? `a cena ${op.alvo}` : `o pedaço ${op.alvo}`;
      return { resumo: v === 1 ? `voltou ${qual} à velocidade normal` : `pôs ${qual} em ${String(v).replace(".", ",")}×` };
    }
    case "ajustar_efeito": {
      const x = achar(c.efeitos, op.id, "Efeito");
      if (op.duracao === undefined && !op.parametros && op.camada === undefined) throw Error("Diga a duração nova, a camada ou o que mudar no efeito.");
      if (op.camada !== undefined) {
        if (!Number.isInteger(op.camada) || op.camada < 0 || op.camada > 30) throw Error("Camada é um número de 0 a 30 (0 = a de baixo).");
        x.camada = op.camada;
      }
      if (op.duracao !== undefined) {
        if (!(op.duracao > 0.05 && op.duracao <= 600)) throw Error("Duração do efeito precisa ficar entre 0,1 e 600 segundos.");
        x.duracao = Math.round(op.duracao * 1000) / 1000;
      }
      // campo com null sai (volta ao padrão da receita)
      // campos da cena animada (29/10): trocar um campo não apaga os outros — junta pela chave (os de fora ficam; um
      // campo com valor null sai). A lista inteira só é trocada com campos_motion_substituir: true. Antes a lista nova
      // substituía a antiga e a Cora apagou os textos ao trocar só a foto.
      const substituir = op.parametros?.campos_motion_substituir === true;
      if (op.parametros) for (const [k, v] of Object.entries(op.parametros)) {
        if (k === "campos_motion_substituir") continue;
        if (v === null) delete x.parametros[k];
        else if (k === "campos_motion" && !substituir && Array.isArray(v) && Array.isArray(x.parametros.campos_motion)) x.parametros.campos_motion = juntarCampos(x.parametros.campos_motion, v);
        else x.parametros[k] = v;
      }
      return { resumo: `ajustou o efeito ${RECEITAS[x.receita]?.nome ?? x.receita} (${x.id})` };
    }
    case "por_som": {
      achar(c.pedacos, op.ancora, "Pedaço");
      const m = achar(p.midias, op.midia, "Mídia");
      if (m.tipo === "imagem") throw Error("Som precisa de um áudio ou vídeo (a narração gravada entra como áudio).");
      if (!(op.ate > op.de)) throw Error("O som precisa de começo e fim (de < ate, em segundos do áudio).");
      const id = novoId(p, "v");
      c.sons.push({ id, ancora: op.ancora, deslocamento: Math.max(0, op.deslocamento), midia: m.id, de: Math.max(0, op.de), ate: op.ate,
        volume: Math.max(0, Math.min(2, op.volume ?? 1)), criado_por: autor, ...(op.auto ? { auto: true } : {}) });
      return { resumo: `pôs o som "${m.nome ?? m.id}" (${(op.ate - op.de).toFixed(1)} s)`, criado: id };
    }
    case "tirar_sons_automaticos": {
      const antes = c.sons.length;
      c.sons = c.sons.filter((x) => !x.auto);
      if (c.sons.length === antes) throw Error("Não há efeitos sonoros automáticos para tirar.");
      return { resumo: `tirou ${antes - c.sons.length} efeitos sonoros automáticos` };
    }
    case "ajustar_som": {
      const x = achar(c.sons, op.id, "Som");
      if (op.midia !== undefined) { const m = achar(p.midias, op.midia, "Mídia"); if (m.tipo === "imagem") throw Error("Som precisa de um áudio."); x.midia = m.id; }
      if (op.de !== undefined) x.de = Math.max(0, op.de);
      if (op.ate !== undefined) x.ate = op.ate;
      if (op.volume !== undefined) x.volume = Math.max(0, Math.min(2, op.volume));
      if (!(x.ate > x.de + 0.05)) throw Error("O som ficaria sem duração.");
      return { resumo: `ajustou o som ${x.id}` };
    }
    case "inserir_trecho": {
      const m = achar(p.midias, op.midia, "Mídia");
      if (m.tipo === "audio") throw Error("Áudio não vira trecho de vídeo: use por_som (narração) ou musica.");
      const de = Math.max(0, op.de ?? 0), ate = op.ate ?? (m.tipo === "imagem" ? de + 3 : m.duracao || de + 3);
      if (!(ate > de + 0.05)) throw Error("O trecho precisa de começo e fim (de < ate, em segundos da mídia).");
      const ref = op.depois_de ? achar(c.pedacos, op.depois_de, "Pedaço") : c.pedacos[c.pedacos.length - 1];
      const novo: Pedaco = { id: novoId(p, "p"), cena: ref?.cena ?? "", midia: m.id, de, ate, enquadramento: enq({}), criado_por: autor };
      if (op.nova_cena || !ref) {
        const cena = { id: novoId(p, "c"), nome: op.nova_cena?.trim() || m.nome || "Trecho novo", estado: "a_revisar" as const };
        const i = ref ? c.cenas.findIndex((x) => x.id === ref.cena) : c.cenas.length - 1;
        c.cenas.splice(i + 1, 0, cena);
        novo.cena = cena.id;
        c.pedacos.push(novo);
        ordenarPorCena(c);
      } else c.pedacos.splice(c.pedacos.indexOf(ref) + 1, 0, novo);
      return { resumo: `pôs ${m.nome ?? m.id} como trecho do vídeo (${(ate - de).toFixed(1)} s)`, criado: novo.id };
    }
    case "duplicar": {
      // a cópia entra logo depois do original; trecho de vídeo empurra o resto para a frente
      const ped = c.pedacos.find((x) => x.id === op.id);
      if (ped) {
        const nova: Pedaco = { ...copia(ped), id: novoId(p, "p") };
        delete (nova as Partial<Pedaco>).transicao;
        c.pedacos.splice(c.pedacos.indexOf(ped) + 1, 0, nova);
        return { resumo: `duplicou o trecho ${ped.id}`, criado: nova.id };
      }
      // onde cada trecho começa no vídeo final, para prender a cópia no trecho certo
      const inicios = new Map<string, number>(); let acc = 0;
      for (const x of c.pedacos) { inicios.set(x.id, acc); acc += duracaoNoVideo(x); }
      const prender = (t: number) => {
        const alvo = [...c.pedacos].reverse().find((x) => (inicios.get(x.id) ?? 0) <= t + 1e-6) ?? c.pedacos[0];
        return { ancora: alvo.id, deslocamento: +Math.max(0, t - (inicios.get(alvo.id) ?? 0)).toFixed(3) };
      };
      const fimDe = (x: { ancora: string; deslocamento: number }, dur: number) => (inicios.get(x.ancora) ?? 0) + x.deslocamento + dur;
      const efe = c.efeitos.find((x) => x.id === op.id);
      if (efe) {
        if (RECEITAS[efe.receita]?.inteira) throw Error("Este efeito já vale o vídeo inteiro.");
        const id = novoId(p, "e");
        c.efeitos.push({ ...copia(efe), id, ...prender(fimDe(efe, efe.duracao)), criado_por: autor });
        return { resumo: `duplicou o efeito ${efe.id}`, criado: id };
      }
      const apo = c.apoios.find((x) => x.id === op.id);
      if (apo) {
        const id = novoId(p, "a");
        c.apoios.push({ ...copia(apo), id, ...prender(fimDe(apo, apo.ate - apo.de)), criado_por: autor });
        return { resumo: `duplicou a tela de apoio ${apo.id}`, criado: id };
      }
      const som = c.sons.find((x) => x.id === op.id);
      if (som) {
        const id = novoId(p, "v");
        c.sons.push({ ...copia(som), id, ...prender(fimDe(som, som.ate - som.de)), criado_por: autor });
        return { resumo: `duplicou o som ${som.id}`, criado: id };
      }
      throw Error(`Nada com o id ${op.id} para duplicar (trecho, apoio, efeito ou som).`);
    }
    case "capa": {
      if (!op.capa) { c.capa = null; return { resumo: "tirou a capa" }; }
      const k = op.capa;
      if (k.midia && p.midias.find((m) => m.id === k.midia)?.tipo !== "imagem") throw Error("A capa por imagem precisa de uma imagem da Mídia.");
      if (k.tempo === undefined && !k.midia) throw Error("Diga o quadro da capa (tempo no vídeo) ou a imagem (midia).");
      const limpa: Capa = { ...(k.midia ? { midia: k.midia } : { tempo: Math.max(0, Math.round(Number(k.tempo) * 1000) / 1000) }),
        ...(k.titulo?.trim() ? { titulo: k.titulo.trim() } : {}), ...(k.destaque?.trim() ? { destaque: k.destaque.trim() } : {}), no_inicio: !!k.no_inicio };
      c.capa = limpa;
      return { resumo: c.capa.midia ? "pôs uma imagem como capa" : `escolheu a capa em ${limpa.tempo?.toFixed(1)} s` };
    }
    case "renomear": {
      const nome = String(op.nome ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
      if (!nome) throw Error("Diga o nome do vídeo.");
      const antes = p.nome;
      p.nome = nome;
      return { resumo: `renomeou o vídeo${antes ? ` de "${antes}"` : ""} para "${nome}"` };
    }
    case "formato": {
      // o enquadramento de cada trecho (foco) segue valendo: o vídeo cobre o quadro novo e o foco escolhe a parte
      const par = (x: number) => Math.round(Number(x) / 2) * 2;
      const w = par(op.largura), h = par(op.altura);
      if (!(w >= 360 && w <= 3840 && h >= 360 && h <= 3840)) throw Error("Formato: largura e altura entre 360 e 3840 (ex.: 1080×1920, 1080×1080, 1080×1350, 1920×1080).");
      p.saida = { ...p.saida, largura: w, altura: h };
      const nome = ({ "1080x1920": "9:16", "1080x1080": "1:1", "1080x1350": "4:5", "1920x1080": "16:9" } as Record<string, string>)[`${w}x${h}`] ?? `${w}×${h}`;
      return { resumo: `mudou o formato para ${nome}` };
    }
    case "musica": {
      c.musica = op.musica;
      const nome = op.musica ? (p.midias.find((m) => m.id === op.musica!.midia)?.nome ?? op.musica.midia) : "";
      return { resumo: op.musica ? `pôs a música "${nome}"` : "tirou a música" };
    }
    case "estilo_de_video": {
      // pacote inteiro num passo só: look, transição nas viradas de cena e barra de progresso (a legenda fica como está)
      const e = op.pacote && op.pacote.id === op.estilo ? op.pacote : ESTILOS_DE_VIDEO[op.estilo];
      if (!e) throw Error(`Não conheço o preset "${op.estilo}". Os que existem: ${Object.keys(ESTILOS_DE_VIDEO).join(", ")} (e os da equipe, no catálogo).`);
      // o look do preset troca o da imagem no vídeo inteiro; legenda, áudio e o resto ficam como estão
      const mudancas = c.estilo.mudancas.map((m) => {
        if (m.alcance.tipo !== "projeto") return m;
        const { imagem: _i, ...resto } = m.propriedades;
        return { ...m, propriedades: resto };
      }).filter((m) => Object.keys(m.propriedades).length);
      mudancas.push({ id: novoId(p, "s"), alcance: { tipo: "projeto" }, propriedades: { imagem: e.imagem && Object.keys(e.imagem).length ? copia(e.imagem) : { look: e.look } }, por: autor });
      c.estilo = { ...c.estilo, mudancas, video: e.id };
      const tipo = TRANSICOES[e.transicao];
      const primeiros = new Set(c.cenas.slice(1).map((cena) => c.pedacos.find((x) => x.cena === cena.id)?.id).filter(Boolean));
      for (const x of c.pedacos) {
        if (!primeiros.has(x.id)) continue;
        if (tipo?.xfade) x.transicao = { tipo: tipo.id, duracao: tipo.duracao }; else delete x.transicao;
      }
      const barra = c.efeitos.find((x) => x.receita === "progresso");
      if (e.progresso && !barra && c.pedacos[0]) {
        c.efeitos.push({ id: novoId(p, "e"), ancora: c.pedacos[0].id, deslocamento: 0, duracao: 1, receita: "progresso", parametros: {}, criado_por: autor });
      } else if (!e.progresso && barra) c.efeitos = c.efeitos.filter((x) => x.receita !== "progresso");
      return { resumo: `aplicou o preset "${e.nome}"` };
    }
    case "kit": {
      if (op.kit === null) { const { kit: _k, ...resto } = c.estilo; c.estilo = resto; return { resumo: "tirou o kit do vídeo (cada efeito volta à letra e à cor dele)" }; }
      const novo: KitDoVideo = { ...(c.estilo.kit ?? {}) };
      if (op.kit.fonte !== undefined) {
        const f = String(op.kit.fonte).trim().toLowerCase();
        if (!f || f === "legenda") delete novo.fonte;
        else if (FONTES_LIVRES.some((x) => x.id === f)) novo.fonte = f;
        else throw Error(`Não conheço a fonte "${op.kit.fonte}". Use "legenda" (a letra da legenda do vídeo) ou uma destas: ${FONTES_LIVRES.map((x) => x.id).join(", ")}.`);
      }
      if (op.kit.cor !== undefined) {
        const cor = String(op.kit.cor).trim();
        if (!cor || cor.toLowerCase() === "legenda") delete novo.cor;
        else if (/^#[0-9a-f]{6}$/i.test(cor)) novo.cor = cor.toUpperCase();
        else throw Error(`A cor do kit é "legenda" (a cor de destaque da legenda) ou #RRGGBB; veio "${op.kit.cor}".`);
      }
      if (op.kit.recursos !== undefined) {
        const lista = [...new Set(op.kit.recursos.map((r) => String(r).trim()).filter(Boolean))];
        const fora = lista.filter((r) => !recursoDoKit(r));
        if (fora.length) throw Error(`Recurso que não existe no catálogo: ${fora.join(", ")}. Use o id do efeito (ex.: palavra-gigante) ou motion:<modelo> (ex.: motion:numero).`);
        if (lista.length) novo.recursos = lista.slice(0, 16); else delete novo.recursos;
      }
      c.estilo = { ...c.estilo, kit: novo };
      const k = kitDoProjeto(p)!;
      return { resumo: `kit do vídeo: letra ${k.familia}${k.fonte === "legenda" ? " (a da legenda)" : ""}, cor ${k.cor ?? "de cada efeito"}${k.recursos.length ? `, ${k.recursos.length} recursos` : ""}` };
    }
    case "estilo_de_edicao": {
      // um passo só (06/10): sai o que o estilo anterior pôs, entra o pacote novo inteiro
      const livre = op.estilo === "livre";
      const e = ESTILOS_DE_EDICAO[op.estilo];
      if (!e && !livre) throw Error(`Não conheço o estilo de edição "${op.estilo}". Os que existem: ${Object.keys(ESTILOS_DE_EDICAO).join(", ")} (ou livre).`);
      const doEstilo = (x: { parametros?: Record<string, unknown> }) => typeof x.parametros?.do_estilo === "string";
      const saiu = c.efeitos.filter(doEstilo).length;
      c.efeitos = c.efeitos.filter((x) => !doEstilo(x));
      c.sons = c.sons.filter((x) => !x.auto);
      executar(p, { tipo: "alternar_enquadramento", forca: 0 }, autor); // o enquadramento alternado do estilo anterior sai
      if (livre) { const { edicao: _e, ...resto } = c.estilo; c.estilo = resto; return { resumo: `voltou ao estilo livre (tirou ${saiu} efeitos do estilo)` }; }
      executar(p, { tipo: "estilo_de_video", estilo: `edicao:${e.id}`, pacote: pacoteDeVideo(e) }, autor);
      executar(p, { tipo: "trocar_preset", preset: e.legenda }, autor);
      // a legenda é do estilo: sai o ajuste de legenda do vídeo inteiro (tamanho, posição) feito para o preset de antes
      // (visto no SALTO: tamanho 56 deixava a legenda do estilo minúscula); ajuste de uma cena ou trecho fica
      const mudancas = c.estilo.mudancas.map((m) => {
        if (m.alcance.tipo !== "projeto" || !m.propriedades.legenda) return m;
        const { legenda: _l, ...resto } = m.propriedades;
        return { ...m, propriedades: resto };
      }).filter((m) => Object.keys(m.propriedades).length);
      c.estilo = { ...c.estilo, mudancas, edicao: e.id };
      if (e.enquadramento_alternado) executar(p, { tipo: "alternar_enquadramento", forca: e.enquadramento_alternado }, autor);
      // sem nenhuma palavra-chave marcada, o estilo marca uma por bloco (o destaque da legenda e os zooms usam)
      let linha = linhaDoTempo(p);
      let marcadas = 0;
      if (!linha.legenda.some((w) => w.destaque)) {
        for (const w of palavrasChave(linha, PRESETS[e.legenda]?.legenda.palavras_por_bloco ?? 3)) { executar(p, { tipo: "corrigir_legenda", midia: w.midia, de: w.de, destaque: true, papel: w.papel }, autor); marcadas++; }
        linha = linhaDoTempo(p);
      }
      const novos = efeitosDoEstilo(e, linha, tituloDaCapa(p.nome ?? "", c.cenas));
      for (const x of novos) {
        const ped = linha.pedacos.find((y) => x.t >= y.inicio && x.t < y.fim) ?? linha.pedacos[0];
        if (!ped) break;
        executar(p, { tipo: "efeito", ancora: ped.id, deslocamento: Math.round((x.t - ped.inicio) * 1000) / 1000, duracao: x.duracao, receita: x.receita, parametros: x.parametros }, autor);
      }
      // sons: só os que já estão ligados no projeto (o serviço liga antes de aplicar); os outros ficam de fora
      let sons = 0;
      const faltam = new Set<string>();
      if (e.sons) {
        const l2 = linhaDoTempo(p);
        for (const s of sonsAutomaticos(l2)) {
          // a mais nova (o som pode ter sido refeito: o woosh de 07/10 entra como mídia nova ao lado da antiga)
          const m = [...p.midias].reverse().find((x) => x.origem === `som:${s.som}`);
          if (!m) { faltam.add(s.som); continue; }
          const ped = l2.pedacos.find((y) => s.t >= y.inicio && s.t < y.fim) ?? l2.pedacos[l2.pedacos.length - 1];
          executar(p, { tipo: "por_som", ancora: ped.id, deslocamento: Math.max(0, Math.round((s.t - ped.inicio) * 1000) / 1000), midia: m.id, de: 0, ate: SONS_DE_EFEITO[s.som].duracao, volume: s.volume, auto: true }, autor);
          sons++;
        }
      }
      const zooms = novos.filter((x) => x.receita !== "motion").length, cenas = novos.length - zooms;
      return { resumo: `aplicou o estilo de edição "${e.nome}" (${[`legenda ${PRESETS[e.legenda]?.nome ?? e.legenda}`, zooms && `${zooms} zooms`, cenas && `${cenas} cenas`, sons && `${sons} sons`, marcadas && `${marcadas} palavras-chave marcadas`].filter(Boolean).join(", ")})${faltam.size ? ` · sons fora do projeto: ${[...faltam].join(", ")}` : ""}` };
    }
    case "remover_midia": {
      // só sai da lista quem não está em uso (o arquivo fica no dn.estudio; desfazer traz de volta)
      const m = achar(p.midias, op.midia, "Mídia");
      const usos: string[] = [];
      if (c.pedacos.some((x) => x.midia === m.id)) usos.push("trechos do vídeo");
      if (c.apoios.some((x) => x.midia === m.id)) usos.push("telas de apoio");
      if (c.efeitos.some((x) => ["midia", "foto", "midia2", "midia3", "midia4"].some((k) => x.parametros?.[k] === m.id))) usos.push("efeitos");
      if (c.musica?.midia === m.id) usos.push("a música");
      if (c.sons.some((x) => x.midia === m.id)) usos.push("a narração");
      if (usos.length) throw Error(`${m.nome ?? m.arquivo} está em uso (${usos.join(", ")}). Tire de lá antes de apagar.`);
      p.midias = p.midias.filter((x) => x.id !== m.id);
      return { resumo: `apagou a mídia ${m.nome ?? m.arquivo}` };
    }
    case "adicionar_midia": {
      // o arquivo já está na pasta do projeto (o editor enviou ou a ferramenta baixou); aqui só entra na lista
      const m = op.midia;
      if (!m?.arquivo || !["video", "imagem", "audio"].includes(m.tipo)) throw Error("Mídia precisa de arquivo e tipo (video, imagem ou audio).");
      if (!nomeDeMidiaValido(String(m.arquivo))) throw Error(`Nome de arquivo inválido: ${m.arquivo}. Use só o nome do arquivo que está na pasta do projeto.`);
      if (p.midias.some((x) => x.arquivo === m.arquivo)) throw Error(`O arquivo ${m.arquivo} já está no projeto.`);
      let n = p.midias.length + 1;
      while (p.midias.some((x) => x.id === `m${n}`)) n++;
      const id = `m${n}`;
      p.midias.push({ id, arquivo: m.arquivo, ...(m.nome ? { nome: m.nome } : {}), tipo: m.tipo, duracao: Math.max(0, Number(m.duracao) || 0),
        ...(m.largura ? { largura: m.largura } : {}), ...(m.altura ? { altura: m.altura } : {}), etiquetas: m.etiquetas ?? [], transcricao: m.transcricao ?? [], ...(m.origem ? { origem: m.origem } : {}),
        ...(Array.isArray(m.rostos) ? { rostos: m.rostos } : {}) });
      return { resumo: `adicionou ${m.tipo === "imagem" ? "a imagem" : m.tipo === "video" ? "o vídeo" : "o áudio"} ${m.nome ?? m.arquivo}`, criado: id };
    }
    case "nota": {
      achar(c.pedacos, op.ancora, "Pedaço");
      const id = novoId(p, "n");
      c.notas.push({ id, ancora: op.ancora, deslocamento: op.deslocamento ?? 0, autor, texto: op.texto, estado: "aberta",
        ...(op.ponto ? { ponto: op.ponto } : {}) });
      return { resumo: `deixou a nota "${op.texto}"`, criado: id };
    }
    case "resolver_nota": {
      const n = achar(c.notas, op.nota, "Nota");
      n.estado = "resolvida"; n.resolvida_por = autor;
      return { resumo: `resolveu a nota "${n.texto}"` };
    }
    case "desfazer":
      throw Error("desfazer é tratado à parte");
  }
}

function registrar(p: Projeto, antes: Map<string, string>, autor: string, op: Operacao, resumo: string, agora: string): Passo {
  const { antes: a, depois: d } = diferenca(antes, fotografar(p));
  if (!Object.keys(d).length) throw Error("A operação não mudou nada no projeto.");
  const passo: Passo = {
    id: `h${p.historico.length + 1}`, n: p.historico.length + 1, autor, quando: agora,
    operacao: op.tipo, resumo, antes: a, depois: d, desfeito: false,
  };
  p.historico.push(passo);
  return passo;
}

/** Aplica uma operação e devolve o projeto novo (o original não muda). */
/* Resumo do histórico com o nome que a pessoa vê (auditoria 10/10: "pôs o efeito \"motion\"", "removeu o efeito e296",
   "na entrada de p66"). O id fica entre parênteses: a Cora acha o item por ele. */
function nomeDoEfeito(receita: string, parametros?: Record<string, unknown>) {
  if (receita === "motion") {
    // modelo salvo pela equipe (12/10) ou cena escrita do zero: o código vem no efeito, sem id de modelo
    if (typeof parametros?.codigo === "string" && parametros.codigo.trim()) return typeof parametros.nome_modelo === "string" && parametros.nome_modelo ? parametros.nome_modelo : "Cena animada";
    return MODELOS_DE_MOTION[String(parametros?.modelo || "abertura")]?.nome ?? "Cena animada";
  }
  return RECEITAS[receita]?.nome ?? receita;
}
function oTrecho(c: Conteudo, x: Pedaco) {
  const cena = c.cenas.find((k) => k.id === x.cena);
  return cena?.nome ? `o trecho "${cena.nome}" (${x.id})` : `o trecho ${x.id}`;
}
function descreverItem(c: Conteudo, id: string) {
  const ped = c.pedacos.find((x) => x.id === id);
  if (ped) return oTrecho(c, ped);
  const efe = c.efeitos.find((x) => x.id === id);
  if (efe) return `o efeito ${nomeDoEfeito(efe.receita, efe.parametros as Record<string, unknown>)} (${id})`;
  if (c.apoios.some((x) => x.id === id)) return `a tela de apoio ${id}`;
  if (c.sons.some((x) => x.id === id)) return `o som ${id}`;
  const nota = c.notas.find((x) => x.id === id);
  if (nota) return `a nota "${nota.texto.length > 40 ? `${nota.texto.slice(0, 40)}…` : nota.texto}" (${id})`;
  return id;
}

export function aplicar(projeto: Projeto, op: Operacao, autor: string, agora = new Date().toISOString()): Resultado {
  if (!autor) throw Error("Toda mudança precisa de autor.");
  const p = copia(projeto);
  const foto = fotografar(p);

  if (op.tipo === "desfazer") {
    const alvo = p.historico.find((h) => h.id === op.passo);
    if (!alvo) throw Error(`Passo ${op.passo} não existe.`);
    if (alvo.desfeito) throw Error(`O passo ${alvo.n} já foi desfeito.`);
    const tocados = Object.keys(alvo.depois);
    // passos depois dele que mexeram no mesmo item — inclusive outros desfazer/refazer (06/10: refazer fora de
    // ordem apagou um ajuste da Cora). Se o item ainda está exatamente como o passo deixou, não há conflito
    // (é o caso do refazer na ordem certa).
    const intacto = tocados.every((k) => (foto.get(k) ?? "null") === JSON.stringify(alvo.depois[k]));
    const atrapalha = intacto ? [] : p.historico.filter((h) => h.n > alvo.n && !h.desfeito
      && Object.keys(h.depois).some((k) => tocados.includes(k)));
    if (atrapalha.length) {
      throw Error(`Não dá para desfazer o passo ${alvo.n} ("${alvo.resumo}"): depois dele, ${atrapalha
        .map((h) => `o passo ${h.n} ("${h.resumo}")`).join(" e ")} mexeu no mesmo item. Desfaça esse antes.`);
    }
    restaurar(p, alvo.antes);
    alvo.desfeito = true;
    // desfazer um "desfazer" é refazer: o passo original volta a valer
    if (alvo.desfaz) { const original = p.historico.find((h) => h.id === alvo.desfaz); if (original) original.desfeito = false; }
    const problemas = problemasDoProjeto(p);
    if (problemas.length) throw Error(`Desfazer deixaria o projeto incoerente: ${problemas.join("; ")}`);
    const passo = registrar(p, foto, autor, op, alvo.desfaz ? `refez: ${alvo.resumo.replace(/^desfez: /, "")}` : `desfez: ${alvo.resumo}`, agora);
    passo.desfaz = alvo.id;
    return { projeto: p, passo };
  }

  const { resumo, criado } = executar(p, op, autor);
  const problemas = problemasDoProjeto(p);
  if (problemas.length) throw Error(`A operação deixaria o projeto incoerente: ${problemas.join("; ")}`);
  return { projeto: p, passo: registrar(p, foto, autor, op, resumo, agora), ...(criado ? { criado } : {}) };
}

/** Fila de refazer (06/10): os "desfazer" ainda valendo desde a última mudança nova, o mais recente no fim.
    Refazer = desfazer o último dessa fila; refazer de novo pega o anterior. Mudança nova zera a fila. */
export function filaDeRefazer(historico: Passo[]): Passo[] {
  const porId = new Map(historico.map((h) => [h.id, h]));
  let fila: Passo[] = [];
  for (const h of historico) {
    if (h.operacao !== "desfazer") { fila = []; continue; }
    const alvo = h.desfaz ? porId.get(h.desfaz) : undefined;
    if (alvo?.operacao === "desfazer") fila = fila.filter((x) => x.id !== alvo.id); // um "refez"
    else fila.push(h);
  }
  return fila.filter((h) => !h.desfeito);
}

/** Aplica várias operações em sequência (ex.: o que a Cora propõe de uma vez). */
export function aplicarVarias(projeto: Projeto, ops: Operacao[], autor: string, agora?: string): Resultado[] {
  const out: Resultado[] = [];
  let atual = projeto;
  for (const op of ops) { const r = aplicar(atual, op, autor, agora); out.push(r); atual = r.projeto; }
  return out;
}

export { lerProjeto };

/** Junta os campos de uma cena animada pela chave: o novo atualiza o de mesma chave (o que não veio fica como estava),
    chave nova entra no fim e valor null tira o campo. */
function juntarCampos(atuais: unknown[], novos: unknown[]): unknown[] {
  const out = atuais.map((c) => ({ ...(c as Record<string, unknown>) }));
  for (const n of novos as Record<string, unknown>[]) {
    const chave = String(n?.chave ?? "");
    if (!chave) continue;
    const i = out.findIndex((c) => c.chave === chave);
    if (n.valor === null) { if (i >= 0) out.splice(i, 1); continue; }
    if (i >= 0) out[i] = { ...out[i], ...n };
    else out.push({ ...n });
  }
  return out;
}
