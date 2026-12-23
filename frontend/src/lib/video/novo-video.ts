/**
 * Vídeo novo pela tela do HS.Estúdio (#2801): cria o projeto, envia os arquivos,
 * começa a análise e só então avisa a Cora. Mora fora do React para o envio
 * continuar quando a pessoa sai da tela.
 *
 * ⚠️ A ordem é a regra: recado antes do `iniciar` faz a Cora procurar um vídeo
 * que ainda não chegou. E tentar de novo recomeça da etapa que falhou, no mesmo
 * projeto: recriar deixava um rascunho órfão e reenviava gigabytes.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { api, ErroApi, lerUsuarioDoToken } from "@/lib/api";
import { appendToConversations } from "@/lib/chat-persistence";
import { sendMessageInBackground } from "@/lib/chat-sender";
import { enviarArquivo } from "@/lib/video/envio";

export const CORA = "cora";
/** `ARQUIVO_MAX` do motor. */
export const TETO_POR_ARQUIVO = 8_000_000_000;
/** O que o motor aceita (`EXT_DE_MIDIA` em `estudio-video/servico.mjs`). */
const MIDIA = /\.(mp4|mov|m4v|webm|mkv|avi|jpe?g|png|webp|mp3|wav|m4a)$/i;

export interface PedidoDeVideo { nome: string; arquivos: File[]; links: string[]; recado: string; pasta: string | null }
export type EtapaDoEnvio = "criando" | "enviando" | "iniciando" | "avisando" | "pronto";
export interface EnvioDeVideo {
  pedido: PedidoDeVideo; etapa: EtapaDoEnvio; projeto: string | null;
  /** índice do arquivo que está subindo e quanto já subiu ao todo, em bytes */
  arquivo: number; enviado: number; total: number; desde: number; erro: string | null;
}

let atual: EnvioDeVideo | null = null;
let base: string | null = null;
let confirmado = 0; // do arquivo que está subindo
let comecouCom = 0; // bytes que já estavam lá quando esta tentativa começou
let cancelador: AbortController | null = null;
const ouvintes = new Set<() => void>();

function mudar(m: Partial<EnvioDeVideo> | null) {
  atual = m && atual ? { ...atual, ...m } : null;
  ouvintes.forEach((o) => o());
}
const assinar = (o: () => void) => { ouvintes.add(o); return () => { ouvintes.delete(o); }; };
export const useEnvioDeVideo = () => useSyncExternalStore(assinar, () => atual);
export const enviando = (e: EnvioDeVideo | null) => !!e && !e.erro && e.etapa !== "pronto";
export const esquecerEnvio = () => { if (!enviando(atual)) mudar(null); };

// ---------- o envio que sobrevive ao fechar da aba. O navegador não devolve o arquivo: a pessoa escolhe de novo, e
// nome, tamanho e data dizem se é o mesmo. O link do vídeo não é guardado: é chave de escrita; pede-se outro.
interface Guardado {
  projeto: string; nome: string; recado: string; links: string[]; pasta: string | null;
  arquivos: { nome: string; tamanho: number; data: number }[]; arquivo: number; confirmado: number;
}
const TRAVA = "hsos-estudio-envio";
const chave = () => `hsos.estudio.envio.${lerUsuarioDoToken() ?? ""}`;
function lerGuardado(): Guardado | null {
  try {
    const g = JSON.parse(localStorage.getItem(chave()) ?? "null") as Guardado | null;
    return g?.projeto && Array.isArray(g.arquivos) ? g : null;
  } catch { return null; }
}
function guardar() {
  if (!atual?.projeto) return;
  const { projeto, arquivo, pedido: p } = atual;
  const g: Guardado = {
    projeto, nome: p.nome, recado: p.recado, links: p.links, pasta: p.pasta, arquivo, confirmado,
    arquivos: p.arquivos.map((f) => ({ nome: f.name, tamanho: f.size, data: f.lastModified })),
  };
  try { localStorage.setItem(chave(), JSON.stringify(g)); } catch { /* sem espaço no navegador: só não retoma */ }
}
/** Só o registro deste projeto: outra aba pode estar enviando outro. */
function esquecerGuardado(projeto: string | null) {
  try { if (projeto && lerGuardado()?.projeto === projeto) localStorage.removeItem(chave()); } catch { /* idem */ }
}
async function emOutraAba(): Promise<boolean> {
  const l = await navigator.locks?.query().catch(() => null);
  return !!l?.held?.some((x) => x.name === TRAVA);
}
/** Segura a trava enquanto esta aba envia. Fechar a aba solta sozinho. */
function travar(): () => void {
  let soltar = () => {};
  const fim = new Promise<void>((ok) => { soltar = ok; });
  void navigator.locks?.request(TRAVA, () => fim);
  return soltar;
}
/** Os arquivos do pedido na ordem do envio guardado, ou null se não são exatamente os mesmos. */
function mesmosArquivos(g: Guardado, arquivos: File[]): File[] | null {
  if (g.arquivos.length !== arquivos.length) return null;
  const sobra = [...arquivos];
  const achados = g.arquivos.map((a) => {
    const i = sobra.findIndex((f) => f.name === a.nome && f.size === a.tamanho && f.lastModified === a.data);
    return i < 0 ? null : sobra.splice(i, 1)[0];
  });
  return achados.every((f): f is File => !!f) ? achados : null;
}

/** Envio que ficou pela metade e não está andando em aba nenhuma. */
export function useEnvioPendente(): { nome: string; pct: number } | null {
  const envio = useEnvioDeVideo();
  const andando = !!envio && envio.etapa !== "pronto";
  const [pendente, setPendente] = useState<{ nome: string; pct: number } | null>(null);
  useEffect(() => {
    let vivo = true;
    const olhar = async () => {
      const g = andando ? null : lerGuardado();
      const parado = g && !(await emOutraAba()) ? g : null;
      if (!vivo) return;
      const total = parado?.arquivos.reduce((s, a) => s + a.tamanho, 0) ?? 0;
      const feito = parado ? parado.arquivos.slice(0, parado.arquivo).reduce((s, a) => s + a.tamanho, 0) + parado.confirmado : 0;
      setPendente(parado ? { nome: parado.nome, pct: Math.round((feito / Math.max(1, total)) * 100) } : null);
    };
    const mexeu = () => { void olhar(); };
    mexeu();
    window.addEventListener("storage", mexeu);
    ouvintes.add(mexeu);
    return () => { vivo = false; window.removeEventListener("storage", mexeu); ouvintes.delete(mexeu); };
  }, [andando]);
  return pendente;
}
export function descartarPendente() {
  const g = lerGuardado();
  if (!g) return;
  apagarRascunho(g.projeto);
  esquecerGuardado(g.projeto);
  ouvintes.forEach((o) => o());
}

/** Por que este arquivo não serve, ou null. */
export function recusaDoArquivo(f: Pick<File, "name" | "size">): string | null {
  if (!MIDIA.test(f.name)) return `${f.name} não é vídeo, foto nem áudio.`;
  if (f.size > TETO_POR_ARQUIVO) return `${f.name} passa de 8 GB.`;
  return f.size ? null : `${f.name} está vazio.`;
}

export const lerLinks = (texto: string) => texto.split(/\s+/).filter((l) => /^https?:\/\/\S+\.\S+/.test(l));

/** Segundos que faltam pelo ritmo desta tentativa, ou null enquanto não dá para dizer. */
export function faltaDoEnvio(e: EnvioDeVideo, agora = Date.now()): number | null {
  const passou = (agora - e.desde) / 1000, andou = e.enviado - comecouCom;
  return e.etapa !== "enviando" || passou < 5 || andou <= 0 ? null : ((e.total - e.enviado) * passou) / andou;
}

export function recadoParaCora(p: Pick<PedidoDeVideo, "nome" | "recado">, projeto: string): string {
  return `Enviei um vídeo novo pelo Estúdio: "${p.nome}" (projeto ${projeto}). A análise já começou.\n\n${p.recado || "Monte uma primeira versão e me mostre para eu aprovar."}`;
}

async function avisarCora(texto: string) {
  const pessoa = lerUsuarioDoToken();
  if (!pessoa) throw Error("entre de novo no HS.OS para falar com a Cora");
  const gravada = await appendToConversations(pessoa, CORA, {
    id: `m${Date.now()}-estudio`, agentId: CORA, role: "user", content: texto, timestamp: new Date().toISOString(), channel: "web",
  });
  sendMessageInBackground(CORA, [gravada]);
}

async function comecarAnalise(links: string[]) {
  const r = await fetch(`${base}/iniciar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ links }) }).catch(() => null);
  if (!r) throw Error("o Estúdio não respondeu");
  // 409 = já começou: a resposta da tentativa anterior é que se perdeu
  if (r.ok || r.status === 409) return;
  throw Error((await r.json().catch(() => null))?.erro ?? "a análise não começou");
}

const apagarRascunho = (projeto: string) => {
  void api(`/estudio/projetos/${encodeURIComponent(projeto)}?so_rascunho=true`, { method: "DELETE" }).catch(() => { /* o motor recolhe rascunho parado em 1 dia */ });
};
const segurarAba = (e: BeforeUnloadEvent) => { e.preventDefault(); };

/** Mesmo arquivo de um envio que parou: segue no mesmo vídeo, de onde o motor já tem. */
async function retomar() {
  const g = lerGuardado(), arquivos = g && mesmosArquivos(g, atual!.pedido.arquivos);
  if (!g || !arquivos) return;
  const r = await api<{ base: string | null; comecou: boolean }>(`/estudio/projetos/${encodeURIComponent(g.projeto)}/retomar`, { method: "POST" })
    .catch((e) => { if (e instanceof ErroApi && e.status === 404) return null; throw e; });
  if (!atual) return; // cancelou enquanto perguntava
  if (!r) {
    esquecerGuardado(g.projeto); // recolhido depois de um dia parado: começa outro
    return;
  }
  base = r.base; confirmado = g.confirmado;
  const enviado = arquivos.slice(0, g.arquivo).reduce((s, f) => s + f.size, 0) + g.confirmado;
  const { pedido } = atual;
  mudar({
    projeto: g.projeto, etapa: r.comecou ? "avisando" : "enviando", arquivo: g.arquivo, enviado,
    pedido: { ...pedido, arquivos, nome: g.nome, pasta: g.pasta, recado: pedido.recado || g.recado, links: pedido.links.length ? pedido.links : g.links },
  });
}

async function rodar() {
  const este = (cancelador = new AbortController());
  const antes = (i: number) => atual!.pedido.arquivos.slice(0, i).reduce((s, f) => s + f.size, 0);
  let soltar = () => {};
  window.addEventListener("beforeunload", segurarAba);
  try {
    if (await emOutraAba()) throw Error("Um vídeo já está sendo enviado em outra aba do HS.OS.");
    if (este.signal.aborted) return;
    soltar = travar();
    if (atual!.etapa === "criando") await retomar();
    if (este.signal.aborted) return;
    const { pedido } = atual!;
    if (atual!.etapa === "criando") {
      const r = await api<{ projeto: string; base: string }>("/estudio/projetos", {
        method: "POST", body: { nome: pedido.nome, bytes: atual!.total, pasta_id: pedido.pasta },
      });
      if (este.signal.aborted) { apagarRascunho(r.projeto); return; }
      base = r.base;
      mudar({ projeto: r.projeto, etapa: "enviando" });
      guardar();
    }
    if (atual!.etapa === "enviando") {
      comecouCom = antes(atual!.arquivo) + confirmado;
      mudar({ desde: Date.now() });
      for (let i = atual!.arquivo; i < pedido.arquivos.length; i++) {
        const f = pedido.arquivos[i];
        mudar({ arquivo: i });
        await enviarArquivo(`${base}/upload?n=${i}&nome=${encodeURIComponent(f.name)}`, f, (fr) => mudar({ enviado: antes(i) + fr * f.size }),
          { inicio: confirmado, aoConfirmar: (n) => { confirmado = n; guardar(); }, sinal: este.signal });
        confirmado = 0;
        mudar({ arquivo: i + 1, enviado: antes(i + 1) });
        guardar();
      }
      mudar({ etapa: "iniciando" });
    }
    if (atual!.etapa === "iniciando") {
      await comecarAnalise(pedido.links);
      mudar({ etapa: "avisando" });
    }
    await avisarCora(recadoParaCora(pedido, atual!.projeto!));
    esquecerGuardado(atual!.projeto);
    mudar({ etapa: "pronto" });
    toast.success(`"${pedido.nome}" chegou ao Estúdio`, { description: "A Cora está analisando e avisa na conversa." });
  } catch (e) {
    if (este.signal.aborted) return;
    const erro = e instanceof Error ? e.message : String(e);
    mudar({ erro });
    toast.error(`O envio de "${atual!.pedido.nome}" parou`, { description: erro });
  } finally {
    soltar();
    if (cancelador === este) window.removeEventListener("beforeunload", segurarAba);
  }
}

/** `false` = já há um envio em andamento nesta aba. */
export function enviarVideo(pedido: PedidoDeVideo): boolean {
  if (enviando(atual)) return false;
  base = null; confirmado = 0; comecouCom = 0;
  atual = { pedido, etapa: "criando", projeto: null, arquivo: 0, enviado: 0, total: pedido.arquivos.reduce((s, f) => s + f.size, 0), desde: Date.now(), erro: null };
  mudar({});
  void rodar();
  return true;
}

export function tentarDeNovo() {
  if (!atual?.erro) return;
  mudar({ erro: null });
  void rodar();
}

/** Para o envio e tira o rascunho da lista. Devolve o que a pessoa tinha preenchido. */
export function cancelarEnvio(): PedidoDeVideo | null {
  if (!atual) return null;
  const { pedido, projeto, etapa } = atual;
  cancelador?.abort();
  window.removeEventListener("beforeunload", segurarAba);
  esquecerGuardado(projeto);
  mudar(null);
  // depois de começar a análise o vídeo já é da pessoa: fica na lista (o motor confere)
  if (projeto && (etapa === "enviando" || etapa === "iniciando")) apagarRascunho(projeto);
  return pedido;
}
