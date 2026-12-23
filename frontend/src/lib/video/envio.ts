/* Envio de arquivo para o serviço do dn.estudio (04/10). Os vídeos brutos têm de 1 a 5 GB e a
   Cloudflare (estudio.dnia.ai) barra corpo acima de 100 MB: acima de 50 MB o arquivo vai em
   pedaços (?offset=&total=), um de cada vez. Se a conexão cair, tenta de novo; se o serviço
   disser que já tem outra quantidade (409 com `recebido`), continua dali. */

// 14/10: 50 → 16 MB. Cada pedaço é um pedido só pela Cloudflare (teto de ~100 s por pedido); com a subida lenta até a
// máquina de vídeo, pedaço grande estourava o tempo e "a conexão caiu" se repetia no mesmo ponto até desistir.
export const TAMANHO_DO_PEDACO = 16 * 1024 * 1024;

type Resposta = { ok?: boolean; erro?: string; parcial?: boolean; recebido?: number } & Record<string, unknown>;
class ErroDeEnvio extends Error { constructor(msg: string, readonly recebido?: number, readonly definitivo = false) { super(msg); } }

/** 14/10: pedaço que fica este tempo sem andar é dado como travado e mandado de novo (antes esperava para sempre:
 *  o envio pelo chat da Cora parava em 40% sem erro nem "Continuar envio"). */
export const PEDACO_PARADO_MS = 60_000;

function postar(url: string, corpo: Blob, aoAndar: (fracao: number) => void, sinal?: AbortSignal): Promise<Resposta> {
  return new Promise((ok, falha) => {
    if (sinal?.aborted) return falha(new ErroDeEnvio("envio cancelado", undefined, true));
    const x = new XMLHttpRequest();
    const cancelar = () => { x.abort(); falha(new ErroDeEnvio("envio cancelado", undefined, true)); };
    sinal?.addEventListener("abort", cancelar);
    x.open("POST", url);
    let andou = Date.now();
    const vigia = window.setInterval(() => {
      if (Date.now() - andou > PEDACO_PARADO_MS) { window.clearInterval(vigia); x.abort(); falha(new ErroDeEnvio("o envio parou de andar")); }
    }, 5_000);
    const fim = () => { window.clearInterval(vigia); sinal?.removeEventListener("abort", cancelar); };
    x.upload.onprogress = (e) => { andou = Date.now(); if (e.lengthComputable) aoAndar(e.loaded / e.total); };
    // depois de mandar o pedaço inteiro, o serviço ainda grava em disco antes de responder: isso não é travar
    x.upload.onload = () => { andou = Date.now() + 120_000; };
    x.onloadend = fim;
    x.onload = () => {
      let j: Resposta | null = null;
      try { j = JSON.parse(x.responseText); } catch { /* sem corpo */ }
      if (x.status >= 200 && x.status < 300 && j?.ok) return ok(j);
      if (x.status === 409 && typeof j?.recebido === "number") return falha(new ErroDeEnvio("pedaço fora de ordem", j.recebido));
      // erro dito pelo serviço (sem espaço, formato, link vencido) não melhora tentando de novo
      falha(new ErroDeEnvio(j?.erro ?? (x.status === 413 ? "arquivo grande demais para um envio só" : `o Estúdio respondeu ${x.status}`), undefined, (x.status >= 400 && x.status < 500) || x.status === 507));
    };
    x.onerror = () => falha(new ErroDeEnvio("a conexão caiu no meio do envio"));
    x.send(corpo);
  });
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Envia `arquivo` para `url` (que já traz ?nome=…) e devolve a resposta final do serviço.
 * `inicio` retoma um envio que parou (o serviço corrige com 409 se tiver outra quantidade);
 * `aoConfirmar` recebe quanto o serviço já guardou depois de cada pedaço.
 */
export async function enviarArquivo(url: string, arquivo: File, aoAndar?: (fracao: number) => void,
  opcoes: { inicio?: number; aoConfirmar?: (recebido: number) => void; sinal?: AbortSignal } = {}): Promise<Resposta> {
  const andar = (f: number) => aoAndar?.(Math.max(0, Math.min(1, f)));
  if (arquivo.size <= TAMANHO_DO_PEDACO) return postar(url, arquivo, andar, opcoes.sinal);
  const sep = url.includes("?") ? "&" : "?";
  let offset = Math.max(0, Math.min(arquivo.size - 1, Math.floor(opcoes.inicio ?? 0))), falhas = 0;
  while (offset < arquivo.size) {
    const fim = Math.min(arquivo.size, offset + TAMANHO_DO_PEDACO);
    try {
      const j = await postar(`${url}${sep}offset=${offset}&total=${arquivo.size}`, arquivo.slice(offset, fim), (f) => andar((offset + f * (fim - offset)) / arquivo.size), opcoes.sinal);
      falhas = 0;
      if (!j.parcial) { andar(1); opcoes.aoConfirmar?.(arquivo.size); return j; }
      offset = Number(j.recebido);
      opcoes.aoConfirmar?.(offset);
    } catch (e) {
      const erro = e instanceof ErroDeEnvio ? e : new ErroDeEnvio(String(e));
      if (erro.recebido !== undefined) { offset = erro.recebido; opcoes.aoConfirmar?.(offset); continue; }
      if (erro.definitivo || ++falhas > 5) throw erro;
      await esperar(1500 * falhas);
    }
  }
  throw new ErroDeEnvio("o envio terminou sem resposta do Estúdio");
}
