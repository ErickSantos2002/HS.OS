/* Efeitos sonoros no editor (06/10): ouvir, pôr um na agulha e pôr/tirar os automáticos (onde texto entra,
   onde o corte vira com transição, nos impactos). Os sons são gerados pelo motor (lib/video/sons.ts). */
import { useEffect, useRef, useState } from "react";
import { Pause, Play, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CATEGORIAS_DE_SOM, SONS_DE_EFEITO, type CategoriaDeSom } from "@/lib/video/sons";

export function EfeitosSonoros({ servico, automaticos, onPor, onAutomaticos }: {
  servico?: string;
  /** quantos efeitos sonoros automáticos o projeto tem */
  automaticos: number;
  onPor: (som: string) => Promise<void>;
  onAutomaticos: (tirar: boolean) => Promise<void>;
}) {
  const [tocando, setTocando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  // biblioteca (07/10): 51 sons; filtro por categoria para achar rápido
  const [cat, setCat] = useState<CategoriaDeSom | "todos">("todos");
  const lista = Object.values(SONS_DE_EFEITO).filter((s) => cat === "todos" || s.categoria === cat);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { audio.current?.pause(); }, []);

  function ouvir(id: string) {
    if (!servico) return;
    if (tocando === id) { audio.current?.pause(); setTocando(null); return; }
    audio.current?.pause();
    const a = new Audio(`${servico}/efeito-sonoro/${id}.m4a`); a.volume = 0.9;
    a.onended = () => setTocando(null);
    audio.current = a; setTocando(id);
    void a.play().catch(() => setTocando(null));
  }
  async function com(chave: string, f: () => Promise<void>) { setOcupado(chave); try { await f(); } finally { setOcupado(null); } }

  if (!servico) return null;
  return (
    <div className="estudio-sons">
      <div className="estudio-sons__cab">
        <b>Efeitos sonoros</b>
        <small>{Object.keys(SONS_DE_EFEITO).length} sons: ouça e ponha na agulha, ou os automáticos onde a edição pede.</small>
      </div>
      <div className="estudio-sons__acoes">
        <Button size="sm" className="h-8 text-xs" disabled={!!ocupado} onClick={() => void com("auto", () => onAutomaticos(false))}>
          <Sparkles size={13} /> {ocupado === "auto" ? "Pondo…" : automaticos ? "Refazer os automáticos" : "Pôr sons automáticos"}
        </Button>
        {automaticos > 0 && (
          <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!!ocupado} onClick={() => void com("tirar", () => onAutomaticos(true))}>
            {ocupado === "tirar" ? "Tirando…" : `Tirar os ${automaticos} automáticos`}
          </Button>
        )}
      </div>
      <div className="estudio-biblio__filtros">
        <button className={cat === "todos" ? "is-on" : ""} onClick={() => setCat("todos")}>Todos</button>
        {CATEGORIAS_DE_SOM.map((c) => <button key={c.id} className={cat === c.id ? "is-on" : ""} onClick={() => setCat(c.id)}>{c.nome}</button>)}
      </div>
      {lista.map((s) => (
        <div key={s.id} className="estudio-musica" title={s.descricao}>
          <button className="estudio-musica__ouvir" onClick={() => ouvir(s.id)} aria-label={tocando === s.id ? `Parar ${s.nome}` : `Ouvir ${s.nome}`}>
            {tocando === s.id ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <span className="estudio-musica__txt"><b>{s.nome}</b></span>
          <button className="estudio-sons__por" disabled={!!ocupado} title={`Pôr ${s.nome.toLowerCase()} onde está a agulha`} aria-label={`Pôr ${s.nome} na agulha`}
            onClick={() => void com(s.id, () => onPor(s.id))}>{ocupado === s.id ? "…" : <Plus size={14} />}</button>
        </div>
      ))}
    </div>
  );
}
