/* Andamento do dn.estudio no chat (08/10, pedido do Rodrigo: "fica tudo muito no escuro, precisamos de um
   loading com %"). O cartão do vídeo lê GET <base>/andamento.json do serviço: o trabalho que roda agora
   (análise, cópia leve, amostra…) com %, a fila e os últimos passos da edição (o que a Cora acabou de fazer). */
import { useEffect, useState } from "react";

export interface AndamentoDoEstudio {
  fase: "trabalhando" | "na_fila" | "analisando" | "parado";
  trabalho: { tipo: string; rotulo: string; etapa: string | null; pct: number | null; desde?: number } | null;
  na_fila: { tipo: string; rotulo: string; antes: number }[];
  /** O último fim: pronto por 2 min; erro ou parado ficam até outro trabalho andar (24/11). `por` = quem parou. */
  recente: { tipo: string; rotulo: string; estado: string; erro: string | null; fim: number; por?: string | null } | null;
  analisado: boolean;
  passos: { autor: string; resumo: string; quando?: string }[];
  /** 20/10: quando saiu a última prévia/amostra/final (ISO); serviço antigo não manda. */
  previa_pronta?: string | null;
}

export interface LinhaDoAndamento { titulo: string; detalhe?: string; pct: number | null; ativo: boolean; erro?: string }

/** O que o cartão escreve: título, detalhe, barra (% ou sem número) e se ainda está andando. */
export function linhaDoAndamento(a: AndamentoDoEstudio): LinhaDoAndamento {
  if (a.trabalho) {
    // a etapa vem com o nome do trabalho na frente ("gerando amostra: imagem 3 de 12"): fica só o que diz algo novo
    const etapa = a.trabalho.etapa?.replace(/^gerando \w+:\s*/i, "").trim();
    const detalhe = etapa && !/^(gerando \w+|cópia leve( de prévia)?|começando)$/i.test(etapa) ? etapa : undefined;
    return { titulo: a.trabalho.rotulo, detalhe, pct: a.trabalho.pct, ativo: true };
  }
  if (a.na_fila.length) {
    const p = a.na_fila[0];
    return { titulo: `Na fila: ${p.rotulo.charAt(0).toLowerCase()}${p.rotulo.slice(1)}`, detalhe: p.antes ? `${p.antes} ${p.antes === 1 ? "trabalho" : "trabalhos"} antes` : "começa já", pct: null, ativo: true };
  }
  if (a.fase === "analisando") return { titulo: "Analisando o vídeo", pct: null, ativo: true };
  if (a.recente?.estado === "parado") return { titulo: `${a.recente.rotulo}: parado`, pct: null, ativo: false, erro: a.recente.por ? `parado por ${a.recente.por}` : "parado" };
  if (a.recente?.estado === "erro") return { titulo: `${a.recente.rotulo}: deu erro`, pct: null, ativo: false, erro: a.recente.erro ?? undefined };
  return { titulo: a.analisado ? "Pronto no dn.estudio" : "No dn.estudio", pct: null, ativo: false };
}

/** Há o que parar (24/11): um trabalho rodando, algo na fila ou a análise marcada como em curso. */
export function podeParar(a: AndamentoDoEstudio | null): boolean {
  return !!a && (!!a.trabalho || a.na_fila.length > 0 || a.fase === "analisando");
}

/** Erro ou parada que acabou há mais de meia hora, sem nada rodando nem na fila (24/11, Rodrigo: "na janela da Kira
 *  ainda fica aparecendo essa falha"). Desde a manhã de 24/11 o serviço mantém o erro no andamento até outro trabalho
 *  andar — e a análise do video-tay-dantas (84 min, teto de 40) nunca teve outro: a coluna ao lado abria com a falha
 *  em toda visita à conversa, horas depois de a Kira ter seguido por outro caminho. A falha recente continua na
 *  coluna; a antiga fica só na linha da mensagem, em vermelho. */
export function fimRuimAntigo(a: AndamentoDoEstudio | null, agora = Date.now()): boolean {
  if (!a?.recente || a.trabalho || a.na_fila.length || a.fase === "analisando") return false;
  return (a.recente.estado === "erro" || a.recente.estado === "parado") && agora - a.recente.fim > MEIA_HORA;
}

/** O endereço do projeto com permissão de edição, tirado do link do editor (o `projeto=` aponta para o projeto.json). */
export function baseDeEdicao(editor: string | null | undefined): string | null {
  if (!editor) return null;
  try {
    const u = new URL(editor, "https://dnos.local");
    const projeto = u.searchParams.get("projeto");
    return projeto && /\/a\/[^/]+\.e\.[^/]+\/[a-z0-9-]+\/projeto\.json$/.test(projeto) ? projeto.replace(/\/projeto\.json$/, "") : null;
  } catch { return null; }
}

/** O Parar da gaveta: o serviço tira da fila e derruba o que roda neste projeto, e avisa o mind. */
export async function pararNoEstudio(baseEdicao: string, quem: string | null | undefined): Promise<{ parados: number; mensagem?: string }> {
  const r = await fetch(`${baseEdicao}/parar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quem: quem ?? "" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j?.ok) throw new Error(j?.erro || `o dn.estudio respondeu ${r.status}`);
  return { parados: Number(j.parados) || 0, mensagem: j.mensagem };
}

/** O que o cartão do corte diz enquanto a prévia não chega (21/11, Rodrigo: "apareceu uma mensagem que viria em
    segundos"): a prévia só entra na fila depois da revisão dos cortes e leva mais ou menos o tempo do próprio vídeo;
    naquele dia foram quase 2 minutos. O cartão passa a dizer o que a máquina está fazendo, com a porcentagem. */
export function esperaDaPrevia(a: AndamentoDoEstudio | null): { texto: string; pct: number | null; gerando: boolean } {
  if (!a) return { texto: "Preparando a prévia do corte…", pct: null, gerando: true };
  if (a.trabalho?.tipo === "previa") return { texto: "Gerando a prévia do corte", pct: a.trabalho.pct, gerando: true };
  const naFila = a.na_fila.find((x) => x.tipo === "previa");
  if (a.trabalho) return { texto: `${a.trabalho.rotulo}. A prévia do corte vem em seguida.`, pct: null, gerando: !!naFila };
  if (naFila) return { texto: "A prévia do corte está na fila.", pct: null, gerando: true };
  return { texto: "A prévia deste corte ainda não foi gerada. Ela aparece aqui quando sair.", pct: null, gerando: false };
}

/** "cora" → "Cora"; o dn.estudio fala por ele mesmo. */
export function nomeDoAutor(autor: string): string {
  if (!autor || autor === "estudio" || autor === "editor") return "dn.estudio";
  return autor.charAt(0).toUpperCase() + autor.slice(1);
}

const MEIA_HORA = 30 * 60_000;

/** Lê o andamento enquanto há o que mostrar: a cada 3 s andando, a cada 20 s parado (a Cora pode pedir uma
    amostra depois), e para de vez num cartão antigo (nada mudou na última meia hora). Aba escondida não pergunta. */
export function useAndamentoDoEstudio(base: string | null): AndamentoDoEstudio | null {
  const [a, setA] = useState<AndamentoDoEstudio | null>(null);
  useEffect(() => {
    if (!base) return;
    let vivo = true, timer = 0;
    const montado = Date.now();
    let paradoDesde: number | null = null;
    const perguntar = async () => {
      if (!vivo) return;
      if (document.visibilityState === "hidden") { timer = window.setTimeout(perguntar, 3000); return; }
      let proximo = 3000;
      try {
        const r = await fetch(`${base}/andamento.json`, { cache: "no-store" });
        const j = await r.json();
        if (!vivo) return;
        if (j?.ok) {
          setA(j as AndamentoDoEstudio);
          if (j.fase === "parado" && !j.analisado) {
            // o vídeo acabou de chegar e a análise ainda não começou (ou o envio parou): olha por 10 min
            if (Date.now() - montado > 10 * 60_000) return;
            proximo = 5000;
          } else if (j.fase === "parado") {
            paradoDesde ??= Date.now();
            const ultimo = j.passos?.[0]?.quando ? Date.parse(j.passos[0].quando) : 0;
            // cartão antigo (nada novo há meia hora) ou parado faz meia hora: não pergunta mais
            if (Date.now() - ultimo > MEIA_HORA || Date.now() - paradoDesde > MEIA_HORA) return;
            proximo = 20_000;
          } else paradoDesde = null;
        }
      } catch { proximo = 10_000; /* serviço fora: tenta de novo devagar */ }
      if (vivo) timer = window.setTimeout(perguntar, proximo);
    };
    void perguntar();
    return () => { vivo = false; clearTimeout(timer); };
  }, [base]);
  return a;
}

/* Etapas do vídeo no cartão do chat (20/10, Rodrigo: "a Cora já respondeu mas fica ali rodando, não tem nada
   mostrando etapas"). Em vez de uma linha que troca de texto, a pessoa vê o caminho inteiro — o que já foi,
   o que roda agora e o que vem depois — até a primeira versão chegar no chat. */
export const ETAPAS_DO_VIDEO = ["envio", "analise", "montagem", "previa", "pronto"] as const;
export type EtapaDoVideo = (typeof ETAPAS_DO_VIDEO)[number];

const CHAMANDO_O_MIND = 10 * 60_000, FOLGA_DO_TURNO = 2 * 60_000, SEM_SABER_DO_TURNO = 5 * 60_000;
const TRABALHOS_DA_ANALISE = new Set(["analise", "retranscricao", "vozes", "proxy"]);
const TRABALHOS_DA_PREVIA = new Set(["previa", "amostra", "revisao", "ganchos", "limpeza", "recorte"]);

/** Em que etapa o vídeo está agora. `envio` é o estado do upload nesta aba (null noutra aba ou depois de recarregar). */
export function etapaDoVideo(envio: { estado: "enviando" | "analisando" | "erro" } | null, a: AndamentoDoEstudio | null,
  { trabalhando, agora = Date.now() }: { /** o mind desta conversa está num turno; undefined = esta tela não sabe */ trabalhando?: boolean; agora?: number } = {}): EtapaDoVideo {
  if (envio?.estado === "enviando" || envio?.estado === "erro") return "envio";
  if (!a) return envio ? "analise" : "envio";
  const tipo = a.trabalho?.tipo ?? a.na_fila[0]?.tipo;
  if (!a.analisado || a.fase === "analisando" || (tipo && TRABALHOS_DA_ANALISE.has(tipo) && !a.passos.some((p) => nomeDoAutor(p.autor) !== "dn.estudio"))) return "analise";
  if (tipo && TRABALHOS_DA_PREVIA.has(tipo)) return "previa";
  if (a.recente && a.recente.estado !== "erro" && TRABALHOS_DA_PREVIA.has(a.recente.tipo)) return "pronto";
  // prévia já saiu e ninguém mexeu depois dela (passo do agente mais novo = está editando de novo)
  const ultimoPasso = a.passos[0]?.quando ? Date.parse(a.passos[0].quando) : 0;
  if (a.previa_pronta && Date.parse(a.previa_pronta) >= ultimoPasso) return "pronto";
  // 06/11 (Rodrigo: "ela já tinha acabado e aparecia que estava recebendo um vídeo"): sem prévia depois do último
  // passo, tudo caía em "montando": 30 min depois de qualquer ajuste, e para sempre na aba que enviou o vídeo. O
  // img-3168-2 de 05/11 acabou sem prévia nenhuma. Agora "montando" precisa de alguém trabalhando de fato.
  if (tipo || trabalhando || !a.passos.length) return "montagem";
  const desde = agora - ultimoPasso;
  // a análise acabou e o mind ainda está sendo chamado: ninguém mexeu, mas ele vem
  if (!a.passos.some((p) => nomeDoAutor(p.autor) !== "dn.estudio")) return desde < CHAMANDO_O_MIND ? "montagem" : "pronto";
  // o aviso de turno pode atrasar até 20 s; sem saber do turno (celular, thread), vale uma folga maior
  return desde < (trabalhando === false ? FOLGA_DO_TURNO : SEM_SABER_DO_TURNO) ? "montagem" : "pronto";
}

/** Nome de cada etapa no cartão; o agente aparece pelo nome nas etapas que são dele. */
export function rotuloDaEtapa(e: EtapaDoVideo, agente: string): string {
  return { envio: "Enviando o vídeo", analise: "Analisando a fala e as cenas", montagem: `${agente} montando o corte`,
    previa: "Gerando a prévia", pronto: `${agente} te mostra aqui no chat` }[e];
}
