/**
 * Várias imagens do agente numa mensagem viram uma faixa que desliza, com
 * galeria em tela cheia — item 2.3 do cartão 2880, portado do DN.OS.
 *
 * Os anexos do HS.OS são privados (R2, desde 13/10/2026): cada imagem com `id`
 * precisa do link assinado antes de aparecer. Este componente resolve todos e
 * só então entrega ao carrossel, que no DN.OS fazia isso com outro mecanismo.
 */
import { useEffect, useState } from "react";

import { CarrosselDeImagens, GaleriaDeImagens, fonteSegura } from "@/components/chat/CarrosselDeImagens";
import { urlDoAnexo } from "@/lib/anexos";
import type { MediaAttachment } from "@/lib/mock-data";

export const ehImagemDaFaixa = (att: MediaAttachment) =>
  att.type === "image" || (!att.type && !!att.mimeType?.startsWith("image/"));

/** A faixa só entra com 2 ou mais imagens; uma só continua como estava. */
export const usaFaixa = (media: MediaAttachment[] | undefined) =>
  (media ?? []).filter(ehImagemDaFaixa).length >= 2;

function fonteDireta(att: MediaAttachment): string {
  return att.base64?.startsWith("data:") ? att.base64 : att.url || att.base64 || "";
}

export function FaixaDeImagens({ media }: { media: MediaAttachment[] }) {
  const imagens = media.filter(ehImagemDaFaixa);
  const chave = imagens.map((a) => a.id || fonteDireta(a)).join("|");
  const [lista, setLista] = useState<{ src: string; nome?: string }[] | null>(null);
  const [aberta, setAberta] = useState<number | null>(null);

  useEffect(() => {
    let vivo = true;
    void Promise.all(
      imagens.map(async (a) => {
        const direta = fonteDireta(a);
        const src = a.id && !direta.startsWith("data:") ? await urlDoAnexo(a.id).catch(() => direta) : direta;
        return { src, nome: a.name };
      }),
    ).then((r) => { if (vivo) setLista(r.filter((x) => x.src && fonteSegura(x.src))); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  if (!lista) return <div className="my-2 h-48 w-full max-w-md animate-pulse rounded-xl bg-muted/40" />;
  return (
    <>
      <CarrosselDeImagens imagens={lista} onAbrir={setAberta} />
      <GaleriaDeImagens imagens={aberta === null ? null : lista} indice={aberta ?? 0} onFechar={() => setAberta(null)} />
    </>
  );
}
