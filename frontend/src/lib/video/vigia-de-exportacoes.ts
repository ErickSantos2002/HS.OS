/* Vigia das exportações do dn.estudio (14/10). A Dali pediu o mesmo final 4 vezes porque não via o andamento.
   Quem exporta registra aqui; o vigia pergunta à máquina de vídeo (andamento.json / estado.json do projeto) e todas
   as telas leem o mesmo estado: a janela de andamento, o selo no editor, o cartão na lista e o selo no menu Tools.
   Fica guardado no navegador: fechar o editor, trocar de tela ou recarregar não perde o acompanhamento, e o aviso
   de "pronto" chega onde a pessoa estiver. */
import { useSyncExternalStore } from "react";

export type FaseDaExportacao = "fila" | "gerando" | "pronto" | "erro";

export interface Exportacao {
  projeto: string; nome: string; servico: string;
  desde: number;            // quando foi pedido (ms)
  fase: FaseDaExportacao;
  antes?: number;           // na fila: quantos trabalhos na frente
  pct?: number | null; etapa?: string | null;
  comecou?: number | null;  // quando a máquina começou este final (ms)
  url?: string; capa?: string; erro?: string;
  duracao?: number;         // segundos do vídeo (para a estimativa antes do primeiro %)
  avisado?: boolean;        // o "pronto" já foi anunciado
}

const CHAVE = "dnos-estudio-exportacoes";
const GUARDAR_PRONTO_MS = 30 * 60_000;

let lista: Exportacao[] = ler();
const ouvintes = new Set<() => void>();
const aoTerminar = new Set<(e: Exportacao) => void>();
let relogio: number | null = null;

function ler(): Exportacao[] {
  try { return (JSON.parse(localStorage.getItem(CHAVE) ?? "[]") as Exportacao[]).filter((e) => e && e.projeto && e.servico && !/\/a\/\d+\.e\./.test(e.servico)); } catch { return []; }
}
function gravar() {
  try { localStorage.setItem(CHAVE, JSON.stringify(lista)); } catch { /* sem storage: vale só nesta aba */ }
  ouvintes.forEach((o) => o());
}
function mudar(projeto: string, m: Partial<Exportacao>) {
  lista = lista.map((e) => (e.projeto === projeto ? { ...e, ...m } : e));
  gravar();
}

export const ativa = (e: Exportacao) => e.fase === "fila" || e.fase === "gerando";

/** ⚠️ `servico` fica no navegador: só o link de leitura (`linkNovoDe`), nunca a chave de escrita do editor.
    Começa a acompanhar (ou retoma, se já havia uma deste projeto). */
export function registrarExportacao(e: Omit<Exportacao, "fase">) {
  lista = [...lista.filter((x) => x.projeto !== e.projeto), { ...e, fase: "fila" }];
  gravar();
  ligar();
}

/** Saiu da conta: o próximo a usar este computador não acompanha nem abre os vídeos de quem saiu. */
export function esquecerExportacoes() { lista = []; desligar(); try { localStorage.removeItem(CHAVE); } catch { /* sem storage */ } ouvintes.forEach((o) => o()); }

/** Some da lista (a pessoa fechou o aviso de pronto/erro). */
export function esquecerExportacao(projeto: string) {
  lista = lista.filter((e) => e.projeto !== projeto);
  gravar();
}

export function aoTerminarExportacao(f: (e: Exportacao) => void) { aoTerminar.add(f); return () => { aoTerminar.delete(f); }; }

async function conferir(e: Exportacao) {
  const a = await fetch(`${e.servico}/andamento.json`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
  if (!a) return;
  if (a.trabalho?.tipo === "final") {
    mudar(e.projeto, { fase: "gerando", pct: typeof a.trabalho.pct === "number" ? Math.round(a.trabalho.pct) : null, etapa: a.trabalho.etapa ?? null, comecou: a.trabalho.desde ?? e.comecou ?? null, antes: 0 });
    return;
  }
  const naFila = Array.isArray(a.na_fila) ? a.na_fila.find((x: { tipo?: string }) => x?.tipo === "final") : null;
  if (naFila) { mudar(e.projeto, { fase: "fila", antes: Number(naFila.antes) || 0 }); return; }
  // nenhum final rodando nem esperando: ou ficou pronto, ou deu erro
  const est = await fetch(`${e.servico}/estado.json`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
  const f = est?.saidas?.final;
  if (f && Date.parse(f.quando) >= e.desde - 1000) {
    mudar(e.projeto, { fase: "pronto", url: f.url, ...(f.capa_url ? { capa: f.capa_url } : {}), pct: 100 });
  } else if (a.recente?.tipo === "final" && a.recente.estado === "erro" && Number(a.recente.fim) >= e.desde) {
    mudar(e.projeto, { fase: "erro", erro: a.recente.erro ?? "a máquina de vídeo não conseguiu gerar este vídeo" });
  } else if (Date.now() - e.desde > 3 * 60_000 && !est) {
    // a máquina não responde há 3 min: segue tentando, sem mudar a fase
  }
}

async function rodada() {
  const agora = Date.now();
  // pronto/erro antigos saem sozinhos
  const antes = lista.length;
  lista = lista.filter((e) => ativa(e) || agora - e.desde < GUARDAR_PRONTO_MS);
  if (lista.length !== antes) gravar();
  for (const e of lista.filter(ativa)) await conferir(e).catch(() => {});
  for (const e of lista.filter((x) => !ativa(x) && !x.avisado)) {
    mudar(e.projeto, { avisado: true });
    aoTerminar.forEach((f) => f({ ...e, avisado: true }));
  }
  if (!lista.some(ativa)) desligar();
}

function ligar() {
  if (relogio !== null || typeof window === "undefined") return;
  const passo = () => {
    void rodada().finally(() => {
      if (relogio === null) return;
      // com a aba à vista, a cada 4 s; escondida, a cada 15 s (o aviso de pronto chega igual)
      relogio = window.setTimeout(passo, document.visibilityState === "visible" ? 4000 : 15000);
    });
  };
  relogio = window.setTimeout(passo, 500);
}
function desligar() { if (relogio !== null) { window.clearTimeout(relogio); relogio = null; } }

/** Chamado uma vez pelo layout do dn.os: retoma o que estava sendo acompanhado antes de recarregar. */
export function iniciarVigiaDeExportacoes() { if (lista.some(ativa) || lista.some((e) => !e.avisado)) ligar(); }

function assinar(o: () => void) { ouvintes.add(o); return () => { ouvintes.delete(o); }; }
export function useExportacoes(): Exportacao[] { return useSyncExternalStore(assinar, () => lista); }
export function useExportacao(projeto: string | undefined): Exportacao | null {
  return useSyncExternalStore(assinar, () => (projeto ? lista.find((e) => e.projeto === projeto) ?? null : null));
}

// ---------- textos (puros)

/** O que mostrar agora: "Na fila: 1 vídeo antes do seu", "Desenhando a legenda", "Juntando tudo"… */
export function descreverFase(e: Pick<Exportacao, "fase" | "antes" | "etapa" | "erro">): string {
  if (e.fase === "pronto") return "Pronto";
  if (e.fase === "erro") return e.erro ? `Não deu certo: ${e.erro}` : "Não deu certo";
  if (e.fase === "fila") {
    const n = e.antes ?? 0;
    return n <= 0 ? "Na fila: começa em instantes" : `Na fila: ${n} ${n === 1 ? "vídeo" : "vídeos"} antes do seu`;
  }
  const t = (e.etapa ?? "").toLowerCase();
  if (/limp|voz|som/.test(t) && !/junt/.test(t)) return "Limpando o som";
  if (/legenda/.test(t)) return "Desenhando a legenda";
  if (/atr[aá]s|recorte|pessoa/.test(t)) return "Recortando a pessoa";
  if (/molde|motion|cena/.test(t)) return "Montando as cenas animadas";
  if (/junt/.test(t)) return "Juntando tudo";
  if (/leve|720/.test(t)) return "Deixando o arquivo leve";
  if (/imagem/.test(t)) return "Montando a imagem";
  return "Gerando o vídeo";
}

/** Segundos que faltam, ou null quando ainda não dá para estimar. Depois de 8%, pelo ritmo real; antes, ~4 s
 *  de máquina por segundo de vídeo (média dos finais de 14/10). */
export function estimarRestante(e: Pick<Exportacao, "fase" | "pct" | "comecou" | "duracao">, agora = Date.now()): number | null {
  if (e.fase !== "gerando") return null;
  const pct = e.pct ?? 0;
  if (pct >= 8 && e.comecou) {
    const passou = (agora - e.comecou) / 1000;
    return Math.max(5, Math.round((passou / pct) * (100 - pct)));
  }
  return e.duracao ? Math.round(e.duracao * 4 * (1 - pct / 100)) : null;
}

export function falarTempo(s: number): string {
  if (s < 60) return "menos de 1 minuto";
  const m = Math.round(s / 60);
  return m === 1 ? "cerca de 1 minuto" : `cerca de ${m} minutos`;
}
