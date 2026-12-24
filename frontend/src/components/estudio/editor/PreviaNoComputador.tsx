/* "Prévia no computador" (11/10, aba Projeto): onde a cópia leve dos vídeos fica guardada (navegador ou uma pasta
   escolhida), quanto ocupa e limpar. O servidor continua com tudo; apagar a cópia só faz ela baixar de novo. */
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { erroDasCopias, escolherPasta, espacoDasCopias, estadoDoLugar, guardarAgora, liberarPasta, limparCopias, podeEscolherPasta, voltarParaONavegador, type EstadoDoLugar } from "@/lib/video/copia-local";

const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace(".", ",")} GB` : `${Math.max(0, Math.round(b / 1e6))} MB`);

/** videos: os endereços da cópia leve dos vídeos deste projeto (para gravar na pasta assim que ela é escolhida). */
export function PreviaNoComputador({ videos = [] }: { videos?: string[] }) {
  const [lugar, setLugar] = useState<EstadoDoLugar | null>(null);
  const [espaco, setEspaco] = useState<{ arquivos: number; bytes: number } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const atualizar = useCallback(async () => { setLugar(await estadoDoLugar()); setEspaco(await espacoDasCopias()); setErro(erroDasCopias()); }, []);
  useEffect(() => { void atualizar(); const id = window.setInterval(() => void atualizar(), 15_000); return () => window.clearInterval(id); }, [atualizar]);
  const fazer = async (f: () => Promise<unknown>, ok?: string) => {
    try { await f(); setAviso(ok ?? null); } catch (e) { if ((e as Error)?.name !== "AbortError") setAviso("Não deu certo. Tente de novo."); }
    void atualizar();
  };
  return (
    <div className="estudio-opt estudio-opt--col" style={{ gap: 6 }}>
      <p className="estudio-dica" style={{ margin: 0 }}>
        A cópia leve de cada vídeo fica no seu computador e a prévia anda sem esperar a internet. O servidor continua com o vídeo, o projeto e o histórico.
      </p>
      <div className="estudio-opt"><span>Guardando em</span><em>{!lugar ? "…" : lugar.tipo === "navegador" ? "este navegador" : `pasta “${lugar.nome}”`}</em></div>
      <div className="estudio-opt"><span>Ocupando</span><em>{espaco ? `${mb(espaco.bytes)} · ${espaco.arquivos} ${espaco.arquivos === 1 ? "vídeo" : "vídeos"}` : "…"}</em></div>
      {lugar?.tipo === "pasta" && !lugar.liberada && (
        <Button type="button" size="sm" className="h-8 text-xs" onClick={() => void fazer(liberarPasta, "Pasta liberada.")}>Liberar a pasta “{lugar.nome}”</Button>
      )}
      {podeEscolherPasta() ? (
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => void fazer(async () => { await escolherPasta(); await guardarAgora(videos); }, "Pronto: as cópias vão para essa pasta (as deste vídeo e as que já existiam).")}>
          {lugar?.tipo === "pasta" ? "Trocar a pasta" : "Escolher uma pasta…"}
        </Button>
      ) : (
        <p className="estudio-dica" style={{ margin: 0 }}>Escolher a pasta funciona no Chrome e no Edge. Aqui, a cópia fica guardada no próprio navegador.</p>
      )}
      {lugar?.tipo === "pasta" && (
        <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={() => void fazer(voltarParaONavegador, "Voltou a guardar no navegador. Os arquivos da pasta ficaram lá.")}>Guardar no navegador</Button>
      )}
      {!!espaco?.arquivos && (
        <Button type="button" variant="ghost" size="sm" className="h-8 text-xs text-destructive" onClick={() => void fazer(() => limparCopias(true), "Cópias apagadas. Elas baixam de novo quando você abrir os vídeos.")}>Apagar as cópias ({mb(espaco.bytes)})</Button>
      )}
      {aviso && <p className="estudio-dica" role="status" style={{ margin: 0 }}>{aviso}</p>}
      {erro && <p className="estudio-dica" role="alert" style={{ margin: 0, color: "hsl(var(--destructive))" }}>Não consegui gravar na pasta ({erro}). A prévia continua funcionando pelo navegador.</p>}
    </div>
  );
}
