/**
 * Cartão do Plano de envio que a Nina preparou (spec 2026-12-09-nina-plano-de-envio),
 * na conversa do Nicholson (`media[{type: "plano_envio", id}]`).
 *
 * ⚠️ É a única porta de saída do plano: nada sai sem "Enviar tudo". Por isso
 * cada item mostra PARA QUEM e o TEXTO EXATO, o que ele desmarca não vai, e
 * e-mail para endereço fora do cadastro vem sinalizado. O status é atualizado
 * no estado local: o reconcile do chat só percebe mensagem nova.
 */
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Hash, Loader2, Mail, Send, Workflow } from "lucide-react";
import { ErroApi } from "@/lib/api";
import { cancelarPlano, enviarPlano, verPlano, type Endereco, type ItemPlano, type Plano } from "@/lib/planos";

const ROTULO: Record<string, string> = {
  pendente: "Aguardando você", enviado: "Enviado", cancelado: "Cancelado", vencido: "Venceu (24 h)",
};

const nomes = (xs?: { nome: string }[]) => (xs || []).map((x) => x.nome).join(", ");

function Enderecos({ lista }: { lista?: Endereco[] }) {
  return (
    <>
      {(lista || []).map((e, i) => (
        <span key={e.email}>
          {i > 0 && ", "}
          {e.nome ? `${e.nome} <${e.email}>` : e.email}
          {e.fora_do_cadastro && (
            <span className="ml-1 rounded bg-warning/15 px-1 text-[10px] text-warning">fora do cadastro</span>
          )}
        </span>
      ))}
    </>
  );
}

function Corpo({ texto }: { texto?: string | null }) {
  if (!texto) return null;
  return (
    <p className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-secondary/30 p-2 text-xs text-foreground/90">
      {texto}
    </p>
  );
}

function Item({ it }: { it: ItemPlano }) {
  const d = it.dados;
  if (it.tipo === "recado") {
    return (
      <>
        <p className="flex items-center gap-1.5 text-xs font-medium"><Send className="h-3.5 w-3.5 text-primary" /> Recado pelo Guardi → {nomes(d.destinatarios)}{d.pede_resposta ? " · pede resposta" : ""}</p>
        <p className="text-xs text-muted-foreground">{d.assunto}</p>
        <Corpo texto={d.texto} />
      </>
    );
  }
  if (it.tipo === "email") {
    return (
      <>
        <p className="flex items-center gap-1.5 text-xs font-medium"><Mail className="h-3.5 w-3.5 text-primary" /> E-mail de {d.de}</p>
        <p className="text-xs text-muted-foreground">Para: <span className="text-foreground"><Enderecos lista={d.para} /></span></p>
        {(d.cc || []).length > 0 && <p className="text-xs text-muted-foreground">Cc: <span className="text-foreground"><Enderecos lista={d.cc} /></span></p>}
        <p className="text-xs text-muted-foreground">Assunto: <span className="text-foreground">{d.assunto}</span></p>
        <Corpo texto={d.corpo} />
      </>
    );
  }
  if (it.tipo === "canal_criar") {
    return (
      <>
        <p className="flex items-center gap-1.5 text-xs font-medium"><Hash className="h-3.5 w-3.5 text-primary" /> Criar canal privado "{d.nome}"</p>
        <p className="text-xs text-muted-foreground">Membros: <span className="text-foreground">você, {nomes(d.membros)}</span></p>
        {d.primeira_mensagem && <p className="text-xs text-muted-foreground">Primeira mensagem:</p>}
        <Corpo texto={d.primeira_mensagem} />
      </>
    );
  }
  return (
    <>
      <p className="flex items-center gap-1.5 text-xs font-medium"><Hash className="h-3.5 w-3.5 text-primary" /> Escrever em #{d.canal?.nome}</p>
      <Corpo texto={d.texto} />
    </>
  );
}

export default function CartaoPlanoEnvio({ id }: { id: string }) {
  const [p, setP] = useState<Plano | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const novo = await verPlano(id);
      setP(novo);
      setMarcados(new Set(novo.itens.filter((i) => i.marcado).map((i) => i.id)));
      setErro(null);
    } catch (e) { setErro(e instanceof ErroApi ? e.message : "Não consegui abrir o plano."); }
  }, [id]);
  useEffect(() => { void carregar(); }, [carregar]);

  const agir = async (f: () => Promise<Plano>) => {
    setOcupado(true);
    try { setP(await f()); setErro(null); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Falhou."); await carregar(); }
    finally { setOcupado(false); }
  };

  const alternar = (iid: string) => setMarcados((m) => {
    const n = new Set(m);
    if (n.has(iid)) n.delete(iid); else n.add(iid);
    return n;
  });

  if (!p && !erro) return <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> abrindo o plano…</div>;
  const pendente = p?.status === "pendente";
  const escolhidos = p ? p.itens.filter((i) => marcados.has(i.id)).map((i) => i.id) : [];

  return (
    <div className="mt-2 w-full max-w-xl overflow-hidden rounded-xl border border-primary/30 bg-card/80 text-sm">
      <div className="flex items-center justify-between gap-2 border-b border-border/30 bg-secondary/20 px-3 py-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Workflow className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate">Plano de envio{p ? ` — ${p.titulo}` : ""}</span>
        </span>
        {p && <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] text-primary">{ROTULO[p.status] ?? p.status}</span>}
      </div>
      <div className="divide-y divide-border/30">
        {erro && <p className="p-3 text-xs text-destructive">{erro}</p>}
        {p?.itens.map((it) => (
          <div key={it.id} className="flex gap-2 p-3">
            {pendente && (
              <input type="checkbox" className="mt-0.5" checked={marcados.has(it.id)} onChange={() => alternar(it.id)}
                aria-label={`Incluir item ${it.ordem + 1}`} />
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <Item it={it} />
              {it.status === "enviado" && (
                <p className="flex items-center gap-1 text-xs text-success"><CheckCircle2 className="h-3 w-3" /> Enviado{it.erro ? ` — ${it.erro}` : ""}</p>
              )}
              {it.status === "erro" && (
                <p className="flex items-center gap-1 text-xs text-destructive"><AlertTriangle className="h-3 w-3" /> {it.erro}</p>
              )}
              {it.status === "pulado" && !pendente && <p className="text-xs text-muted-foreground">Não enviado</p>}
            </div>
          </div>
        ))}
      </div>
      {pendente && (
        <div className="flex justify-end gap-2 border-t border-border/30 px-3 py-2">
          <button disabled={ocupado} onClick={() => void agir(() => cancelarPlano(id))} className="rounded-full border border-border/40 px-3 py-1 text-xs hover:bg-secondary/50">Cancelar</button>
          <button disabled={ocupado || escolhidos.length === 0} onClick={() => void agir(() => enviarPlano(id, escolhidos))}
            className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50">
            {ocupado && <Loader2 className="h-3 w-3 animate-spin" />} Enviar tudo ({escolhidos.length})
          </button>
        </div>
      )}
    </div>
  );
}
