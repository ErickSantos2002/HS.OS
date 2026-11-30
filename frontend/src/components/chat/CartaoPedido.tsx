/**
 * Cartão do pedido com volta (`media[{type: "pedido_agente", id}]`), embaixo da
 * mensagem do alerta na conversa do administrador com o agente — e, com
 * `completo`, cada item da fila em /pendencias (specs 2026-11-30).
 *
 * O botão diz o NOME de quem vai receber a resposta: quem pediu é decidido pelo
 * servidor, mas quem confere o destino é o administrador, antes de enviar. O
 * que ele escreve chega exatamente assim à conversa dessa pessoa com o agente,
 * e o agente retoma o trabalho. "Resolvido" fecha sem resposta e exige motivo.
 */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CornerUpLeft, Hand, Loader2 } from "lucide-react";
import { ErroApi } from "@/lib/api";
import {
  pegarPedido, primeiroNome, resolverPedido, responderPedido, ROTULO_STATUS, verPedido, vivo, type Pedido,
} from "@/lib/pedidos";

const TETO = 4000;

function quando(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

const COR: Record<string, string> = {
  aberto: "bg-primary/15 text-primary",
  em_andamento: "bg-warning/15 text-warning",
  respondido: "bg-success/15 text-success",
  resolvido: "bg-secondary text-muted-foreground",
};

interface Props {
  id: string;
  /** Já carregado (a fila): não busca de novo. */
  inicial?: Pedido;
  /** Mostra agente, data, gravidade e o detalhe — na fila; no chat o texto já está acima. */
  completo?: boolean;
  aoMudar?: (p: Pedido) => void;
}

export default function CartaoPedido({ id, inicial, completo, aoMudar }: Props) {
  const [p, setP] = useState<Pedido | null>(inicial ?? null);
  const [erro, setErro] = useState<string | null>(null);
  const [modo, setModo] = useState<"responder" | "resolver" | null>(null);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try { setP(await verPedido(id)); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Não consegui abrir o pedido."); }
  }, [id]);
  useEffect(() => { if (!inicial) void carregar(); }, [carregar, inicial]);
  useEffect(() => { if (inicial) setP(inicial); }, [inicial]);

  const agir = async (f: () => Promise<Pedido>) => {
    setOcupado(true);
    try { const novo = await f(); setP(novo); aoMudar?.(novo); setModo(null); setTexto(""); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Falhou."); await carregar(); }
    finally { setOcupado(false); }
  };

  if (!p && !erro) return <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> abrindo o pedido…</div>;

  const nome = primeiroNome(p?.solicitante?.nome);
  const aberto = vivo(p?.status);

  return (
    <div className={`${completo ? "" : "mt-2 max-w-xl"} w-full overflow-hidden rounded-xl border border-primary/30 bg-card/80 text-sm`}>
      <div className="flex items-center justify-between gap-2 border-b border-border/30 bg-secondary/20 px-3 py-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <CornerUpLeft className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate">
            {p?.solicitante ? `Pedido de ${p.solicitante.nome ?? nome}` : "Pedido do agente"}
            {completo && p ? ` · ${p.agentId} · ${quando(p.criadoEm)}` : ""}
          </span>
        </span>
        {p && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${COR[p.status] ?? COR.resolvido}`}>
          {p.status === "aberto" ? "Aguardando você" : ROTULO_STATUS[p.status]}
        </span>}
      </div>
      <div className="space-y-2 p-3">
        {erro && <p className="text-xs text-destructive">{erro}</p>}
        {completo && p && (
          <>
            <p className="font-display text-[15px] font-semibold leading-snug text-foreground break-words">
              {p.gravidade === "urgente" ? "🚨 " : p.gravidade === "informativo" ? "ℹ️ " : "⚠️ "}{p.assunto}
            </p>
            {p.detalhe && <p className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words text-xs text-foreground/80">{p.detalhe}</p>}
          </>
        )}
        {p?.status === "em_andamento" && (
          <p className="text-xs text-muted-foreground">{p.emAndamentoPor ?? "Alguém"} pegou em {quando(p.emAndamentoEm)}.</p>
        )}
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
          <>
            <p className="text-xs text-muted-foreground">Resolvido por {p.fechadoPor ?? "alguém"} em {quando(p.fechadoEm)}, sem resposta a quem pediu.</p>
            {p.motivo && <p className="whitespace-pre-wrap break-words rounded-lg bg-secondary/30 p-2 text-xs text-foreground/90">Motivo: {p.motivo}</p>}
          </>
        )}
        {aberto && modo && (
          <div className="space-y-2">
            <textarea
              autoFocus
              value={texto}
              maxLength={modo === "responder" ? TETO : 1000}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={modo === "responder" ? `O que ${nome} vai receber, exatamente como você escrever` : "Por que fica resolvido sem resposta (fica no histórico)"}
              className="min-h-[80px] w-full resize-y rounded-lg border border-border/40 bg-background/60 p-2 text-sm outline-none focus:border-primary/60"
            />
            {modo === "responder" && (
              <p className="text-[11px] text-muted-foreground">Vai para a conversa de {nome} com este agente, com notificação, e o agente retoma o trabalho se a resposta destravar algo.</p>
            )}
          </div>
        )}
      </div>
      {aberto && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-border/30 px-3 py-2">
          {modo ? (
            <>
              <button disabled={ocupado} onClick={() => { setModo(null); setTexto(""); }} className="rounded-full border border-border/40 px-3 py-1 text-xs hover:bg-secondary/50">Cancelar</button>
              <button
                disabled={ocupado || !texto.trim()}
                onClick={() => void agir(() => modo === "responder" ? responderPedido(id, texto) : resolverPedido(id, texto))}
                className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50"
              >
                {ocupado && <Loader2 className="h-3 w-3 animate-spin" />} {modo === "responder" ? `Enviar a ${nome}` : "Marcar resolvido"}
              </button>
            </>
          ) : (
            <>
              {p?.status === "aberto" && (
                <button disabled={ocupado} onClick={() => void agir(() => pegarPedido(id))} className="inline-flex items-center gap-1 rounded-full border border-border/40 px-3 py-1 text-xs hover:bg-secondary/50">
                  <Hand className="h-3 w-3" /> Em andamento
                </button>
              )}
              <button disabled={ocupado} onClick={() => setModo("resolver")} className="inline-flex items-center gap-1 rounded-full border border-border/40 px-3 py-1 text-xs hover:bg-secondary/50">
                <CheckCircle2 className="h-3 w-3" /> Resolvido
              </button>
              {p?.solicitante && (
                <button disabled={ocupado} onClick={() => setModo("responder")} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">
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
