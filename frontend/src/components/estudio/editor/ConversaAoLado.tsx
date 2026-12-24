/**
 * A conversa com a Cora ao lado do vídeo (#2801). É a MESMA do chat (mesma sessão, histórico e envio, pelo
 * `useConversaAgente`): o que se fala aqui aparece lá. A diferença é a linha que diz onde a pessoa está no vídeo.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent } from "react";
import { Loader2, MessageSquare, Paperclip, SendHorizontal, Square, X } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import ArtifactPanel from "@/components/chat/ArtifactPanel";
import { StreamingMarkdownContent } from "@/components/chat/MessageContent";
import LiveArtifactViewer from "@/components/LiveArtifactViewer";
import ImageLightbox from "@/components/chat/ImageLightbox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAuthContext } from "@/contexts/auth-context";
import { useAcoesEstaveis } from "@/hooks/use-acoes-estaveis";
import { useChatMedia } from "@/hooks/use-chat-media";
import { useConversaAgente } from "@/hooks/use-conversa-agente";
import { useConversaAtivaNasNotificacoes } from "@/hooks/use-conversa-ativa";
import { useHoje } from "@/hooks/use-hoje";
import { usePersistentDraft } from "@/hooks/use-persistent-draft";
import { useMapaDmDoAgente } from "@/celular/use-lista";
import { useUltimaAcao } from "@/lib/andamento";
import type { ArtifactType } from "@/lib/artifact-extractor";
import { usePreencherResposta, useRespostaPorOpcao } from "@/lib/opcoes-do-agente";
import { CORA } from "@/lib/video/novo-video";
import { AgentMessageList } from "@/pages/ChatPage";
import { ESCURO } from "./escuro";

/** `contexto` grava o vídeo e devolve a linha de onde a pessoa está; `null` = não gravou, e a mensagem não sai. */
export function ConversaAoLado({ contexto, aoFechar }: { contexto: () => Promise<string | null>; aoFechar: () => void }) {
  const { user, profile } = useAuthContext();
  const mapaDm = useMapaDmDoAgente();
  useConversaAtivaNasNotificacoes({ agentId: CORA, canalId: null, agentDmChannelMap: mapaDm, ativa: true });
  const conversa = useConversaAgente(CORA);
  const { mensagens, temMais, loadingMore, isAgentWorking, streamingText } = conversa;
  const media = useChatMedia(CORA);
  const { value: rascunho, setValue: setRascunho, clear: limparRascunho } = usePersistentDraft(`agent:${CORA}`);
  const acao = useUltimaAcao(CORA, isAgentWorking);
  const hoje = useHoje();
  const [enviando, setEnviando] = useState(false);
  const [imagem, setImagem] = useState<string | null>(null);
  const [artefato, setArtefato] = useState<{ type: ArtifactType; code: string } | { vivo: string } | null>(null);
  const fundo = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const colado = useRef(true);
  const ocupado = useRef(false); // o segundo Enter chega antes do próximo desenho

  useLayoutEffect(() => {
    const f = fundo.current;
    if (f && colado.current) f.scrollTop = f.scrollHeight;
  }, [mensagens.length, isAgentWorking, streamingText]);
  useEffect(() => {
    const f = fundo.current;
    if (!f?.firstElementChild || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { if (colado.current) f.scrollTop = f.scrollHeight; });
    ro.observe(f); ro.observe(f.firstElementChild);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { campo.current?.focus(); }, []);
  useLayoutEffect(() => {
    const c = campo.current;
    if (c) { c.style.height = "auto"; c.style.height = `${Math.min(c.scrollHeight, 140)}px`; }
  }, [rascunho]);

  const mandar = useCallback(async (texto: string, comAnexos: boolean, comContexto: boolean): Promise<boolean> => {
    if (ocupado.current) return false;
    ocupado.current = true; setEnviando(true);
    try {
      const onde = await contexto();
      if (onde === null) { toast.error("Seus ajustes ainda não foram salvos. A mensagem continua no campo: tente de novo em instantes."); return false; }
      colado.current = true;
      return await conversa.enviarPergunta(comContexto ? `${onde}\n\n${texto}` : texto, comAnexos ? media.finalizeStaged : async () => []);
    } finally { ocupado.current = false; setEnviando(false); }
  }, [contexto, conversa, media.finalizeStaged]);

  // enquanto grava o vídeo e envia, o campo trava: o que entrasse ali seria apagado junto com a mensagem enviada
  const colar = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (enviando) return;
    if (e.clipboardData.files.length) { e.preventDefault(); void media.handlePasteOrDrop(e.clipboardData); return; }
    const texto = e.clipboardData.getData("text");
    if (texto && media.stagePastedText(texto)) e.preventDefault(); // texto enorme vira anexo, como no chat
  };
  const enviar = async () => {
    const texto = rascunho.trim();
    if (!texto && !media.staged.length) return;
    // vídeo acima do limite do chat segue para o Estúdio como vídeo novo, igual ao chat
    if (!ocupado.current) {
      const peloEstudio = await media.mandarAoEstudio(texto);
      if (peloEstudio !== null) { if (peloEstudio) limparRascunho(); return; }
    }
    if (await mandar(texto, true, true)) { limparRascunho(); media.clearStaged(); }
  };
  // Botão de cartão (aprovar corte, final…) vale pela etapa do vídeo do cartão, não pelo ponto da agulha: vai sem a linha.
  useRespostaPorOpcao((texto) => { void mandar(texto, false, false); }, !isAgentWorking && !enviando);
  usePreencherResposta((texto) => {
    setRascunho(rascunho.trim() ? `${rascunho}\n${texto}` : texto);
    requestAnimationFrame(() => campo.current?.focus());
  });

  const acoes = useAcoesEstaveis({
    imagem: (src: string) => setImagem(src),
    artefato: (a: { type: ArtifactType; code: string } | null) => setArtefato(a),
    vivo: (id: string) => setArtefato({ vivo: id }),
    denovo: (id: string) => { void conversa.handleRetry(id); },
    ouvir: () => {},
  });
  const parcial = streamingText && !/^\[(working|retrying)\]$/.test(streamingText) ? streamingText : "";

  return (
    <aside className="estudio-gaveta" aria-label="Conversa com a Cora">
      <header className="flex !flex-none items-center gap-2 border-b border-border px-3 py-2">
        <b className="text-sm">Cora</b>
        <span className="text-xs text-muted-foreground">{isAgentWorking ? "trabalhando…" : "vê o ponto e o que você marcou"}</span>
        <Button variant="ghost" size="icon" className="ml-auto h-7 w-7" asChild title="Abrir no chat"><Link to={`/chat?agent=${CORA}`} aria-label="Abrir no chat"><MessageSquare size={14} /></Link></Button>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={aoFechar} title="Fechar a conversa" aria-label="Fechar a conversa"><X size={15} /></Button>
      </header>
      <div ref={fundo} className="overflow-y-auto overflow-x-hidden" onScroll={(e) => { const f = e.currentTarget; colado.current = f.scrollHeight - f.scrollTop - f.clientHeight < 96; }}>
        <div className="flex flex-col gap-1 px-3 py-3">
          {temMais && <Button variant="ghost" size="sm" className="self-center" disabled={loadingMore} onClick={() => { colado.current = false; void conversa.handleLoadMore(fundo.current); }}>{loadingMore ? "Carregando…" : "Carregar anteriores"}</Button>}
          {!mensagens.length && !isAgentWorking && <p className="py-8 text-center text-sm text-muted-foreground">Peça um ajuste no vídeo. Marque um trecho e diga "tira isso" ou "deixa mais rápido aqui".</p>}
          <AgentMessageList messages={mensagens} isAgentWorking={isAgentWorking} ttsPlaying={null} effectiveAgentId={CORA} agentName="Cora"
            userAvatarUrl={profile?.avatar_url ?? null} userName={profile?.full_name ?? user?.email ?? null}
            onSetLightboxSrc={acoes.imagem} onSetActiveArtifact={acoes.artefato} onOpenLiveArtifact={acoes.vivo} onRetry={acoes.denovo} onTtsToggle={acoes.ouvir} hoje={hoje} />
          {isAgentWorking && (parcial
            ? <div className="max-w-[90%] rounded-2xl border border-border bg-card px-3.5 py-2 text-sm"><StreamingMarkdownContent text={parcial} className="text-inherit" /></div>
            : <p role="status" className="flex items-center gap-2 px-1 py-2 text-xs text-muted-foreground"><Loader2 size={14} className="animate-spin" />{acao || "Cora está pensando…"}</p>)}
        </div>
      </div>
      <div className="!flex-none border-t border-border p-2.5">
        {media.staged.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {media.staged.map((a, i) => (
              <li key={i} className="flex max-w-full items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-xs">
                <span className="truncate">{a.name ?? "anexo"}</span>
                <button type="button" onClick={() => media.removeStaged(i)} aria-label={`Tirar ${a.name ?? "anexo"}`}><X size={12} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-1.5">
          <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={media.pickFile} disabled={enviando} title="Anexar arquivo" aria-label="Anexar arquivo"><Paperclip size={16} /></Button>
          <textarea ref={campo} rows={1} value={rascunho} readOnly={enviando} onChange={(e) => setRascunho(e.target.value)} onPaste={colar} placeholder="Mensagem para Cora" aria-label="Mensagem para Cora"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enviar(); } }}
            className="min-h-9 min-w-0 flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          {isAgentWorking && !rascunho.trim()
            ? <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" onClick={conversa.handleStopAgentResponse} title="Parar" aria-label="Parar"><Square size={14} /></Button>
            : <Button size="icon" className="h-9 w-9 shrink-0" disabled={enviando || (!rascunho.trim() && !media.staged.length)} onClick={() => void enviar()} title="Enviar" aria-label="Enviar">{enviando ? <Loader2 size={15} className="animate-spin" /> : <SendHorizontal size={15} />}</Button>}
        </div>
      </div>
      <ImageLightbox open={!!imagem} src={imagem} onOpenChange={(sim) => { if (!sim) setImagem(null); }} />
      <Dialog open={!!artefato} onOpenChange={(sim) => { if (!sim) setArtefato(null); }}>
        <DialogContent className={`${ESCURO} h-[85dvh] max-w-5xl overflow-hidden p-0`} aria-describedby={undefined}>
          <DialogTitle className="sr-only">Arquivo da conversa</DialogTitle>
          {artefato && ("vivo" in artefato ? <LiveArtifactViewer artifactId={artefato.vivo} onClose={() => setArtefato(null)} /> : <ArtifactPanel type={artefato.type} code={artefato.code} onClose={() => setArtefato(null)} />)}
        </DialogContent>
      </Dialog>
    </aside>
  );
}
