/* Presets de vídeo (03/10, M4): pacotes que trocam de uma vez o look de cor, a
   transição nas viradas de cena e a barra de progresso. NÃO mexem na legenda
   (pedido de 03/10: legenda muda na aba Legendas). Cada um
   diz quando usar e quais efeitos combinam (o catálogo de efeitos do editor mostra
   esses primeiro; os agentes recebem a mesma lista pelo catálogo da ferramenta).
   Aplicar é UMA operação (estilo_de_video): um passo no histórico, desfaz inteiro. */
import { catalogoDeMotion } from "./motion";
import { SONS_DE_EFEITO } from "./sons";
import { PRESETS } from "./presets";
import { LOOKS } from "./cor";
import { nomesAntigos } from "./marca-hs";
import { TRANSICOES } from "./transicoes";
import { RECEITAS } from "./efeitos";
import { estilosDeEdicaoParaAgentes } from "./estilos-de-edicao";

export interface EstiloDeVideo {
  id: string; nome: string; descricao: string; quando: string;
  look: string;
  /** Preset da equipe (03/10): a cor exata do vídeo de onde foi salvo (look + ajustes), no lugar do look pronto. */
  imagem?: Record<string, unknown>;
  daEquipe?: boolean;
  transicao: string;          // nas viradas de cena ("corte" = sem transição)
  progresso: boolean;         // barra de progresso no topo
  efeitos: string[];          // receitas que combinam, na ordem de uso
  /** os efeitos que combinam entram já "atrás da pessoa" (preset Título atrás de você) */
  atrasDaPessoa?: boolean;
}

export const ESTILOS_DE_VIDEO: Record<string, EstiloDeVideo> = {
  "hs-reels": { id: "hs-reels", nome: "H&S Reels", descricao: "A cara da H&S: look H&S, corte seco e barra de progresso.",
    quando: "Padrão para Reels da marca.", look: "hs", transicao: "corte", progresso: true,
    efeitos: ["titulo-abertura", "cartao-agente", "agente-responde", "moldura-cartoes", "tela-dividida", "cta", "zoom-seco"] },
  anuncio: { id: "anuncio", nome: "Anúncio de impacto", descricao: "Teal & laranja, chicote nas viradas e barra de progresso.",
    quando: "Anúncio, oferta, gancho forte de venda.", look: "teal-laranja", transicao: "chicote", progresso: true,
    efeitos: ["titulo-abertura", "palavra-gigante", "zoom-impacto", "numero", "letreiro-mascara", "flash", "cta"] },
  aula: { id: "aula", nome: "Aula e explicação", descricao: "Cor natural, esmaecer entre as partes. Nada distrai do conteúdo.",
    quando: "Aula, tutorial, explicação de processo.", look: "natural", transicao: "esmaecer", progresso: false,
    efeitos: ["moldura-cartoes", "icone-desenha", "checklist", "tela-dividida", "seta", "circulo"] },
  depoimento: { id: "depoimento", nome: "Depoimento", descricao: "Look quente de cinema, esmaecer. Calmo e humano.",
    quando: "Depoimento de cliente, história, bastidor.", look: "cinema-quente", transicao: "esmaecer", progresso: false,
    efeitos: ["nome-cargo", "letreiro-espacado", "numero", "imagem-por-cima"] },
  tecnologia: { id: "tecnologia", nome: "Tecnologia e IA", descricao: "Look frio, falha digital nas viradas, barra de progresso.",
    quando: "Demonstração de agente, prompt, produto de IA.", look: "frio-tech", transicao: "falha", progresso: true,
    efeitos: ["telas-flutuantes", "demo-e-pessoa", "pergunta", "agente-responde", "scanner", "tela-dividida", "moldura", "checklist"] },
  editorial: { id: "editorial", nome: "Editorial", descricao: "Filme desbotado, esmaecer. Sofisticado.",
    quando: "Opinião, manifesto, conteúdo de marca pessoal.", look: "filme-desbotado", transicao: "esmaecer", progresso: false,
    efeitos: ["letreiro-mascara", "letreiro-espacado", "imagem-por-cima", "moldura"] },
  educacao: { id: "educacao", nome: "Educação dinâmica", descricao: "Cor natural, zoom nas viradas e barra de progresso.",
    quando: "Dicas, listas, conteúdo educativo rápido.", look: "natural", transicao: "zoom", progresso: true,
    efeitos: ["numero", "checklist", "icone-desenha", "moldura-cartoes", "cta", "zoom-seco"] },
  "preto-e-branco": { id: "preto-e-branco", nome: "Frase de impacto", descricao: "Preto e branco dramático, flash nas viradas.",
    quando: "Reflexão curta, frase forte, abertura de série.", look: "pb-dramatico", transicao: "flash", progresso: false,
    efeitos: ["letreiro-mascara", "zoom-impacto", "titulo-abertura"] },

  // 18 presets novos (04/10, escolhidos no catálogo)
  "cortes-podcast": { id: "cortes-podcast", nome: "Cortes de podcast", descricao: "Matte moderno, corte seco e barra de progresso.",
    quando: "Trecho forte de podcast ou entrevista, com o nome de quem fala.", look: "matte", transicao: "corte", progresso: true,
    efeitos: ["titulo-abertura", "nome-cargo", "letreiro-mascara", "numero", "cta", "zoom-seco"] },
  "tutorial-tela": { id: "tutorial-tela", nome: "Tutorial de tela", descricao: "Cor natural, deslizar nas viradas e barra.",
    quando: "Mostrar um sistema na tela, passo a passo.", look: "natural", transicao: "deslizar", progresso: true,
    efeitos: ["seta", "circulo", "scanner", "tela-dividida", "checklist"] },
  bastidores: { id: "bastidores", nome: "Bastidores", descricao: "Documental, corte seco, sem barra. Cru e verdadeiro.",
    quando: "Rotina do time, gravação, escritório.", look: "documental", transicao: "corte", progresso: false,
    efeitos: ["nome-cargo", "letreiro-espacado", "imagem-por-cima"] },
  lancamento: { id: "lancamento", nome: "Lançamento de produto", descricao: "Luxo (preto e dourado), flash nas viradas e barra.",
    quando: "Anúncio de produto, recurso novo, oferta premium.", look: "luxo", transicao: "flash", progresso: true,
    efeitos: ["titulo-abertura", "palavra-gigante", "telas-flutuantes", "letreiro-mascara", "zoom-impacto", "numero", "cta"] },
  "evento-noite": { id: "evento-noite", nome: "Evento à noite", descricao: "Neon, falha digital nas viradas e barra.",
    quando: "Cobertura de evento, palco, feira, festa da empresa.", look: "neon", transicao: "falha", progresso: true,
    efeitos: ["letreiro-espacado", "flash", "zoom-impacto", "cta"] },
  "dia-a-dia": { id: "dia-a-dia", nome: "Dia a dia leve", descricao: "Verão (quente e vivo), deslizar, sem barra.",
    quando: "Vlog curto, rotina, conteúdo descontraído.", look: "verao", transicao: "deslizar", progresso: false,
    efeitos: ["icone-desenha", "imagem", "caixa-pergunta"] },
  perguntas: { id: "perguntas", nome: "Caixinha de perguntas", descricao: "Pastel, esmaecer e barra.",
    quando: "Responder dúvida de seguidor, como no Stories.", look: "pastel", transicao: "esmaecer", progresso: true,
    efeitos: ["caixa-pergunta", "agente-responde", "checklist"] },
  "case-cliente": { id: "case-cliente", nome: "Resultado de cliente", descricao: "Alto contraste, zoom nas viradas e barra.",
    quando: "Case com número: antes, o que mudou, resultado.", look: "impacto", transicao: "zoom", progresso: true,
    efeitos: ["numero", "nome-cargo", "moldura-cartoes", "cta"] },
  "noticia-ia": { id: "noticia-ia", nome: "IA da semana", descricao: "Documental, chicote nas viradas e barra.",
    quando: "Notícia rápida sobre IA, com print da fonte.", look: "documental", transicao: "chicote", progresso: true,
    efeitos: ["titulo-abertura", "imagem-por-cima", "tela-dividida", "letreiro-mascara"] },
  "retro-90": { id: "retro-90", nome: "Retrô anos 90", descricao: "VHS anos 90, falha digital, sem barra.",
    quando: "Trend, humor, conteúdo nostálgico.", look: "vhs", transicao: "falha", progresso: false,
    efeitos: ["letreiro-espacado", "flash", "imagem"] },
  calma: { id: "calma", nome: "Calma e bem-estar", descricao: "Fresco, esmaecer, sem barra.",
    quando: "Saúde, pausa, cultura do time, mensagem tranquila.", look: "fresco", transicao: "esmaecer", progresso: false,
    efeitos: ["letreiro-espacado", "icone-desenha"] },
  "antes-depois": { id: "antes-depois", nome: "Antes e depois", descricao: "Cor natural, deslizar e barra.",
    quando: "Comparar o jeito antigo e o jeito com IA lado a lado.", look: "natural", transicao: "deslizar", progresso: true,
    efeitos: ["tela-dividida", "numero", "checklist"] },
  convite: { id: "convite", nome: "Convite de evento", descricao: "Cinema quente, zoom e barra.",
    quando: "Chamar para live, workshop ou encontro, com data.", look: "cinema-quente", transicao: "zoom", progresso: true,
    efeitos: ["titulo-abertura", "icone-desenha", "cta"] },
  vaga: { id: "vaga", nome: "Vaga aberta", descricao: "Fresco, deslizar e barra.",
    quando: "Divulgar vaga, com o que a pessoa vai fazer.", look: "fresco", transicao: "deslizar", progresso: true,
    efeitos: ["titulo-abertura", "checklist", "nome-cargo", "cta"] },
  "opiniao-30": { id: "opiniao-30", nome: "Opinião em 30 segundos", descricao: "Matte moderno, corte seco e barra.",
    quando: "Você falando direto para a câmera, uma ideia só.", look: "matte", transicao: "corte", progresso: true,
    efeitos: ["letreiro-mascara", "zoom-impacto", "pergunta"] },
  reacao: { id: "reacao", nome: "Reação", descricao: "Cor natural, corte seco e barra; o outro vídeo grande e você recortado por cima.",
    quando: "Reagir a um vídeo ou post (use o Vídeo por cima com o fundo tirado).", look: "natural", transicao: "corte", progresso: true,
    efeitos: ["video", "caixa-pergunta", "letreiro-mascara"] },
  "texto-atras": { id: "texto-atras", nome: "Título atrás de você", descricao: "Alto contraste, flash e barra; os títulos entram atrás da pessoa.",
    quando: "Abertura com a palavra grande atrás de você (tire o fundo do vídeo).", look: "impacto", transicao: "flash", progresso: true,
    efeitos: ["titulo-abertura", "palavra-gigante", "letreiro-mascara", "cta"], atrasDaPessoa: true },
  "historia-fundador": { id: "historia-fundador", nome: "História de fundador", descricao: "Vintage, esmaecer, sem barra.",
    quando: "Contar como começou, com fotos antigas.", look: "vintage", transicao: "esmaecer", progresso: false,
    efeitos: ["letreiro-espacado", "imagem-por-cima", "nome-cargo"] },
};
nomesAntigos(ESTILOS_DE_VIDEO, { "dnia-reels": "hs-reels" });
export const ORDEM_DOS_ESTILOS_DE_VIDEO = ["hs-reels", "anuncio", "aula", "depoimento", "tecnologia", "editorial", "educacao", "preto-e-branco",
  "cortes-podcast", "tutorial-tela", "bastidores", "lancamento", "evento-noite", "dia-a-dia", "perguntas", "case-cliente", "noticia-ia", "retro-90", "calma", "antes-depois", "convite", "vaga", "opiniao-30", "reacao", "texto-atras", "historia-fundador"];

// sanidade: tudo que um estilo cita existe (quebra no teste, não no vídeo)
export function problemasDosEstilos(): string[] {
  const p: string[] = [];
  for (const e of Object.values(ESTILOS_DE_VIDEO)) {
    if (!LOOKS[e.look]) p.push(`${e.id}: look ${e.look}`);
    if (!TRANSICOES[e.transicao]) p.push(`${e.id}: transição ${e.transicao}`);
    for (const r of e.efeitos) if (!RECEITAS[r]) p.push(`${e.id}: efeito ${r}`);
  }
  return p;
}

/** Tudo que um agente pode escolher, gerado do código (nunca fica desatualizado). */
export function catalogoParaAgentes() {
  return {
    // o jeito de editar inteiro (legenda, cor, zooms, cenas, sons, ritmo de corte): acao estilo_de_edicao
    estilos_de_edicao: estilosDeEdicaoParaAgentes(),
    estilos_de_video: ORDEM_DOS_ESTILOS_DE_VIDEO.map((id) => {
      const e = ESTILOS_DE_VIDEO[id];
      return { id, nome: e.nome, quando: e.quando, descricao: e.descricao, look: e.look, transicao: e.transicao, barra_de_progresso: e.progresso, efeitos_que_combinam: e.efeitos };
    }),
    legendas: Object.values(PRESETS).map((p) => ({ id: p.id, nome: p.nome, descricao: p.descricao })),
    looks: Object.values(LOOKS).map((l) => ({ id: l.id, nome: l.nome, descricao: l.descricao })),
    transicoes: Object.values(TRANSICOES).map((t) => ({ id: t.id, nome: t.nome, descricao: t.descricao })),
    cenas_animadas: catalogoDeMotion(false),
    efeitos_sonoros: Object.values(SONS_DE_EFEITO).map((x) => ({ id: x.id, nome: x.nome, categoria: x.categoria, quando: x.descricao, duracao: x.duracao, volume_padrao: x.volume })),
    efeitos: Object.values(RECEITAS).map((r) => ({
      id: r.id, nome: r.nome, descricao: r.descricao, duracao_padrao: r.duracao, ...(r.inteira ? { video_inteiro: true } : {}),
      parametros: r.campos.map((c) => ({ chave: c.chave, rotulo: c.rotulo, tipo: c.tipo, ...(c.opcoes ? { opcoes: c.opcoes.map((o) => o.valor) } : {}) })),
    })),
  };
}
