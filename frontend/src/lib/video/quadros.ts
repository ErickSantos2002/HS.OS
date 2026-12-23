/* Tira de quadros (04/10): a faixa Vídeo mostra a imagem de cada trecho, como no CapCut.
   O serviço do dn.estudio faz uma imagem por arquivo (quadros lado a lado, 64 px de altura,
   um a cada `passo` segundos); aqui ela é pedida uma vez e guardada. */
import { useEffect, useState } from "react";
import { passo } from "@/lib/video/abertura";

export interface Tira { url: string; passo: number; quadros: number; largura: number; altura: number }

const tiras = new Map<string, Tira | null>();
const pedidos = new Set<string>();
const ouvintes = new Set<() => void>();

function pedir(base: string, arquivo: string) {
  const k = `${base}|${arquivo}`;
  if (tiras.has(k) || pedidos.has(k)) return;
  pedidos.add(k);
  const info = `${base}/quadros/${encodeURIComponent(arquivo)}`;
  void fetch(info).then((r) => r.json()).then((j: { ok?: boolean; passo: number; quadros: number }) => {
    if (!j?.ok) throw Error("sem tira");
    const img = new Image();
    img.onload = () => { passo(`tira:${arquivo.slice(0, 30)}:${img.naturalWidth}x${img.naturalHeight}:${j.quadros}q`); tiras.set(k, { url: img.src, passo: j.passo, quadros: j.quadros, largura: img.naturalWidth / j.quadros, altura: img.naturalHeight }); ouvintes.forEach((f) => f()); passo("tira:avisou"); };
    img.onerror = () => tiras.set(k, null);
    img.src = `${info}.jpg`;
  }).catch(() => tiras.set(k, null)).finally(() => pedidos.delete(k));
}

/** Tiras dos arquivos de vídeo do projeto (sem serviço, não há tira). */
export function useTiras(base: string | undefined, arquivos: string[]) {
  const [, setVersao] = useState(0);
  useEffect(() => {
    const f = () => setVersao((v) => v + 1);
    ouvintes.add(f);
    return () => { ouvintes.delete(f); };
  }, []);
  const chave = arquivos.join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave já diz quando mudou
  useEffect(() => { if (base) arquivos.forEach((a) => pedir(base, a)); }, [base, chave]);
  return (arquivo: string | undefined) => (base && arquivo ? tiras.get(`${base}|${arquivo}`) ?? undefined : undefined);
}
