/*
 * Manual do HS.OS por departamento — item 4.8 do cartão 2880 (PK-40, cartão 2830).
 *
 * Substitui, para o colaborador, a "Documentação" herdada do dn.os (tabela de
 * edge functions e buckets do Supabase, que não descreve mais o sistema e
 * enganava quem abria). O conteúdo mora em `lib/manual.ts`; aqui é só a tela.
 *
 * "Levar ao Guardi" põe o pedido no campo da conversa com ele, para a pessoa
 * trocar o que está entre colchetes e mandar. Nada é enviado sozinho — mesmo
 * caminho do Encaminhar (`guardarParaOGuardi`).
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { BookOpen, CalendarDays, CheckCircle2, ChevronRight, Copy, Lightbulb, Send, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { guardarParaOGuardi } from "@/lib/encaminhar";
import {
  DICAS, PARA_TODOS, PRIMEIRA_SEMANA, setorDaPessoa, setoresEmOrdem, trechosDoPedido,
  type PedidoPronto, type Setor,
} from "@/lib/manual";
import { cn } from "@/lib/utils";

const CARTAO = "rounded-2xl border border-border bg-card p-4";

function TextoDoPedido({ texto }: { texto: string }) {
  return (
    <span>
      {trechosDoPedido(texto).map((t, i) =>
        t.trocar ? (
          <span key={i} className="rounded bg-primary/10 px-1 text-primary" title="Troque pelo seu caso">
            {t.texto}
          </span>
        ) : (
          <span key={i}>{t.texto}</span>
        ),
      )}
    </span>
  );
}

function LinhaDoPedido({ p, guardi }: { p: PedidoPronto; guardi: string | null }) {
  const navigate = useNavigate();
  const levar = () => {
    if (!guardi) return;
    // Os colchetes ficam: no campo, são o que a pessoa ainda tem que trocar.
    guardarParaOGuardi({ agentId: guardi, autor: "", texto: p.texto, anexos: [], puro: true });
    navigate(`/chat?agent=${encodeURIComponent(guardi)}`);
  };
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(p.texto);
      toast.success("Pedido copiado.");
    } catch {
      toast.error("Não consegui copiar.");
    }
  };
  return (
    <li className="flex flex-col gap-2 border-b border-border/60 py-2.5 last:border-0 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1 text-sm text-foreground">
        <TextoDoPedido texto={p.texto} />
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          {p.sistema && <span className="rounded-full border border-border px-2 py-0.5">{p.sistema}</span>}
          {p.confirma && (
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3 w-3" />
              você confirma antes
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 gap-1.5">
        {guardi && (
          <button type="button" onClick={levar}
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90">
            <Send className="h-3 w-3" />
            Levar ao Guardi
          </button>
        )}
        <button type="button" onClick={copiar} aria-label="Copiar pedido"
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground">
          <Copy className="h-3 w-3" />
          {!guardi && "Copiar"}
        </button>
      </div>
    </li>
  );
}

function BlocoDoSetor({ s, guardi, aberto, destaque }: { s: Setor; guardi: string | null; aberto: boolean; destaque?: boolean }) {
  return (
    <details open={aberto} className={cn(CARTAO, "group", destaque && "border-primary/40")}>
      <summary className="flex cursor-pointer list-none items-center gap-2">
        <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90" />
        <span className="font-display text-sm font-semibold text-foreground">{s.nome}</span>
        {destaque && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">seu setor</span>}
        <span className="ml-auto hidden text-[11px] text-muted-foreground sm:inline">{s.pedidos.length} pedidos</span>
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">{s.resumo}</p>
      <ul className="mt-1">
        {s.pedidos.map((p) => <LinhaDoPedido key={p.texto} p={p} guardi={guardi} />)}
      </ul>
    </details>
  );
}

export default function ManualDoHSOS() {
  const [departamento, setDepartamento] = useState<string | null>(null);
  const [guardi, setGuardi] = useState<string | null>(null);

  useEffect(() => {
    api<{ departamento?: string | null }>("/profiles/me")
      .then((p) => setDepartamento(p.departamento ?? null))
      .catch(() => setDepartamento(null));
    // 404 = a pessoa não tem Guardi: fica só o "Copiar".
    api<{ agent_id: string }>("/bots/meu")
      .then((b) => setGuardi(b.agent_id))
      .catch(() => setGuardi(null));
  }, []);

  const meu = setorDaPessoa(departamento);
  const setores = setoresEmOrdem(departamento);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
          <BookOpen className="h-5 w-5 text-primary" />
          Manual do HS.OS
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Como usar o seu Guardi além do "oi": uma primeira semana para pegar o jeito e pedidos prontos
          por setor. O que ele alcança depende do seu acesso em cada sistema — veja em "Capacidade", na
          conversa com ele.
        </p>
      </div>

      <section aria-labelledby="manual-semana" className="space-y-3">
        <h3 id="manual-semana" className="flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <CalendarDays className="h-4 w-4" />
          Primeira semana
        </h3>
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {PRIMEIRA_SEMANA.map((d) => (
            <li key={d.dia} className={cn(CARTAO, "flex flex-col gap-2")}>
              <div className="flex items-baseline gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-primary">{d.dia}</span>
                <span className="font-display text-sm font-semibold text-foreground">{d.titulo}</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{d.texto}</p>
              {d.pedido && <ul className="mt-auto"><LinhaDoPedido p={d.pedido} guardi={guardi} /></ul>}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="manual-pedidos" className="space-y-3">
        <h3 id="manual-pedidos" className="flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <CheckCircle2 className="h-4 w-4" />
          Pedidos prontos
        </h3>
        <p className="text-xs text-muted-foreground">
          O que está <span className="rounded bg-primary/10 px-1 text-primary">destacado</span> é para trocar pelo
          seu caso. "Levar ao Guardi" põe o pedido no campo da conversa — nada é enviado sem você.
        </p>
        {meu && <BlocoDoSetor s={meu} guardi={guardi} aberto destaque />}
        <BlocoDoSetor
          s={{ chave: "todos", nome: "Para todo mundo", departamentos: [], resumo: "Tarefas, folga e ponto, pendências do DocsHS e agenda — vale para qualquer setor.", pedidos: PARA_TODOS }}
          guardi={guardi}
          aberto={!meu}
        />
        {setores.filter((s) => s !== meu).map((s) => (
          <BlocoDoSetor key={s.chave} s={s} guardi={guardi} aberto={false} />
        ))}
      </section>

      <section aria-labelledby="manual-dicas" className={CARTAO}>
        <h3 id="manual-dicas" className="mb-2 flex items-center gap-2 font-display text-sm font-semibold text-foreground">
          <Lightbulb className="h-4 w-4 text-primary" />
          Para render mais
        </h3>
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          {DICAS.map((d) => <li key={d}>{d}</li>)}
        </ul>
      </section>
    </div>
  );
}
