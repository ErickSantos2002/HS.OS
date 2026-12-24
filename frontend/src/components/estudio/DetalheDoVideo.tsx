/** O detalhe de um vídeo: coluna à direita no computador, tela cheia no celular. */
import { ArrowLeft, Archive, ArchiveRestore, Clapperboard, Clock, Download, MessageSquare, Scissors, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { diasParaSair, emArvore, falarDias, falarDuracao, type Pasta, type ProjetoNaLista } from "@/lib/estudio-projetos";
import { estimarRestante, falarTempo } from "@/lib/video/vigia-de-exportacoes";
import { Capa, Selo, donoDe, ha, podeEditar, podeExportar, temFinal, type AcoesDoVideo } from "./VideosDoEstudio";

const nomeDe = (autor: string) => autor.charAt(0).toUpperCase() + autor.slice(1);

export function DetalheDoVideo({ video: v, pastas, eu, guardarDias, celular, acoes, aoFechar, aoEnviarOutro }: {
  video: ProjetoNaLista; pastas: Pasta[]; eu: string | null; guardarDias: number | null; celular: boolean; acoes: AcoesDoVideo; aoFechar: () => void; aoEnviarOutro: () => void;
}) {
  const dias = diasParaSair(v, guardarDias), x = v.exportando;
  const restante = x ? estimarRestante({ fase: x.estado === "rodando" ? "gerando" : "fila", pct: x.pct, comecou: x.desde, duracao: v.duracao }) : null;
  const passos = (v.historico ?? []).filter((p) => !p.desfeito).slice(0, 5);
  const aprovar = v.etapaFinal === "montagem" || v.etapaFinal === "amostra";
  return (
    <aside aria-label="Detalhe do vídeo" className={celular ? "absolute inset-0 z-20 flex flex-col gap-3.5 overflow-y-auto bg-card p-4" : "flex w-80 shrink-0 flex-col gap-3.5 overflow-y-auto border-l border-border bg-card p-4"}>
      <div className="flex items-center justify-between gap-2">
        {celular && <Button variant="ghost" size="sm" className="-ml-2 gap-1.5" onClick={aoFechar}><ArrowLeft size={16} />Voltar</Button>}
        <Selo video={v} />
        {!celular && <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Fechar" onClick={aoFechar}><X size={17} /></Button>}
      </div>
      {v.capa
        ? <video key={v.capa} src={v.capa} controls playsInline preload="metadata" className="max-h-80 w-full shrink-0 rounded-lg bg-black" />
        : <Capa video={v} className="h-52 w-full rounded-lg" />}
      <h3 className="break-words text-base font-semibold leading-snug">{v.nome}</h3>

      {dias !== null && (
        <p className="flex gap-2 rounded-lg px-3 py-2.5 text-sm" style={{ background: "var(--tint-warning)", color: "var(--on-tint-warning)" }}>
          <Clock size={16} className="mt-0.5 shrink-0" aria-hidden />Vídeo parado: os originais saem do Estúdio {falarDias(dias)}.{v.final ? " O final continua para baixar." : ""}
        </p>
      )}
      {v.etapaFinal === "videos_apagados" && <p className="text-sm text-muted-foreground">Os originais já saíram do Estúdio.{v.final ? " O final continua aqui." : ""} Para editar de novo, envie os originais outra vez.</p>}
      {v.etapaFinal === "erro" && <p className="text-sm text-muted-foreground">{v.ultimo?.resumo ?? "Não deu para ler este vídeo."}</p>}
      {!!v.avisos?.length && <ul className="grid gap-1 text-xs text-muted-foreground">{v.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
      {x && <div className="grid gap-2">
        <Progress value={x.pct ?? 0} className="h-2" aria-label="Exportação" />
        <p className="text-xs text-muted-foreground">{x.estado === "na_fila" ? "Esperando a vez na fila." : restante === null ? "Gerando o arquivo." : `Falta ${falarTempo(restante)}.`} Pode sair desta tela.</p>
      </div>}

      <div className="flex flex-wrap gap-2">
        {temFinal(v) ? <Button size="sm" className="flex-1 gap-1.5" onClick={acoes.baixar}><Download size={15} />Baixar final</Button>
          : aprovar && <Button size="sm" className="flex-1 gap-1.5" onClick={acoes.conversar}><MessageSquare size={15} />Ver e aprovar com a Cora</Button>}
        {!celular && podeEditar(v) && <Button size="sm" variant="outline" className="gap-1.5" onClick={acoes.editar}><Scissors size={15} />Editar</Button>}
        {podeExportar(v) && <Button size="sm" variant="outline" className="gap-1.5" onClick={acoes.exportar}><Clapperboard size={15} />{v.final ? "Exportar outro" : "Exportar"}</Button>}
        {v.etapaFinal === "erro" && <Button size="sm" onClick={aoEnviarOutro}>Enviar de novo</Button>}
      </div>

      <dl className="grid grid-cols-[86px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2.5 text-sm [&_dt]:text-muted-foreground">
        <dt>Duração</dt><dd>{v.cenas ? `${falarDuracao(v.duracao)} · ${v.cenas} ${v.cenas === 1 ? "cena" : "cenas"}` : "sem montagem ainda"}</dd>
        <dt>De quem é</dt><dd className="truncate">{donoDe(v, eu)}</dd>
        <dt>Pasta</dt>
        <dd><select aria-label="Pasta do vídeo" value={v.pasta_id ?? ""} onChange={(e) => acoes.mover(e.target.value || null)} className="h-8 w-full rounded-lg border border-border bg-card px-2 text-sm">
          <option value="">Sem pasta</option>
          {emArvore(pastas).map(({ pasta, nivel }) => <option key={pasta.id} value={pasta.id}>{"— ".repeat(nivel - 1)}{pasta.nome}</option>)}
        </select></dd>
        <dt>Mexido</dt><dd>{ha(v.atualizado)}</dd>
        <dt>Conversa</dt><dd><button type="button" className="text-primary underline-offset-2 hover:underline" onClick={acoes.conversar}>Abrir com a Cora</button></dd>
      </dl>
      {passos.length > 0 && (
        <div className="grid gap-1.5 border-t border-border pt-3 text-sm">
          <strong className="font-semibold">Últimos passos</strong>
          <ul className="grid gap-1.5 text-muted-foreground">{passos.map((p, i) => <li key={`${p.quando}${i}`}><b className="font-semibold text-foreground">{nomeDe(p.autor)}</b> {p.resumo}</li>)}</ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => acoes.arquivar(!v.arquivado)}>{v.arquivado ? <><ArchiveRestore size={14} />Tirar do arquivo</> : <><Archive size={14} />Arquivar</>}</Button>
        <Button size="sm" variant="ghost" className="gap-1.5 text-destructive" onClick={acoes.apagar}><Trash2 size={14} />Apagar</Button>
      </div>
      {celular && <p className="text-sm text-muted-foreground">O editor abre só no computador. Pelo celular você assiste, aprova com a Cora e baixa.</p>}
    </aside>
  );
}
