/**
 * O "+" do campo da conversa com agente — spec 2026-12-08-campo-de-mensagem.
 * Junta o que ficava solto ao lado do campo (clipe e pasta) e acrescenta foto e
 * câmera. Câmera só no celular (no computador o navegador abre o seletor de
 * arquivo, o que só duplicaria "Foto"); pasta só onde o navegador tem a File
 * System Access API — no celular ela não existe.
 */
import { useState } from "react";
import { Camera, FolderOpen, Image as ImageIcon, Paperclip, Plus } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFS } from "@/contexts/FileSystemContext";
import { FilePanelDrawer } from "./FilePanelDrawer";

interface Props {
  aoAnexar: () => void;
  aoFoto: () => void;
  aoCamera: () => void;
  celular?: boolean;
}

export function MenuMais({ aoAnexar, aoFoto, aoCamera, celular = false }: Props) {
  const [aberto, setAberto] = useState(false);
  const [painelPasta, setPainelPasta] = useState(false);
  const { isSupported, isConnected, folderName, requestAccess } = useFS();

  const escolher = (f: () => void) => () => {
    setAberto(false);
    f();
  };
  const abrirPasta = async () => {
    setAberto(false);
    if (isConnected) {
      setPainelPasta(true);
      return;
    }
    try {
      await requestAccess();
    } catch {
      /* a pessoa cancelou */
    }
  };

  const item = "flex w-full items-center gap-3 rounded-md px-3 text-left text-sm text-foreground hover:bg-secondary/50";
  const altura = celular ? "h-12" : "h-9";

  return (
    <>
      <Popover open={aberto} onOpenChange={setAberto}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Mais opções"
            title="Anexar e mais"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-secondary/40 ${
              isConnected ? "text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Plus className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="w-60 p-1">
          <button type="button" className={`${item} ${altura}`} onClick={escolher(aoAnexar)}>
            <Paperclip className="h-4 w-4 text-muted-foreground" /> Anexar arquivo
          </button>
          <button type="button" className={`${item} ${altura}`} onClick={escolher(aoFoto)}>
            <ImageIcon className="h-4 w-4 text-muted-foreground" /> Foto
          </button>
          {celular && (
            <button type="button" className={`${item} ${altura}`} onClick={escolher(aoCamera)}>
              <Camera className="h-4 w-4 text-muted-foreground" /> Câmera
            </button>
          )}
          {isSupported && !celular && (
            <button type="button" className={`${item} ${altura}`} onClick={() => void abrirPasta()}>
              <FolderOpen className={`h-4 w-4 ${isConnected ? "text-primary" : "text-muted-foreground"}`} />
              <span className="min-w-0 truncate">{isConnected ? `Pasta: ${folderName}` : "Pasta do computador"}</span>
            </button>
          )}
        </PopoverContent>
      </Popover>
      {painelPasta && <FilePanelDrawer onClose={() => setPainelPasta(false)} />}
    </>
  );
}
