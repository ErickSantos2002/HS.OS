/** Os vídeos em capas ou em lista, com o menu de cada um. */
import { useEffect, useRef, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Archive, ArchiveRestore, Clapperboard, Clock, Download, Ellipsis, FolderInput, Loader2, MessageSquare, Pencil, Scissors, Trash2,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ROTULO_DA_ETAPA, diasParaSair, emArvore, falarDias, falarDuracao, type Etapa, type Pasta, type ProjetoNaLista,
} from "@/lib/estudio-projetos";
import { cn } from "@/lib/utils";
import { arrastavel } from "./TrilhoDoEstudio";

const TOM: Record<Etapa, string> = {
  analisando: "warning", gerando_final: "warning", analisado: "primary", montagem: "primary", amostra: "primary",
  final: "success", videos_apagados: "neutral", erro: "danger",
};
export const ha = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true, locale: ptBR });
export const temFinal = (v: ProjetoNaLista) => v.final;
export const podeExportar = (v: ProjetoNaLista) => v.tem_videos && v.cenas > 0 && !v.exportando && v.etapaFinal !== "gerando_final";
/** Em análise também: o editor espera e abre sozinho. */
export const podeEditar = (v: ProjetoNaLista) => v.tem_videos && v.etapaFinal !== "erro";
export const donoDe = (v: ProjetoNaLista, eu: string | null) => (v.dono_id && v.dono_id === eu ? "Você" : v.dono?.split(" ")[0] ?? "Sem dono");

export function Selo({ video }: { video: ProjetoNaLista }) {
  const tom = TOM[video.etapaFinal], x = video.exportando;
  const texto = x ? (x.estado === "na_fila" ? "Exportação na fila" : `Exportando ${Math.round(x.pct ?? 0)}%`) : ROTULO_DA_ETAPA[video.etapaFinal];
  return (
    <span className="inline-flex w-max items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium"
      style={{ background: `var(--tint-${tom})`, color: `var(--on-tint-${tom})` }}>
      {(x || video.etapaFinal === "analisando" || video.etapaFinal === "gerando_final") && <Loader2 size={12} className="motion-safe:animate-spin" aria-hidden />}{texto}
    </span>
  );
}

/** O quadro de 1 s pintado num canvas (vídeo parado às vezes fica preto), só quando aparece na tela. */
export function Capa({ video, className }: { video: ProjetoNaLista; className?: string }) {
  const caixa = useRef<HTMLSpanElement>(null), tela = useRef<HTMLCanvasElement>(null);
  const [visivel, setVisivel] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (visivel || !caixa.current) return;
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setVisivel(true); }, { rootMargin: "200px" });
    o.observe(caixa.current);
    return () => o.disconnect();
  }, [visivel]);
  const pintar = (v: HTMLVideoElement) => {
    const c = tela.current, ctx = c?.getContext("2d");
    if (!c || !ctx || !v.videoWidth) return;
    c.width = v.videoWidth / 3; c.height = v.videoHeight / 3;
    ctx.drawImage(v, 0, 0, c.width, c.height);
  };
  return (
    <span ref={caixa} className={cn("relative grid shrink-0 place-items-center overflow-hidden bg-[var(--color-slate-900)] text-[var(--color-slate-300)]", className)}>
      <Clapperboard size={20} aria-hidden />
      {video.capa && visivel && <>
        <video src={`${video.capa}#t=1`} crossOrigin="anonymous" muted preload="metadata" playsInline hidden
          onSeeked={(e) => pintar(e.currentTarget)} onLoadedData={(e) => pintar(e.currentTarget)} />
        <canvas ref={tela} aria-hidden className="absolute inset-0 h-full w-full object-cover" />
      </>}
      {video.duracao > 0 && <time className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 text-xs tabular-nums text-white">{falarDuracao(video.duracao)}</time>}
    </span>
  );
}

export interface AcoesDoVideo {
  abrir: () => void; editar: () => void; conversar: () => void; baixar: () => void; exportar: () => void; renomear: () => void;
  mover: (pasta: string | null) => void; arquivar: (sim: boolean) => void; apagar: () => void;
}

export function MenuDoVideo({ video, pastas, acoes, className }: { video: ProjetoNaLista; pastas: Pasta[]; acoes: AcoesDoVideo; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Ações de ${video.nome}`} onClick={(e) => e.stopPropagation()}
        className={cn("grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground", className)}>
        <Ellipsis size={16} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" onClick={(e) => e.stopPropagation()}>
        {podeEditar(video) && <DropdownMenuItem className="hidden gap-2 md:flex" onSelect={acoes.editar}><Scissors size={15} />Editar</DropdownMenuItem>}
        {temFinal(video) && <DropdownMenuItem className="gap-2" onSelect={acoes.baixar}><Download size={15} />Baixar final</DropdownMenuItem>}
        <DropdownMenuItem className="gap-2" onSelect={acoes.conversar}><MessageSquare size={15} />Falar com a Cora</DropdownMenuItem>
        {video.cenas > 0 && <DropdownMenuItem className="gap-2" onSelect={acoes.renomear}><Pencil size={15} />Renomear</DropdownMenuItem>}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="gap-2"><FolderInput size={15} />Mover para pasta</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {emArvore(pastas).map(({ pasta, nivel }) => (
              <DropdownMenuItem key={pasta.id} disabled={pasta.id === video.pasta_id} style={{ paddingLeft: 8 + (nivel - 1) * 12 }} onSelect={() => acoes.mover(pasta.id)}>{pasta.nome}</DropdownMenuItem>
            ))}
            <DropdownMenuItem disabled={!video.pasta_id} onSelect={() => acoes.mover(null)}>Sem pasta</DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {podeExportar(video) && <DropdownMenuItem className="gap-2" onSelect={acoes.exportar}><Clapperboard size={15} />Exportar…</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="gap-2" onSelect={() => acoes.arquivar(!video.arquivado)}>
          {video.arquivado ? <><ArchiveRestore size={15} />Tirar do arquivo</> : <><Archive size={15} />Arquivar</>}
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2 text-destructive" onSelect={acoes.apagar}><Trash2 size={15} />Apagar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function VideosDoEstudio({ videos, modo, aberto, eu, pastas, guardarDias, acoesDe }: {
  videos: ProjetoNaLista[]; modo: "capas" | "lista"; aberto: string | null; eu: string | null; pastas: Pasta[]; guardarDias: number | null;
  acoesDe: (v: ProjetoNaLista) => AcoesDoVideo;
}) {
  const nota = (v: ProjetoNaLista) => {
    const dias = diasParaSair(v, guardarDias);
    if (dias !== null) return <span className="flex items-center gap-1 text-xs text-warning"><Clock size={13} aria-hidden />Originais saem {falarDias(dias)}</span>;
    return v.etapaFinal === "videos_apagados" && v.final ? <small className="text-xs text-muted-foreground">Só o final guardado</small> : null;
  };
  // O nome é o botão e o ::after dele cobre o cartão: clica em qualquer lugar, e o teclado e o leitor de tela acham um botão só.
  const nome = (v: ProjetoNaLista, abrir: () => void, classe: string) => (
    <button type="button" onClick={abrir} aria-expanded={v.projeto === aberto}
      className={cn("text-left text-sm font-semibold text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring", classe)}>{v.nome}</button>
  );
  if (modo === "lista") return (
    <ul className="overflow-hidden rounded-xl border border-border bg-card">
      {videos.map((v) => {
        const acoes = acoesDe(v);
        return (
          <li key={v.projeto} {...arrastavel(v.projeto)}
            className={cn("relative grid grid-cols-[64px_minmax(0,1fr)_auto_32px] items-center gap-3.5 border-t border-border px-3 py-2 first:border-t-0 hover:bg-secondary/60 xl:grid-cols-[64px_minmax(0,1fr)_180px_120px_32px]", v.projeto === aberto && "bg-[var(--action-tint)]")}>
            <Capa video={v} className="h-11 w-16 rounded-md" />
            <div className="min-w-0">{nome(v, acoes.abrir, "block w-full truncate")}{nota(v) ?? <small className="text-xs text-muted-foreground">{donoDe(v, eu)}</small>}</div>
            <Selo video={v} />
            <span className="hidden text-xs text-muted-foreground xl:block">{ha(v.atualizado)}</span>
            <MenuDoVideo video={v} pastas={pastas} acoes={acoes} className="relative z-10" />
          </li>
        );
      })}
    </ul>
  );
  return (
    <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] md:gap-3.5">
      {videos.map((v) => {
        const acoes = acoesDe(v);
        return (
          <li key={v.projeto} {...arrastavel(v.projeto)}
            className={cn("relative flex flex-col overflow-hidden rounded-xl border border-border bg-card hover:border-[var(--border-strong)]", v.projeto === aberto && "border-primary ring-1 ring-primary hover:border-primary")}>
            <Capa video={v} className="h-[190px] w-full md:h-[168px]" />
            <div className="flex flex-1 flex-col gap-1.5 p-3">
              <div className="flex items-start justify-between gap-1">{nome(v, acoes.abrir, "min-w-0 break-words leading-snug")}<MenuDoVideo video={v} pastas={pastas} acoes={acoes} className="relative z-10 -mr-1.5 -mt-1 shrink-0" /></div>
              <Selo video={v} />{nota(v)}
              <small className="mt-auto text-xs text-muted-foreground">{donoDe(v, eu)} · {ha(v.atualizado)}</small>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
