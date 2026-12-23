/**
 * Vídeo novo pela tela do HS.Estúdio (#2801): cria o projeto, envia os arquivos,
 * começa a análise e só então avisa a Cora. Mora fora do React para o envio
 * continuar quando a pessoa sai da tela.
 *
 * ⚠️ A ordem é a regra: recado antes do `iniciar` faz a Cora procurar um vídeo
 * que ainda não chegou. E tentar de novo recomeça da etapa que falhou, no mesmo
 * projeto: recriar deixava um rascunho órfão e reenviava gigabytes.
 */
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { api, lerUsuarioDoToken } from "@/lib/api";
import { appendToConversations } from "@/lib/chat-persistence";
import { sendMessageInBackground } from "@/lib/chat-sender";
import { enviarArquivo } from "@/lib/video/envio";

export const CORA = "cora";
export const TETO_POR_ARQUIVO = 8 * 1024 ** 3;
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
  void api(`/estudio/projetos/${encodeURIComponent(projeto)}`, { method: "DELETE" }).catch(() => { /* o motor recolhe rascunho parado em 1 dia */ });
};
const segurarAba = (e: BeforeUnloadEvent) => { e.preventDefault(); };

async function rodar() {
  const { pedido } = atual!;
  const este = (cancelador = new AbortController());
  const antes = (i: number) => pedido.arquivos.slice(0, i).reduce((s, f) => s + f.size, 0);
  window.addEventListener("beforeunload", segurarAba);
  try {
    if (atual!.etapa === "criando") {
      const r = await api<{ projeto: string; base: string }>("/estudio/projetos", {
        method: "POST", body: { nome: pedido.nome, bytes: atual!.total, pasta_id: pedido.pasta },
      });
      if (este.signal.aborted) { apagarRascunho(r.projeto); return; }
      base = r.base;
      mudar({ projeto: r.projeto, etapa: "enviando" });
    }
    if (atual!.etapa === "enviando") {
      comecouCom = antes(atual!.arquivo) + confirmado;
      mudar({ desde: Date.now() });
      for (let i = atual!.arquivo; i < pedido.arquivos.length; i++) {
        const f = pedido.arquivos[i];
        mudar({ arquivo: i });
        await enviarArquivo(`${base}/upload?nome=${encodeURIComponent(f.name)}`, f, (fr) => mudar({ enviado: antes(i) + fr * f.size }),
          { inicio: confirmado, aoConfirmar: (n) => { confirmado = n; }, sinal: este.signal });
        confirmado = 0;
        mudar({ arquivo: i + 1, enviado: antes(i + 1) });
      }
      mudar({ etapa: "iniciando" });
    }
    if (atual!.etapa === "iniciando") {
      await comecarAnalise(pedido.links);
      mudar({ etapa: "avisando" });
    }
    await avisarCora(recadoParaCora(pedido, atual!.projeto!));
    mudar({ etapa: "pronto" });
    toast.success(`"${pedido.nome}" chegou ao Estúdio`, { description: "A Cora está analisando e avisa na conversa." });
  } catch (e) {
    if (este.signal.aborted) return;
    const erro = e instanceof Error ? e.message : String(e);
    mudar({ erro });
    toast.error(`O envio de "${pedido.nome}" parou`, { description: erro });
  } finally {
    window.removeEventListener("beforeunload", segurarAba);
  }
}

export function enviarVideo(pedido: PedidoDeVideo) {
  if (enviando(atual)) return;
  base = null; confirmado = 0; comecouCom = 0;
  atual = { pedido, etapa: "criando", projeto: null, arquivo: 0, enviado: 0, total: pedido.arquivos.reduce((s, f) => s + f.size, 0), desde: Date.now(), erro: null };
  mudar({});
  void rodar();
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
  mudar(null);
  // depois de começar a análise o vídeo já é da pessoa: fica na lista
  if (projeto && etapa === "enviando") apagarRascunho(projeto);
  return pedido;
}
