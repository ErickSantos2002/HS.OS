/* Projeto de vídeo do dn.estudio (02/10). O projeto é uma RECEITA, não um vídeo:
   diz quais pedaços dos arquivos originais entram, em que ordem, o que vai por
   cima, com qual estilo e quem mudou o quê. Os originais nunca são alterados.

   O mesmo projeto é lido pelo motor (render), pelo editor (tela) e pela Cora
   (ferramenta editar_video). Humano e agente mudam o projeto pelas MESMAS
   operações (operacoes.ts) — nada é exclusivo de nenhum dos dois.

   Tempos:
   - "de"/"ate" são sempre segundos DA MÍDIA (do arquivo original);
   - apoios, efeitos e notas se prendem a um pedaço (âncora + deslocamento em
     segundos a partir do início do pedaço), para continuarem no lugar certo
     quando a montagem muda;
   - o tempo do vídeo final só existe calculado (linha-do-tempo.ts).

   Este arquivo não importa nada do app: o motor na VPS usa o mesmo código.
   Os tipos são escritos à mão (e não z.infer) porque o tsconfig do app não é
   strict, e sem strict o zod devolve todos os campos como opcionais. */
import { z } from "zod";
import type { EtapaDoProjeto } from "./etapas";

export const VERSAO_DO_FORMATO = 1;

const id = z.string().min(1);
const segundos = z.number().finite().min(0);

export const palavraSchema = z.object({ de: segundos, ate: segundos, texto: z.string() });
export interface Palavra { de: number; ate: number; texto: string }

export const ETIQUETAS = ["fala", "apoio", "tela", "rosto", "take_repetido", "camera_2", "fora"] as const;
/** 06/12 (auditoria): nome da mídia dentro da pasta midias/ do projeto. Recusa ".." e caminho absoluto: o
 *  projeto vem do editor (link de edição) e das ferramentas dos minds, e o serviço monta o caminho com esse nome
 *  para ler, recortar e gravar. Subpasta continua valendo (nada no app cria, mas não quebra projeto antigo). */
export function nomeDeMidiaValido(arquivo: string): boolean {
  if (!arquivo || arquivo.includes("\0") || arquivo.includes("\\")) return false;
  if (arquivo.startsWith("/") || /^[a-zA-Z]:/.test(arquivo)) return false;
  return arquivo.split("/").every((parte) => parte !== "" && parte !== "." && parte !== "..");
}

export const midiaSchema = z.object({
  id,
  arquivo: z.string().min(1).refine(nomeDeMidiaValido, "nome de arquivo inválido (sem .., sem / no começo)"),
  nome: z.string().optional(),
  tipo: z.enum(["video", "imagem", "audio"]),
  duracao: segundos,
  largura: z.number().int().positive().optional(),
  altura: z.number().int().positive().optional(),
  fps: z.number().positive().optional(),
  etiquetas: z.array(z.enum(ETIQUETAS)).default([]),
  // outra câmera da mesma fala: quanto somar ao tempo desta para cair no tempo da outra
  sincronia: z.object({ com: id, deslocamento: z.number() }).optional(),
  transcricao: z.array(palavraSchema).default([]),
  // de onde veio (06/10): "marca:<id>" = item da Biblioteca da marca do dn.os (reaproveitado se pedirem de novo)
  origem: z.string().max(80).optional(),
  // onde está o rosto (15/10, rosto.ts): [segundo, x, y, largura, altura] em frações do quadro original, 2 por segundo,
  // só onde há rosto. Lista vazia = medido e sem rosto; sem o campo = ainda não medido.
  rostos: z.array(z.array(z.number()).length(5)).optional(),
  // quem fala (17/10, vozes cadastradas no dn.estudio): trechos da mídia com o nome da pessoa ("voz 1"… quem não
  // está cadastrado). Sem o campo = ainda não identificado.
  falantes: z.array(z.object({ de: segundos, ate: segundos, pessoa: z.string().min(1).max(40) })).optional(),
});
export interface Midia {
  id: string; arquivo: string; nome?: string; tipo: "video" | "imagem" | "audio"; duracao: number;
  largura?: number; altura?: number; fps?: number; etiquetas: (typeof ETIQUETAS)[number][];
  sincronia?: { com: string; deslocamento: number }; transcricao: Palavra[]; origem?: string;
  rostos?: number[][];
  falantes?: Falante[];
}
export interface Falante { de: number; ate: number; pessoa: string }

export const enquadramentoSchema = z.object({
  zoom: z.number().min(1).max(4).default(1),
  // zoom lento: chega a este valor no fim do pedaço
  zoom_fim: z.number().min(1).max(4).optional(),
  // ponto da imagem que fica no centro (0 a 1)
  foco_x: z.number().min(0).max(1).default(0.5),
  foco_y: z.number().min(0).max(1).default(0.5),
  // posto pelo "enquadramento alternado" (07/10): sai quando ele é desligado; o enquadramento feito à mão fica
  alternado: z.boolean().optional(),
});
export interface Enquadramento { zoom: number; zoom_fim?: number; foco_x: number; foco_y: number; alternado?: boolean }

export const transicaoSchema = z.object({ tipo: z.string().min(1), duracao: z.number().min(0).max(3) });
export interface Transicao { tipo: string; duracao: number }

const autoria = { criado_por: z.string().min(1), motivo: z.string().optional() };

export const cenaSchema = z.object({
  id,
  nome: z.string().min(1),
  estado: z.enum(["a_revisar", "aprovada"]).default("a_revisar"),
  motivo: z.string().optional(),
});
export interface Cena { id: string; nome: string; estado: "a_revisar" | "aprovada"; motivo?: string }

// Faixa principal: os pedaços em sequência formam o vídeo (imagem e som juntos).
export const pedacoSchema = z.object({
  id,
  cena: id,
  midia: id,
  de: segundos,
  ate: segundos,
  enquadramento: enquadramentoSchema.default({}),
  transicao: transicaoSchema.optional(), // como este pedaço ENTRA
  volume: z.number().min(0).max(2).optional(),
  // velocidade da fala (05/10): 1,5 = toca 1,5× mais rápido (voz sem ficar fina); até 2×
  velocidade: z.number().min(0.5).max(2).optional(),
  ...autoria,
});
export interface Pedaco {
  id: string; cena: string; midia: string; de: number; ate: number; enquadramento: Enquadramento;
  transicao?: Transicao; volume?: number; velocidade?: number; criado_por: string; motivo?: string;
}

// Imagem por cima da fala: o som continua o do pedaço, a imagem vem daqui.
export const apoioSchema = z.object({
  id,
  ancora: id,
  deslocamento: segundos,
  midia: id,
  de: segundos,
  ate: segundos,
  enquadramento: enquadramentoSchema.default({}),
  // tela_cheia cobre a imagem; janela fica num retângulo (x, y, largura em 0 a 1)
  modo: z.enum(["tela_cheia", "janela"]).default("tela_cheia"),
  janela: z.object({ x: z.number(), y: z.number(), largura: z.number() }).optional(),
  ...autoria,
});
export interface Apoio {
  id: string; ancora: string; deslocamento: number; midia: string; de: number; ate: number; enquadramento: Enquadramento;
  modo: "tela_cheia" | "janela"; janela?: { x: number; y: number; largura: number }; criado_por: string; motivo?: string;
}

// Títulos, destaques, logo, motion: uma "receita" com parâmetros.
export const efeitoSchema = z.object({
  id,
  ancora: id,
  deslocamento: segundos,
  duracao: z.number().positive(),
  receita: z.string().min(1),
  parametros: z.record(z.unknown()).default({}),
  // camada na faixa Efeitos (03/10): efeitos ao mesmo tempo ficam em camadas; a de número maior aparece por cima
  camada: z.number().int().min(0).max(30).optional(),
  ...autoria,
});
export interface Efeito {
  id: string; ancora: string; deslocamento: number; duracao: number; receita: string;
  parametros: Record<string, unknown>; criado_por: string; motivo?: string; camada?: number;
}

export const notaSchema = z.object({
  id,
  ancora: id,
  deslocamento: segundos,
  ponto: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
  autor: z.string().min(1),
  texto: z.string().min(1),
  estado: z.enum(["aberta", "resolvida"]).default("aberta"),
  resolvida_por: z.string().optional(),
});
export interface Nota {
  id: string; ancora: string; deslocamento: number; ponto?: { x: number; y: number };
  autor: string; texto: string; estado: "aberta" | "resolvida"; resolvida_por?: string;
}

// Alcance de uma mudança de estilo: o vídeo inteiro, uma cena ou um pedaço.
export const alcanceSchema = z.union([
  z.object({ tipo: z.literal("projeto") }),
  z.object({ tipo: z.literal("cena"), id }),
  z.object({ tipo: z.literal("pedaco"), id }),
]);
export type Alcance = { tipo: "projeto" } | { tipo: "cena"; id: string } | { tipo: "pedaco"; id: string };

export const mudancaDeEstiloSchema = z.object({
  id,
  alcance: alcanceSchema,
  // agrupado por parte: { legenda: { tamanho: 84 }, audio: { ruido: true } }
  propriedades: z.record(z.record(z.unknown())),
  por: z.string().min(1),
});
export interface MudancaDeEstilo { id: string; alcance: Alcance; propriedades: Record<string, Record<string, unknown>>; por: string }

/* Kit do vídeo (14/11, pedido do Rodrigo): o que dá cara de profissional é o vídeo inteiro ter UMA letra e UMA cor de
   destaque. Com o kit, todo efeito e toda cena animada nasce com a letra e a cor dele; quem quiser outra no efeito
   escolhe de propósito. Não é cardápio fechado: os recursos são livres, o kit só diz com que cara eles aparecem.
   - fonte: "legenda" (a letra da legenda do vídeo, o padrão) ou uma das fontes livres (sora, montserrat, anton…);
   - cor: "legenda" (a cor de destaque da legenda, o padrão) ou #RRGGBB;
   - recursos: os efeitos escolhidos para este vídeo (a conferência avisa o que entrou fora da lista).
   Projeto sem kit (os de antes de 14/11) fica como era; projeto novo nasce com o kit automático ({}). */
export const kitSchema = z.object({
  fonte: z.string().max(40).optional(),
  cor: z.string().max(20).optional(),
  recursos: z.array(z.string().max(40)).max(16).optional(),
});
export interface KitDoVideo { fonte?: string; cor?: string; recursos?: string[] }

export const estiloSchema = z.object({
  preset: z.string().min(1),
  mudancas: z.array(mudancaDeEstiloSchema).default([]),
  video: z.string().optional(), // estilo de vídeo aplicado por último (M4), só para mostrar
  edicao: z.string().optional(), // estilo de edição em uso (06/10): a montagem segue o ritmo de corte dele
  kit: kitSchema.optional(),
});
export interface Estilo { preset: string; mudancas: MudancaDeEstilo[]; video?: string; edicao?: string; kit?: KitDoVideo }

export const musicaSchema = z.object({
  midia: id,
  de: segundos,
  volume: z.number().min(0).max(2).default(0.25),
  abaixa_na_voz: z.boolean().default(true),
});
export interface Musica { midia: string; de: number; volume: number; abaixa_na_voz: boolean }

// Palavra da legenda ajustada pela pessoa ou pelo agente. Chave: mídia + início
// da palavra na mídia. Texto vazio esconde a palavra da legenda (não do áudio);
// destaque marca a palavra-chave (sublinhado, caixa ou itálico, conforme o preset).
// desloc/estica (05/10): na 1ª palavra de um bloco, muda quando o bloco aparece (desloc, s) e quanto fica a mais (estica, s)
// pos (11/10): o bloco que começa nesta palavra fica neste lugar (centro, frações do quadro), e não no da legenda toda
// papel (15/10): por que a palavra é destaque — numero (o dado da frase), nome (pessoa, marca, produto), enfase (a
// palavra que se enfatiza falando), cta (a palavra do "comente X"). Cada papel tem um tratamento na legenda.
export const PAPEIS_DA_PALAVRA = ["numero", "nome", "enfase", "cta"] as const;
export type PapelDaPalavra = typeof PAPEIS_DA_PALAVRA[number];
export const correcaoSchema = z.object({ id, midia: id, de: segundos, texto: z.string().optional(), destaque: z.boolean().optional(),
  papel: z.enum(PAPEIS_DA_PALAVRA).optional(),
  desloc: z.number().min(-10).max(10).optional(), estica: z.number().min(-10).max(30).optional(),
  pos: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional() });
export interface Correcao { id: string; midia: string; de: number; texto?: string; destaque?: boolean; papel?: PapelDaPalavra; desloc?: number; estica?: number; pos?: { x: number; y: number } }

// Som solto na linha do tempo (04/10): narração gravada pelo microfone (ou outro áudio), preso a um
// pedaço como o apoio; toca por cima da fala, com volume próprio.
export const somSchema = z.object({
  id, ancora: id, deslocamento: segundos, midia: id, de: segundos, ate: segundos,
  volume: z.number().min(0).max(2).default(1), criado_por: z.string().min(1),
  // efeito sonoro posto pelo "sons automáticos" (06/10): sai junto quando a pessoa tira os automáticos
  auto: z.boolean().optional(),
});
export interface Som { id: string; ancora: string; deslocamento: number; midia: string; de: number; ate: number; volume: number; criado_por: string; auto?: boolean }

// Capa (04/10): um quadro do vídeo (tempo no vídeo final) ou uma imagem da Mídia, com título por cima.
// Sai junto com a final (capa.jpg); com no_inicio, vai também no primeiro quadro do vídeo.
export const capaSchema = z.object({
  tempo: segundos.optional(), midia: id.optional(),
  titulo: z.string().max(120).optional(), destaque: z.string().max(120).optional(),
  no_inicio: z.boolean().default(false),
});
export interface Capa { tempo?: number; midia?: string; titulo?: string; destaque?: string; no_inicio: boolean }

// O que pode mudar e ser desfeito. Tudo que tem id fica em coleção por id.
export const conteudoSchema = z.object({
  cenas: z.array(cenaSchema).default([]),
  pedacos: z.array(pedacoSchema).default([]),
  apoios: z.array(apoioSchema).default([]),
  efeitos: z.array(efeitoSchema).default([]),
  notas: z.array(notaSchema).default([]),
  correcoes: z.array(correcaoSchema).default([]),
  sons: z.array(somSchema).default([]),
  estilo: estiloSchema,
  musica: musicaSchema.nullable().default(null),
  capa: capaSchema.nullable().default(null),
});
export interface Conteudo {
  cenas: Cena[]; pedacos: Pedaco[]; apoios: Apoio[]; efeitos: Efeito[]; notas: Nota[];
  correcoes: Correcao[]; sons: Som[]; estilo: Estilo; musica: Musica | null; capa: Capa | null;
}

export const passoSchema = z.object({
  id,
  n: z.number().int().positive(),
  autor: z.string().min(1),
  quando: z.string(),
  operacao: z.string(),
  resumo: z.string(),
  // estado anterior e posterior de cada item tocado ("cenas:c1", "estilo", "ordem:pedacos"…)
  antes: z.record(z.unknown()),
  depois: z.record(z.unknown()),
  desfeito: z.boolean().default(false),
  desfaz: z.string().optional(), // num passo "desfazer": qual passo ele desfez
});
export interface Passo {
  id: string; n: number; autor: string; quando: string; operacao: string; resumo: string;
  antes: Record<string, unknown>; depois: Record<string, unknown>; desfeito: boolean; desfaz?: string;
}

export const versaoSchema = z.object({
  id,
  nome: z.string(),
  passo: z.number().int().min(0), // até qual passo do histórico
  quando: z.string(),
  saidas: z.array(z.object({ tipo: z.enum(["previa", "amostra", "final", "variacao"]), arquivo: z.string() })).default([]),
});
export interface Versao {
  id: string; nome: string; passo: number; quando: string;
  saidas: { tipo: "previa" | "amostra" | "final" | "variacao"; arquivo: string }[];
}

export const projetoSchema = z.object({
  formato: z.literal(VERSAO_DO_FORMATO),
  id,
  nome: z.string().min(1),
  saida: z.object({
    largura: z.number().int().positive(),
    altura: z.number().int().positive(),
    fps: z.number().positive(),
    destino: z.string().optional(),
    duracao_alvo: z.number().positive().optional(),
  }),
  briefing: z.record(z.unknown()).default({}),
  midias: z.array(midiaSchema),
  conteudo: conteudoSchema,
  historico: z.array(passoSchema).default([]),
  versoes: z.array(versaoSchema).default([]),
  proximo_id: z.number().int().min(1).default(1),
  // etapas da edição (05/10): em que etapa o vídeo está e quando cada uma foi aprovada (ver etapas.ts)
  etapa: z.object({ atual: z.union([z.literal(1), z.literal(2), z.literal(3)]), aprovadas: z.record(z.string()).default({}) }).optional(),
});
export interface Projeto {
  formato: typeof VERSAO_DO_FORMATO; id: string; nome: string;
  saida: { largura: number; altura: number; fps: number; destino?: string; duracao_alvo?: number };
  briefing: Record<string, unknown>; midias: Midia[]; conteudo: Conteudo;
  historico: Passo[]; versoes: Versao[]; proximo_id: number;
  etapa?: EtapaDoProjeto;
}

export function novoProjeto(dados: {
  id: string; nome: string; midias: (Omit<Midia, "etiquetas" | "transcricao"> & Partial<Pick<Midia, "etiquetas" | "transcricao">>)[];
  saida?: Projeto["saida"]; preset?: string; briefing?: Record<string, unknown>;
}): Projeto {
  return projetoSchema.parse({
    formato: VERSAO_DO_FORMATO,
    id: dados.id,
    nome: dados.nome,
    saida: dados.saida ?? { largura: 1080, altura: 1920, fps: 30 },
    briefing: dados.briefing ?? {},
    midias: dados.midias,
    conteudo: { estilo: { preset: dados.preset ?? "moderno", kit: {} } }, // kit automático: letra e cor da legenda (14/11)
  }) as Projeto;
}

/** Problemas de coerência que o schema sozinho não pega. Lista vazia = projeto bom. */
export function problemasDoProjeto(p: Projeto): string[] {
  const erros: string[] = [];
  const midias = new Map(p.midias.map((m) => [m.id, m]));
  const c = p.conteudo;
  const ids = new Set<string>();
  const unico = (i: string, onde: string) => { if (ids.has(i)) erros.push(`id repetido: ${i} (${onde})`); ids.add(i); };
  p.midias.forEach((m) => unico(m.id, "mídia"));
  c.cenas.forEach((x) => unico(x.id, "cena"));
  c.pedacos.forEach((x) => unico(x.id, "pedaço"));
  c.apoios.forEach((x) => unico(x.id, "apoio"));
  c.efeitos.forEach((x) => unico(x.id, "efeito"));
  c.notas.forEach((x) => unico(x.id, "nota"));
  const cenas = new Set(c.cenas.map((x) => x.id));
  const pedacos = new Set(c.pedacos.map((x) => x.id));
  const trecho = (dono: string, midia: string, de: number, ate: number) => {
    const m = midias.get(midia);
    if (!m) return erros.push(`${dono}: mídia ${midia} não existe`);
    if (ate <= de) erros.push(`${dono}: fim (${ate}) antes do início (${de})`);
    if (m.tipo !== "imagem" && ate > m.duracao + 0.05) erros.push(`${dono}: passa do fim da mídia (${ate} > ${m.duracao})`);
  };
  for (const x of c.pedacos) {
    if (!cenas.has(x.cena)) erros.push(`pedaço ${x.id}: cena ${x.cena} não existe`);
    trecho(`pedaço ${x.id}`, x.midia, x.de, x.ate);
  }
  for (const x of c.apoios) {
    if (!pedacos.has(x.ancora)) erros.push(`apoio ${x.id}: âncora ${x.ancora} não existe`);
    trecho(`apoio ${x.id}`, x.midia, x.de, x.ate);
  }
  for (const x of c.efeitos) if (!pedacos.has(x.ancora)) erros.push(`efeito ${x.id}: âncora ${x.ancora} não existe`);
  for (const x of c.notas) if (!pedacos.has(x.ancora)) erros.push(`nota ${x.id}: âncora ${x.ancora} não existe`);
  if (c.musica && !midias.has(c.musica.midia)) erros.push(`música: mídia ${c.musica.midia} não existe`);
  return erros;
}

/** Lê um projeto vindo de fora (banco, arquivo, agente). Lança erro legível se não servir. */
export function lerProjeto(dado: unknown): Projeto {
  const r = projetoSchema.safeParse(dado);
  if (!r.success) {
    const primeiro = r.error.issues[0];
    throw Error(`Projeto de vídeo inválido em ${primeiro.path.join(".") || "(raiz)"}: ${primeiro.message}`);
  }
  const projeto = r.data as Projeto;
  const problemas = problemasDoProjeto(projeto);
  if (problemas.length) throw Error(`Projeto de vídeo incoerente: ${problemas.join("; ")}`);
  return projeto;
}
