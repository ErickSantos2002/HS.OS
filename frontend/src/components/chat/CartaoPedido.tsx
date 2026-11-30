/**
 * Cartão do pedido com volta (`media[{type: "pedido_agente", id}]`), embaixo da
 * mensagem do alerta na conversa do administrador com o agente.
 *
 * O botão diz o NOME de quem vai receber a resposta: quem pediu é decidido pelo
 * servidor, mas quem confere o destino é o administrador, antes de enviar. O
 * que ele escreve chega exatamente assim à conversa dessa pessoa com o agente,
 * e o agente retoma o trabalho (spec 2026-11-30).
 */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CornerUpLeft, Loader2 } from "lucide-react";
import { ErroApi } from "@/lib/api";
import { primeiroNome, resolverPedido, responderPedido, verPedido, type Pedido } from "@/lib/pedidos";

const TETO = 4000;

function quando(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function CartaoPedido({ id }: { id: string }) {
  const [p, setP] = useState<Pedido | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [escrevendo, setEscrevendo] = useState(false);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try { setP(await verPedido(id)); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Não consegui abrir o pedido."); }
  }, [id]);
  useEffect(() => { void carregar(); }, [carregar]);

  const agir = async (f: () => Promise<Pedido>) => {
    setOcupado(true);
    try { setP(await f()); setEscrevendo(false); setTexto(""); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Falhou."); await carregar(); }
    finally { setOcupado(false); }
  };

  if (!p && !erro) return <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> abrindo o pedido…</div>;

  const nome = primeiroNome(p?.solicitante?.nome);
  const aberto = p?.status === "aberto";

  return (
    <div className="mt-2 w-full max-w-xl overflow-hidden rounded-xl border border-primary/30 bg-card/80 text-sm">
      <div className="flex items-center justify-between gap-2 border-b border-border/30 bg-secondary/20 px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <CornerUpLeft className="h-3.5 w-3.5 text-primary" />
          {p?.solicitante ? `Pedido de ${p.solicitante.nome ?? nome}` : "Pedido do agente"}
        </span>
        {p && (
          <span className={`rounded-full px-2 py-0.5 text-[11px] ${aberto ? "bg-primary/15 text-primary" : "bg-success/15 text-success"}`}>
            {aberto ? "Aguardando você" : p.status === "respondido" ? "Respondido" : "Resolvido"}
          </span>
        )}
      </div>
      <div className="space-y-2 p-3">
        {erro && <p className="text-xs text-destructive">{erro}</p>}
        {p && aberto && !p.solicitante && (
          <p className="text-xs text-muted-foreground">Não identifiquei quem fez este pedido, então não há a quem devolver a resposta.</p>
        )}
        {p?.status === "respondido" && (
          <>
            <p className="text-xs text-muted-foreground">
              {p.fechadoPor ?? "Alguém"} respondeu a {nome} em {quando(p.fechadoEm)}
              {p.retomada === "feita" ? " · o agente retomou" : ""}
            </p>
            {p.resposta && <p className="whitespace-pre-wrap break-words rounded-lg bg-secondary/30 p-2 text-xs text-foreground/90">{p.resposta}</p>}
          </>
        )}
        {p?.status === "resolvido" && (
          <p className="text-xs text-muted-foreground">Marcado como resolvido por {p.fechadoPor ?? "alguém"} em {quando(p.fechadoEm)}, sem resposta a quem pediu.</p>
        )}
        {aberto && escrevendo && (
          <div className="space-y-2">
            <textarea
              autoFocus
              value={texto}
              maxLength={TETO}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={`O que ${nome} vai receber, exatamente como você escrever`}
              className="min-h-[80px] w-full resize-y rounded-lg border border-border/40 bg-background/60 p-2 text-sm outline-none focus:border-primary/60"
            />
            <p className="text-[11px] text-muted-foreground">Vai para a conversa de {nome} com este agente, com notificação, e o agente retoma o trabalho se a resposta destravar algo.</p>
          </div>
        )}
      </div>
      {aberto && (
        <div className="flex justify-end gap-2 border-t border-border/30 px-3 py-2">
          {escrevendo ? (
            <>
              <button disabled={ocupado} onClick={() => { setEscrevendo(false); setTexto(""); }} className="rounded-full border border-border/40 px-3 py-1 text-xs hover:bg-secondary/50">Cancelar</button>
              <button disabled={ocupado || !texto.trim()} onClick={() => void agir(() => responderPedido(id, texto))} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50">
                {ocupado && <Loader2 className="h-3 w-3 animate-spin" />} Enviar a {nome}
              </button>
            </>
          ) : (
            <>
              <button disabled={ocupado} onClick={() => void agir(() => resolverPedido(id))} className="inline-flex items-center gap-1 rounded-full border border-border/40 px-3 py-1 text-xs hover:bg-secondary/50">
                <CheckCircle2 className="h-3 w-3" /> Resolvido
              </button>
              {p?.solicitante && (
                <button disabled={ocupado} onClick={() => setEscrevendo(true)} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">
                  <CornerUpLeft className="h-3 w-3" /> Responder a {nome}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
