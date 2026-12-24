/* Biblioteca de música (03/10): da equipe, vale para todos os vídeos. Ouvir antes, filtrar pelo clima e usar.
   Enviar e tirar ficam para a entrega 6 (#2801): tirar apaga o arquivo para todos, sem volta.
   A música entra como trilha, abaixando sozinha quando alguém fala. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface MusicaDaBiblioteca { id: string; arquivo: string; nome: string; artista: string; humor: string[]; licenca: string; duracao: number; url: string }

export const ROTULO_DO_HUMOR: Record<string, string> = {
  animada: "Animada", calma: "Calma", inspiradora: "Inspiradora", tecnologia: "Tecnologia", corporativa: "Corporativa", alegre: "Alegre", tensa: "Tensa", epica: "Épica",
};
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export function BibliotecaDeMusicas({ servico, emUso, onUsar }: {
  servico?: string; emUso?: string; onUsar: (m: MusicaDaBiblioteca) => Promise<void>;
}) {
  const [lista, setLista] = useState<MusicaDaBiblioteca[] | null>(null);
  const [humores, setHumores] = useState<string[]>(Object.keys(ROTULO_DO_HUMOR));
  const [filtro, setFiltro] = useState<string | null>(null);
  const [tocando, setTocando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  async function carregar() {
    if (!servico) return;
    const j = await fetch(`${servico}/biblioteca.json`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j?.ok) { setLista(j.musicas); if (Array.isArray(j.humores)) setHumores(j.humores); } else setErro("Não consegui abrir a biblioteca agora.");
  }
  useEffect(() => { void carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [servico]);
  useEffect(() => () => { audio.current?.pause(); }, []);

  function ouvir(m: MusicaDaBiblioteca) {
    if (tocando === m.id) { audio.current?.pause(); setTocando(null); return; }
    audio.current?.pause();
    const a = new Audio(m.url); a.volume = 0.8;
    a.onended = () => setTocando(null);
    audio.current = a; setTocando(m.id);
    void a.play().catch(() => setTocando(null));
  }
  const visiveis = useMemo(() => (lista ?? []).filter((m) => !filtro || m.humor.includes(filtro)), [lista, filtro]);

  if (!servico) return <p className="estudio-dica">A máquina de vídeo não respondeu.</p>;
  return (
    <div className="estudio-biblio">
      <div className="estudio-biblio__filtros" role="group" aria-label="Filtrar pelo clima">
        <button className={!filtro ? "is-on" : ""} onClick={() => setFiltro(null)}>Todas</button>
        {humores.map((h) => <button key={h} className={filtro === h ? "is-on" : ""} onClick={() => setFiltro(filtro === h ? null : h)}>{ROTULO_DO_HUMOR[h] ?? h}</button>)}
      </div>

      {erro && <p className="estudio-dica" role="alert">{erro}</p>}
      {lista === null ? <p className="estudio-dica"><Loader2 size={12} className="inline animate-spin" /> Abrindo a biblioteca…</p>
        : !visiveis.length ? <p className="estudio-dica">{lista.length ? "Nenhuma música com esse clima ainda." : "A biblioteca está vazia."}</p>
        : visiveis.map((m) => {
          const usando = emUso === m.arquivo;
          return (
            <div key={m.id} className={`estudio-musica ${usando ? "is-on" : ""}`}>
              <button className="estudio-musica__ouvir" onClick={() => ouvir(m)} aria-label={tocando === m.id ? `Parar ${m.nome}` : `Ouvir ${m.nome}`}>
                {tocando === m.id ? <Pause size={14} /> : <Play size={14} />}
              </button>
              <span className="estudio-musica__txt">
                <b>{m.nome}</b>
                <small>{[m.artista, mmss(m.duracao), ...m.humor.map((h) => ROTULO_DO_HUMOR[h] ?? h)].filter(Boolean).join(" · ")}</small>
              </span>
              {usando ? <em className="estudio-musica__uso">no vídeo</em> : (
                <Button size="sm" variant="secondary" className="h-7 px-2 text-xs" disabled={ocupado === m.id}
                  onClick={async () => { setOcupado(m.id); try { await onUsar(m); } finally { setOcupado(null); } }}>{ocupado === m.id ? "…" : "Usar"}</Button>
              )}
            </div>
          );
        })}
    </div>
  );
}
