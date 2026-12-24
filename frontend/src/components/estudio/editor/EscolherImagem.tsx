/* O campo de imagem do efeito: um botão que abre o que já está no projeto e o envio do computador.
   No original a mesma janela traz a Biblioteca da marca, que é da entrega 6 (#2801). */
import { useRef, useState } from "react";
import { ChevronDown, Trash2, Upload } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Midia } from "@/lib/video/projeto";
import { confirmar } from "./Confirmar";
import { ESCURO } from "./escuro";

type Aceita = "imagem" | "video";

/** Campo de imagem (ou vídeo) do efeito: um botão com a escolha atual; a janela tem o que já está no projeto e o envio. */
export function EscolherImagem({ aceita, valor, midias, urlDaMidia, onSalvar, onEnviar, onRemover, varias }: {
  aceita: Aceita[];
  valor: string | null;
  midias: Midia[];
  urlDaMidia?: (arquivo: string) => string | undefined;
  onSalvar: (id: string | null) => void;
  onEnviar?: (f: File) => Promise<string | null>;
  /** apagar uma imagem do projeto (16/10: depois de enviada, não havia como tirar ela da lista) */
  onRemover?: (id: string) => void;
  /** 16/10 (capas): várias de uma vez, numa janela com "Pronto" fixo embaixo. Clicar marca/desmarca na hora (só na
   tela; o número é a ordem) e salva uma vez só ao fechar: salvar a cada clique levava ~3 s por imagem, e a lista
   solta crescia por cima do editor sem jeito de fechar */
  varias?: { escolhidas: string[]; max: number; onSalvar: (ids: string[]) => void };
}) {
  const [aberto, setAbertoBruto] = useState(false);
  const [trazendo, setTrazendo] = useState<string | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const selRef = useRef<string[]>([]);
  const arquivo = useRef<HTMLInputElement>(null);
  const opcoes = midias.filter((m) => (aceita as string[]).includes(m.tipo));
  const atual = varias ? undefined : opcoes.find((m) => m.id === valor);
  const mudarSel = (n: string[]) => { selRef.current = n; setSel(n); };
  function setAberto(v: boolean) {
    if (varias) {
      if (v) mudarSel(varias.escolhidas);
      else if (aberto && selRef.current.join("|") !== varias.escolhidas.join("|")) varias.onSalvar(selRef.current);
    }
    setAbertoBruto(v);
  }
  const cheio = !!varias && sel.length >= varias.max;
  const trocar = (id: string) => {
    const a = selRef.current;
    mudarSel(a.includes(id) ? a.filter((x) => x !== id) : a.length >= varias!.max ? a : [...a, id]);
  };
  // escolheu: numa só, salva e fecha; em várias, marca e a janela continua aberta
  const escolher = (id: string) => { if (varias) trocar(id); else { onSalvar(id); setAberto(false); } };
  const capa = (m: Midia) => {
    const url = urlDaMidia?.(m.arquivo);
    if (!url) return <span className="estudio-escolha__vazio" />;
    return m.tipo === "video" ? <video src={url} muted preload="metadata" /> : <img src={url} alt="" loading="lazy" />;
  };

  const corpo = (
    <>
      <div className="estudio-marca__cab"><b>Neste projeto</b></div>
      <div className="estudio-marca__grade">
        {!varias && (
          <button type="button" className={`estudio-marca__item${!valor ? " is-escolhida" : ""}`} onClick={() => { onSalvar(null); setAberto(false); }}>
            <span className="estudio-escolha__nenhuma">Nenhuma</span><span>Sem imagem</span>
          </button>
        )}
        {opcoes.map((m) => {
          const ordem = varias ? sel.indexOf(m.id) : -1;
          const marcada = varias ? ordem >= 0 : m.id === valor;
          return (
            <div key={m.id} className="estudio-marca__caixa">
              <button type="button" className={`estudio-marca__item${marcada ? " is-escolhida" : ""}`} aria-pressed={varias ? marcada : undefined}
                disabled={!!varias && cheio && !marcada} onClick={() => escolher(m.id)}>
                {capa(m)}<span>{m.nome ?? m.arquivo}</span>
              </button>
              {ordem >= 0 && <b className="estudio-marca__ordem" aria-hidden>{ordem + 1}</b>}
              {onRemover && (
                <button type="button" className="estudio-marca__apagar" title="Apagar do projeto" aria-label={`Apagar ${m.nome ?? m.arquivo} do projeto`}
                  onClick={async () => {
                    if (!(await confirmar({ titulo: `Apagar ${m.nome ?? m.arquivo} do projeto?`, texto: "Ela sai deste campo e da mídia do projeto. Dá para desfazer pelo histórico.", acao: "Apagar", perigo: true }))) return;
                    // em uso neste campo: primeiro tira daqui (senão o motor recusa apagar mídia em uso)
                    if (varias ? marcada : m.id === valor) {
                      if (varias) { trocar(m.id); varias.onSalvar(selRef.current); } else onSalvar(null);
                      window.setTimeout(() => onRemover(m.id), 0);
                    } else onRemover(m.id);
                  }}>
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {onEnviar && (
        <button type="button" className="estudio-escolha__enviar" disabled={trazendo === "arquivo" || cheio} onClick={() => arquivo.current?.click()}>
          <Upload size={14} aria-hidden /> {trazendo === "arquivo" ? "Enviando…" : "Enviar do computador"}
        </button>
      )}
      <input ref={arquivo} type="file" hidden multiple={!!varias} accept={aceita.map((t) => (t === "imagem" ? "image/jpeg,image/png,image/webp" : "video/mp4,video/quicktime")).join(",")}
        onChange={async (e) => {
          const fs = Array.from(e.target.files ?? []); e.target.value = "";
          if (!fs.length || !onEnviar) return;
          setTrazendo("arquivo");
          try {
            for (const f of varias ? fs : fs.slice(0, 1)) { const id = await onEnviar(f); if (id) escolher(id); }
          } finally { setTrazendo(null); }
        }} />
    </>
  );

  if (varias) {
    return (
      <>
        <button type="button" className="estudio-escolha" onClick={() => setAberto(true)}>
          <span className="estudio-escolha__vazio" />
          <span className="estudio-escolha__nome">Escolher imagens ({varias.escolhidas.length} de {varias.max})</span>
          <ChevronDown size={14} aria-hidden />
        </button>
        <Dialog open={aberto} onOpenChange={setAberto}>
          <DialogContent className={`${ESCURO} estudio-varias gap-0 p-0 sm:max-w-[560px]`}>
            <DialogHeader className="estudio-varias__cab">
              <DialogTitle>Escolher imagens</DialogTitle>
              <DialogDescription>Clique em quantas quiser, até {varias.max}. O número é a ordem; clique de novo para tirar.</DialogDescription>
            </DialogHeader>
            <div className="estudio-marca estudio-varias__corpo">{corpo}</div>
            <div className="estudio-varias__pe">
              <span>{sel.length} de {varias.max} escolhidas{cheio ? " · limite atingido" : ""}</span>
              <button type="button" className="estudio-marca__pronto" onClick={() => setAberto(false)}>Pronto</button>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button type="button" className="estudio-escolha">
          {atual ? capa(atual) : <span className="estudio-escolha__vazio" />}
          <span className="estudio-escolha__nome">{atual ? atual.nome ?? atual.arquivo : "Nenhuma"}</span>
          <ChevronDown size={14} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className={`${ESCURO} estudio-marca w-[340px] p-3`}>{corpo}</PopoverContent>
    </Popover>
  );
}
