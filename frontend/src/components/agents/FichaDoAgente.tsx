/*
 * Ficha do agente — aba Perfil (item 4.6 do cartão 2880; ideia do DN.OS,
 * FichaPerfil de 20/11). O que ele faz, quando chamá-lo e quando não: é o que
 * quem chega novo precisa saber antes de mandar a primeira mensagem.
 * Colunas da 056; edição pelo PATCH /agents/{id} (o painel é só do admin).
 * O próprio agente pode propor o texto (#2886): a proposta preenche o
 * formulário e quem salva é a pessoa. O histórico fica em HistoricoDoAgente.
 */
import { useEffect, useRef, useState } from "react";
import { Loader2, Pencil, Plus, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, ErroApi } from "@/lib/api";
import { pedirProposta } from "@/lib/ficha-do-agente";
import HistoricoDoAgente from "@/components/agents/HistoricoDoAgente";

interface Ficha {
  description: string | null;
  responsabilidades: string[];
  quando_chamar: string | null;
  quando_nao_chamar: string | null;
}

const VAZIA: Ficha = { description: null, responsabilidades: [], quando_chamar: null, quando_nao_chamar: null };

/** O que vai no PATCH: listas sem linha em branco, textos vazios viram null. */
export function corpoDaFicha(f: Ficha) {
  return {
    responsabilidades: f.responsabilidades.map((r) => r.trim()).filter(Boolean),
    quando_chamar: f.quando_chamar?.trim() || null,
    quando_nao_chamar: f.quando_nao_chamar?.trim() || null,
  };
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h4 className="text-[10px] font-display font-bold uppercase tracking-[0.18em] text-muted-foreground">{titulo}</h4>
      {children}
    </div>
  );
}

export default function FichaDoAgente({ agentId }: { agentId: string }) {
  const [ficha, setFicha] = useState<Ficha>(VAZIA);
  const [rascunho, setRascunho] = useState<Ficha>(VAZIA);
  const [carregando, setCarregando] = useState(true);
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [propondo, setPropondo] = useState(false);
  const [daProposta, setDaProposta] = useState(false);
  const [salvas, setSalvas] = useState(0);
  // Trocar de agente ou fechar o painel no meio não pode preencher a ficha do outro.
  const pedidoAtual = useRef<AbortController | null>(null);
  useEffect(() => () => { pedidoAtual.current?.abort(); setPropondo(false); setEditando(false); }, [agentId]);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    api<Ficha>(`/agents/${encodeURIComponent(agentId)}`)
      .then((d) => { if (vivo) setFicha({ description: d.description ?? null, responsabilidades: d.responsabilidades ?? [], quando_chamar: d.quando_chamar ?? null, quando_nao_chamar: d.quando_nao_chamar ?? null }); })
      .catch(() => { /* a ficha fica vazia; o resto do painel segue */ })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [agentId]);

  const editar = (r: Ficha, proposta: boolean) => { setRascunho(r); setDaProposta(proposta); setEditando(true); };

  const propor = async () => {
    const controle = new AbortController();
    pedidoAtual.current = controle;
    setPropondo(true);
    try {
      const p = await pedirProposta(agentId, controle.signal);
      if (controle.signal.aborted) return;
      if (p) editar({ ...ficha, ...p }, true);
      else toast.error("O agente não conseguiu escrever a proposta. Tente de novo.");
    } catch (e) {
      if (!controle.signal.aborted) toast.error(e instanceof ErroApi ? e.message : "Não consegui pedir a proposta.");
    } finally {
      if (!controle.signal.aborted) setPropondo(false);
    }
  };

  const salvar = async () => {
    setSalvando(true);
    try {
      const corpo = corpoDaFicha(rascunho);
      await api(`/agents/${encodeURIComponent(agentId)}`, { method: "PATCH", body: { ...corpo, da_proposta: daProposta } });
      setFicha({ ...rascunho, ...corpo });
      setEditando(false);
      setSalvas((n) => n + 1);
      toast.success("Ficha salva.");
    } catch (e) {
      toast.error(e instanceof ErroApi ? e.message : "Não consegui salvar a ficha.");
    } finally {
      setSalvando(false);
    }
  };

  if (carregando) return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;

  const vazia = !ficha.responsabilidades.length && !ficha.quando_chamar && !ficha.quando_nao_chamar;

  return (
    <section className="glass-card rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-display font-bold text-foreground">Ficha</h3>
        {!editando && (
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="ghost" disabled={propondo} onClick={() => void propor()}>
              {propondo ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
              {propondo ? "O agente está escrevendo…" : "Pedir proposta ao agente"}
            </Button>
            <Button size="sm" variant="ghost" disabled={propondo} onClick={() => editar(ficha, false)}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" /> Editar
            </Button>
          </div>
        )}
      </div>

      {editando && daProposta && (
        <p className="text-xs text-muted-foreground">Proposta escrita pelo próprio agente. Confira e ajuste: nada foi salvo ainda.</p>
      )}

      {ficha.description && !editando && <p className="text-sm text-foreground/90">{ficha.description}</p>}

      {editando ? (
        <div className="space-y-4">
          <Bloco titulo="Responsabilidades">
            {rascunho.responsabilidades.map((r, i) => (
              <div key={i} className="flex gap-2">
                <Input value={r} maxLength={300} onChange={(e) => setRascunho({ ...rascunho, responsabilidades: rascunho.responsabilidades.map((x, j) => (j === i ? e.target.value : x)) })} />
                <Button size="icon" variant="ghost" aria-label="Tirar" onClick={() => setRascunho({ ...rascunho, responsabilidades: rascunho.responsabilidades.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>
              </div>
            ))}
            {rascunho.responsabilidades.length < 20 && (
              <Button size="sm" variant="outline" onClick={() => setRascunho({ ...rascunho, responsabilidades: [...rascunho.responsabilidades, ""] })}>
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Responsabilidade
              </Button>
            )}
          </Bloco>
          <Bloco titulo="Quando chamar">
            <Textarea rows={3} maxLength={2000} value={rascunho.quando_chamar ?? ""} onChange={(e) => setRascunho({ ...rascunho, quando_chamar: e.target.value })} placeholder="Ex.: dúvida de faturamento, inadimplência, caixa da semana." />
          </Bloco>
          <Bloco titulo="Quando não chamar">
            <Textarea rows={3} maxLength={2000} value={rascunho.quando_nao_chamar ?? ""} onChange={(e) => setRascunho({ ...rascunho, quando_nao_chamar: e.target.value })} placeholder="Ex.: proposta comercial — isso é do Atlas." />
          </Bloco>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditando(false)} disabled={salvando}>Cancelar</Button>
            <Button size="sm" onClick={() => void salvar()} disabled={salvando}>
              {salvando && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Salvar
            </Button>
          </div>
        </div>
      ) : vazia ? (
        <p className="text-xs text-muted-foreground">Ainda sem ficha. Escreva o que este agente faz e quando chamá-lo, ou peça uma proposta a ele.</p>
      ) : (
        <div className="space-y-4">
          {ficha.responsabilidades.length > 0 && (
            <Bloco titulo="Responsabilidades">
              <ul className="list-disc pl-5 space-y-0.5 text-sm text-foreground/90">
                {ficha.responsabilidades.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </Bloco>
          )}
          {ficha.quando_chamar && <Bloco titulo="Quando chamar"><p className="whitespace-pre-line text-sm text-foreground/90">{ficha.quando_chamar}</p></Bloco>}
          {ficha.quando_nao_chamar && <Bloco titulo="Quando não chamar"><p className="whitespace-pre-line text-sm text-foreground/90">{ficha.quando_nao_chamar}</p></Bloco>}
        </div>
      )}
      <HistoricoDoAgente agentId={agentId} versao={salvas} />
    </section>
  );
}
