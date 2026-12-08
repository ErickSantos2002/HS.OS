/*
 * Ficha do agente — aba Perfil (item 4.6 do cartão 2880; ideia do DN.OS,
 * FichaPerfil de 20/11). O que ele faz, quando chamá-lo e quando não: é o que
 * quem chega novo precisa saber antes de mandar a primeira mensagem.
 * Colunas da 056; edição pelo PATCH /agents/{id} (o painel é só do admin).
 * Histórico de mudanças e propostas do próprio agente ficaram para depois.
 */
import { useEffect, useState } from "react";
import { Loader2, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, ErroApi } from "@/lib/api";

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

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    api<Ficha>(`/agents/${encodeURIComponent(agentId)}`)
      .then((d) => { if (vivo) setFicha({ description: d.description ?? null, responsabilidades: d.responsabilidades ?? [], quando_chamar: d.quando_chamar ?? null, quando_nao_chamar: d.quando_nao_chamar ?? null }); })
      .catch(() => { /* a ficha fica vazia; o resto do painel segue */ })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [agentId]);

  const salvar = async () => {
    setSalvando(true);
    try {
      const corpo = corpoDaFicha(rascunho);
      await api(`/agents/${encodeURIComponent(agentId)}`, { method: "PATCH", body: corpo });
      setFicha({ ...rascunho, ...corpo });
      setEditando(false);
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
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-display font-bold text-foreground">Ficha</h3>
        {!editando && (
          <Button size="sm" variant="ghost" onClick={() => { setRascunho(ficha); setEditando(true); }}>
            <Pencil className="mr-1.5 h-3.5 w-3.5" /> Editar
          </Button>
        )}
      </div>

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
        <p className="text-xs text-muted-foreground">Ainda sem ficha. Escreva o que este agente faz e quando chamá-lo — é o que ajuda quem chega novo.</p>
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
    </section>
  );
}
