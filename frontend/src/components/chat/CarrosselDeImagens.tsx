/*
 * Carrossel de imagens (portado do DN.OS; lá 29/09/2026): quando um agente entrega
 * várias imagens na mesma mensagem (o carrossel de posts da Kira, por exemplo),
 * elas empilhavam uma embaixo da outra e a conversa virava um paredão. Agora:
 * - no chat, uma faixa que desliza para o lado, com o contador "3/8";
 * - ao tocar, a galeria em tela cheia (GaleriaDeImagens) com setas, teclado,
 *   deslizar com o dedo e as miniaturas embaixo.
 * Vale para qualquer agente.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Images, X } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";

/** Baixa uma imagem com o nome dado; se o navegador recusar, abre numa aba. */
/** Só esquemas de imagem: o link pode ter vindo do agente (`javascript:` não abre). */
export function fonteSegura(src: string): boolean {
  return /^(https?:|blob:|data:image\/)/i.test(src.trim());
}

async function baixar(src: string, nome: string) {
  if (!fonteSegura(src)) return;
  try {
    const r = await fetch(src);
    if (!r.ok) throw new Error(String(r.status));
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    window.open(src, "_blank", "noopener,noreferrer");
  }
}

export function CarrosselDeImagens({ imagens: guardadas, onAbrir }: {
  imagens: { src: string; nome?: string }[];
  onAbrir: (indice: number) => void;
}) {
  // HS.OS: o link assinado já vem resolvido (`FaixaDeImagens`).
  const abertas = guardadas.map((g) => g.src);
  const imagens = guardadas.map((g, i) => ({ ...g, src: abertas[i] ?? "" }));
  const faixa = useRef<HTMLDivElement>(null);
  const [atual, setAtual] = useState(0);
  // Bordas com mais slides além delas: esmaecem, em vez de cortar seco (29/09).
  const [bordas, setBordas] = useState({ antes: false, depois: false });

  const aoRolar = useCallback(() => {
    const el = faixa.current; if (!el) return;
    const card = el.firstElementChild as HTMLElement | null;
    const passo = card ? card.offsetWidth + 8 : 1;
    const rola = el.scrollWidth > el.clientWidth + 4;
    const noFim = !rola || el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setAtual(rola && noFim ? imagens.length - 1 : Math.min(imagens.length - 1, Math.max(0, Math.round(el.scrollLeft / passo))));
    setBordas({ antes: el.scrollLeft > 4, depois: !noFim });
  }, [imagens.length]);

  useEffect(() => {
    aoRolar();
    const el = faixa.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(aoRolar);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aoRolar]);

  const mascara = bordas.antes || bordas.depois
    ? `linear-gradient(to right, ${bordas.antes ? "transparent 0, #000 48px" : "#000 0"}, ${bordas.depois ? "#000 calc(100% - 64px), transparent 100%" : "#000 100%"})`
    : undefined;

  const irPara = (i: number) => {
    const el = faixa.current; if (!el) return;
    const card = el.children[i] as HTMLElement | undefined;
    if (card) el.scrollTo({ left: card.offsetLeft - el.offsetLeft, behavior: "smooth" });
  };

  return (
    <div className="mt-1 w-full min-w-0">
      <div className="mb-1.5 flex items-center gap-2 text-[11px] text-muted-foreground">
        <Images className="h-3.5 w-3.5" aria-hidden />
        <span>{imagens.length} imagens</span>
        <button type="button" onClick={() => onAbrir(atual)} className="ml-auto underline-offset-2 hover:text-foreground hover:underline">
          Ver em tela cheia
        </button>
      </div>
      <div className="group relative">
        <div
          ref={faixa}
          onScroll={aoRolar}
          style={mascara ? { maskImage: mascara, WebkitMaskImage: mascara } : undefined}
          className="flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-smooth pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label={`Carrossel com ${imagens.length} imagens`}
        >
          {imagens.map((img, i) => (
            <button
              key={`${i}-${guardadas[i].src.slice(-24)}`}
              type="button"
              onClick={() => onAbrir(i)}
              className="relative aspect-[4/5] w-[46%] max-w-[210px] shrink-0 snap-start overflow-hidden rounded-xl border border-border/50 bg-muted/40 sm:w-[190px]"
              aria-label={`Abrir imagem ${i + 1} de ${imagens.length}`}
            >
              <img src={img.src || undefined} alt={img.nome ?? `Imagem ${i + 1}`} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]" />
            </button>
          ))}
        </div>
        <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 font-mono text-[10.5px] text-white tabular-nums">
          {atual + 1}/{imagens.length}
        </span>
        {atual > 0 && (
          <button type="button" onClick={() => irPara(atual - 1)} aria-label="Imagem anterior"
            className="absolute left-1.5 top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 md:flex">
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
        {atual < imagens.length - 1 && (
          <button type="button" onClick={() => irPara(atual + 1)} aria-label="Próxima imagem"
            className="absolute right-1.5 top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 md:flex">
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
      {/* Pontinhos: onde você está no carrossel. */}
      <div className="mt-1.5 flex justify-center gap-1" aria-hidden>
        {imagens.map((_, i) => (
          <span key={i} className={cn("h-1.5 rounded-full transition-all", i === atual ? "w-4 bg-foreground/70" : "w-1.5 bg-foreground/20")} />
        ))}
      </div>
    </div>
  );
}

/**
 * Galeria em tela cheia: setas, ← → no teclado, deslizar com o dedo, miniaturas.
 * Usa o Radix direto (não o DialogContent do app): aquele embrulha os filhos numa
 * div comum, a área da imagem ficava com altura zero e o slide não aparecia (29/09).
 * Desenho igual à prévia aprovada: tela inteira escura, slide no meio, setas nas
 * laterais, miniaturas e a dica embaixo.
 */
export function GaleriaDeImagens({ imagens: guardadas, indice, onFechar }: {
  imagens: { src: string; nome?: string }[] | null;
  indice: number;
  onFechar: () => void;
}) {
  // Arquivo privado (25/10): mostra com o link assinado na hora.
  const abertas = (guardadas ?? []).map((g) => g.src);
  const imagens = useMemo(() => guardadas?.map((g, i) => ({ ...g, src: abertas[i] ?? "" })) ?? null, [guardadas, abertas]);
  const [atual, setAtual] = useState(indice);
  // Direção da última troca: o slide entra pelo lado de onde veio.
  const [lado, setLado] = useState<0 | 1 | -1>(0);
  useEffect(() => { setAtual(indice); setLado(0); }, [indice, guardadas]);
  const total = imagens?.length ?? 0;
  const irPara = useCallback((n: number) => {
    setAtual((a) => {
      const alvo = Math.min(total - 1, Math.max(0, n));
      if (alvo !== a) setLado(alvo > a ? 1 : -1);
      return alvo;
    });
  }, [total]);
  const ir = useCallback((d: number) => setAtual((a) => {
    const alvo = Math.min(total - 1, Math.max(0, a + d));
    if (alvo !== a) setLado(d > 0 ? 1 : -1);
    return alvo;
  }), [total]);

  useEffect(() => {
    if (!imagens) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") { e.preventDefault(); ir(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); ir(-1); }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [imagens, ir]);

  // Deslizar: arrastar mais de 50 px para um lado troca de imagem.
  const inicioX = useRef<number | null>(null);
  const img = imagens?.[atual];

  return (
    <DialogPrimitive.Root open={!!imagens} onOpenChange={(o) => { if (!o) onFechar(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(3,5,10,.97)] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col px-4 pb-3 pt-3.5 text-white outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <DialogPrimitive.Title className="sr-only">Imagem {atual + 1} de {total}</DialogPrimitive.Title>
          <div className="mx-auto flex w-full max-w-[1000px] items-center gap-2.5 text-xs text-white/75">
            <span className="font-mono tabular-nums">{atual + 1} / {total}</span>
            <span className="min-w-0 flex-1 truncate">{img?.nome ?? ""}</span>
            {img && (
              <button type="button" onClick={() => void baixar(img.src, img.nome || `imagem-${atual + 1}.png`)} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 hover:bg-white/10">
                <Download className="h-3.5 w-3.5" /> Baixar
              </button>
            )}
            <DialogPrimitive.Close aria-label="Fechar" className="rounded-full p-1.5 hover:bg-white/10">
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <div
            className="relative mx-auto flex min-h-0 w-full max-w-[1000px] flex-1 touch-pan-y select-none items-center justify-center"
            onPointerDown={(e) => { if (!(e.target as HTMLElement).closest("button")) inicioX.current = e.clientX; }}
            onPointerUp={(e) => {
              if (inicioX.current == null) return;
              const dx = e.clientX - inicioX.current; inicioX.current = null;
              if (Math.abs(dx) > 50) ir(dx < 0 ? 1 : -1);
            }}
          >
            {img && (
              <img
                key={`${atual}-${img.src.slice(-24)}`}
                src={img.src || undefined}
                alt={img.nome ?? `Imagem ${atual + 1}`}
                draggable={false}
                style={{ maxHeight: "min(78vh, 720px)" }}
                className={cn(
                  "w-auto max-w-[calc(100%-7rem)] rounded-[14px] object-contain ring-1 ring-white/25 shadow-[0_0_0_6px_rgba(255,255,255,.04),0_30px_80px_-20px_rgba(0,0,0,.9)] animate-in fade-in duration-300",
                  lado === 1 && "slide-in-from-right-10",
                  lado === -1 && "slide-in-from-left-10",
                )}
              />
            )}
            {atual > 0 && (
              <button type="button" onClick={() => ir(-1)} aria-label="Imagem anterior" className="absolute left-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/[.12] hover:bg-white/[.22]">
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            {atual < total - 1 && (
              <button type="button" onClick={() => ir(1)} aria-label="Próxima imagem" className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/[.12] hover:bg-white/[.22]">
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>
          {total > 1 && (
            <div className="flex justify-center gap-1.5 overflow-x-auto pt-2.5" role="tablist" aria-label="Miniaturas">
              {imagens!.map((m, i) => (
                <button key={i} type="button" role="tab" aria-selected={i === atual} aria-label={`Imagem ${i + 1}`} onClick={() => irPara(i)}
                  className={cn("h-[55px] w-11 shrink-0 overflow-hidden rounded-md border-2 transition-opacity", i === atual ? "border-white opacity-100" : "border-transparent opacity-50 hover:opacity-80")}>
                  <img src={m.src || undefined} alt="" className="h-full w-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <p className="mt-1.5 text-center text-[11px] text-white/45">← → no teclado · arraste para o lado · Esc fecha</p>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
