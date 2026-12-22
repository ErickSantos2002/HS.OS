/**
 * O que o bot pessoal lembrou (`lembrar` → `MEMORY.md`). A pessoa vê, edita,
 * apaga, baixa uma cópia e restaura (#2683).
 * ⚠️ É o contrapeso de a memória não pedir confirmação: algo plantado por um
 * e-mail aparece aqui e sai com um clique.
 */
import { useEffect, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  apagarLinhaMemoria, apagarMemoria, editarLinhaMemoria, restaurarMemoria, verMemoria, type Memoria,
} from "@/lib/acoes";
import { ErroApi } from "@/lib/api";

const ACAO = "text-xs text-muted-foreground hover:text-foreground";

export default function MemoriaDoBot() {
  const [bot, setBot] = useState<string | null>(null);
  const [memoria, setMemoria] = useState<Memoria>({ linhas: [] });
  const [confirmar, setConfirmar] = useState(false);
  const [editando, setEditando] = useState<{ i: number; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const { linhas, usado, teto } = memoria;

  useEffect(() => {
    verMemoria().then((r) => { setBot(r.bot_nome || r.bot); setMemoria(r); }).catch(() => setBot(null));
  }, []);
  if (!bot) return null;

  const fazer = async <T extends Memoria>(acao: () => Promise<T>, falha: string): Promise<T | null> => {
    setOcupado(true);
    try {
      const r = await acao();
      setMemoria(r);
      return r;
    } catch (e) {
      const mudou = e instanceof ErroApi && e.status === 409;
      toast.error(mudou ? e.message : falha);
      // O Guardi anotou com a tela aberta: mostra a lista de agora.
      if (mudou) verMemoria().then(setMemoria).catch(() => undefined);
      return null;
    } finally {
      setOcupado(false);
    }
  };

  const salvar = async () => {
    if (!editando || !editando.texto.trim()) return;
    const { i, texto } = editando;
    if (await fazer(() => editarLinhaMemoria(i, linhas[i], texto), "Não consegui salvar.")) setEditando(null);
  };
  const apagarTudo = async () => {
    if (await fazer(apagarMemoria, "Não consegui apagar.")) setConfirmar(false);
  };
  const baixar = () => {
    const url = URL.createObjectURL(new Blob([linhas.map((l) => `- ${l}\n`).join("")], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `memoria-${bot}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const restaurar = async (f?: File) => {
    if (!f) return;
    const r = await fazer(async () => restaurarMemoria(await f.text()), "Não consegui restaurar esta cópia.");
    if (r) {
      toast.success(r.entraram === 0 ? "Tudo desta cópia já estava na memória."
        : r.entraram === 1 ? "1 anotação voltou para a memória." : `${r.entraram} anotações voltaram para a memória.`);
    }
  };

  const pct = teto ? Math.min(100, Math.round((100 * (usado ?? 0)) / teto)) : null;
  const cheia = pct !== null && pct >= 80;

  return (
    <div className="rounded-xl border border-border/30 bg-secondary/20 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-display font-semibold text-foreground">Memória do {bot}</h3>
        {confirmar ? (
          <span className="flex items-center gap-2 text-xs">
            Apagar tudo?
            <button onClick={() => setConfirmar(false)} className="rounded-full border border-border/40 px-2 py-0.5">Não</button>
            <button disabled={ocupado} onClick={() => void apagarTudo()} className="rounded-full bg-destructive px-2 py-0.5 text-destructive-foreground">Apagar</button>
          </span>
        ) : (
          <span className="flex items-center gap-3">
            {linhas.length > 0 && <button onClick={baixar} className={ACAO}>Baixar cópia</button>}
            <button disabled={ocupado} onClick={() => arquivo.current?.click()} className={ACAO}>Restaurar</button>
            {linhas.length > 0 && (
              <button onClick={() => setConfirmar(true)} className="text-xs text-muted-foreground hover:text-destructive">Apagar tudo</button>
            )}
          </span>
        )}
        <input ref={arquivo} type="file" accept=".md,.txt,text/markdown,text/plain" className="hidden" aria-label="Cópia da memória"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void restaurar(f); }} />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">O que o seu Guardi guardou para lembrar sempre. Corrija ou apague o que não estiver certo.</p>
      {pct !== null && (
        <div className="mt-2">
          <div role="progressbar" aria-label="Memória usada" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}
            className="h-1.5 overflow-hidden rounded-full bg-secondary">
            <div className={`h-full rounded-full ${cheia ? "bg-destructive" : "bg-primary"}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {pct}% usada{cheia && ". Está quase cheia: peça ao Guardi para juntar as anotações parecidas, ou apague as que não servem mais."}
          </p>
        </div>
      )}
      {linhas.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground italic">Nada guardado ainda.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {linhas.map((l, i) => (
            <li key={`${i}-${l}`} className="flex items-start justify-between gap-2 text-xs text-foreground/90">
              {editando?.i === i ? (
                <span className="flex w-full flex-col gap-1.5">
                  <textarea autoFocus rows={3} maxLength={300} aria-label="Texto da anotação" value={editando.texto}
                    onChange={(e) => setEditando({ i, texto: e.target.value })}
                    className="w-full rounded-lg border border-border/40 bg-background px-2 py-1.5 text-xs" />
                  <span className="flex justify-end gap-2">
                    <button onClick={() => setEditando(null)} className="rounded-full border border-border/40 px-2 py-0.5">Cancelar</button>
                    <button disabled={ocupado || !editando.texto.trim()} onClick={() => void salvar()}
                      className="rounded-full bg-primary px-2 py-0.5 text-primary-foreground disabled:opacity-50">Salvar</button>
                  </span>
                </span>
              ) : (
                <>
                  <span className="min-w-0 break-words">{l}</span>
                  <span className="flex shrink-0 gap-2">
                    {/* A data não vai para a caixa: o servidor a mantém. */}
                    <button onClick={() => setEditando({ i, texto: l.replace(/^\d{2}\/\d{2}\/\d{4}:\s*/, "") })}
                      aria-label="Editar" className="text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
                    <button disabled={ocupado} onClick={() => void fazer(() => apagarLinhaMemoria(i, l), "Não consegui apagar.")}
                      aria-label="Apagar" className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
