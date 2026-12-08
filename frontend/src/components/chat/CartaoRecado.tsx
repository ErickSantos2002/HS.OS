/**
 * O botão "Responder a <quem mandou>" embaixo do recado que chegou pelo Guardi
 * (`media[{type: "recado", id}]`, só quando quem mandou pediu resposta — spec
 * 2026-12-08). A resposta vai exatamente como escrita para a conversa de quem
 * mandou com o agente, uma vez só.
 */
import { useCallback, useEffect, useState } from "react";
import { CornerUpLeft, Loader2 } from "lucide-react";
import { ErroApi } from "@/lib/api";
import { primeiroNome, responderRecado, verRecebido, type RecadoRecebido } from "@/lib/recados";

const TETO = 4000;

export default function CartaoRecado({ id }: { id: string }) {
  const [d, setD] = useState<RecadoRecebido | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [abrir, setAbrir] = useState(false);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try { setD(await verRecebido(id)); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Não consegui abrir o recado."); }
  }, [id]);
  useEffect(() => { void carregar(); }, [carregar]);

  const responder = async () => {
    setOcupado(true);
    try { setD(await responderRecado(id, texto)); setAbrir(false); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Falhou."); await carregar(); }
    finally { setOcupado(false); }
  };

  if (!d && !erro) return null;
  const nome = primeiroNome(d?.remetente);

  return (
    <div className="mt-2 w-full max-w-xl text-sm">
      {erro && <p className="text-xs text-destructive">{erro}</p>}
      {d?.resposta ? (
        <div className="rounded-lg bg-secondary/30 p-2 text-xs">
          <p className="mb-1 text-muted-foreground">Você respondeu a {nome}:</p>
          <p className="whitespace-pre-wrap break-words text-foreground/90">{d.resposta}</p>
        </div>
      ) : d?.pedeResposta && (abrir ? (
        <div className="space-y-2">
          <textarea
            autoFocus value={texto} maxLength={TETO} onChange={(e) => setTexto(e.target.value)}
            placeholder={`O que ${nome} vai receber, exatamente como você escrever`}
            className="min-h-[80px] w-full resize-y rounded-lg border border-border/40 bg-background/60 p-2 text-sm outline-none focus:border-primary/60"
          />
          <div className="flex justify-end gap-2">
            <button disabled={ocupado} onClick={() => { setAbrir(false); setTexto(""); }} className="rounded-full border border-border/40 px-3 py-1 text-xs hover:bg-secondary/50">Cancelar</button>
            <button disabled={ocupado || !texto.trim()} onClick={() => void responder()} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50">
              {ocupado && <Loader2 className="h-3 w-3 animate-spin" />} Enviar a {nome}
            </button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAbrir(true)} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">
          <CornerUpLeft className="h-3 w-3" /> Responder a {nome}
        </button>
      ))}
    </div>
  );
}
