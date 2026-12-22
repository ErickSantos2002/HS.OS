/**
 * Teto do mês e avisos (`app_settings.orcamento_ia`, em reais). Vazio = desligado.
 * Quem confere e avisa os administradores é `backend/app/consumo.py`.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const CAMPOS = [
  ["teto_mensal", "Teto do mês (R$)", "sem teto"],
  ["aviso_pct", "Avisar em (% do teto)", "80"],
  ["caro_no_dia", "Avisar conversa ou rotina acima de (R$ por dia)", "sem aviso"],
] as const;
type Valores = Record<(typeof CAMPOS)[number][0], string>;
const VAZIO: Valores = { teto_mensal: "", aviso_pct: "", caro_no_dia: "" };

/** Número positivo, vazio (`null`) ou inválido (`undefined`). */
export function lerValor(texto: string): number | null | undefined {
  const t = texto.trim();
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export default function TetoDeConsumo({ gastoDoMes }: { gastoDoMes: number }) {
  const [valores, setValores] = useState<Valores>(VAZIO);
  const [teto, setTeto] = useState<number | null>(null);
  const [lido, setLido] = useState(false);
  const [gravando, setGravando] = useState(false);

  useEffect(() => {
    let vivo = true;
    api<{ value: Partial<Record<keyof Valores, number | null>> | null }>("/configuracoes/orcamento_ia")
      .then(({ value }) => {
        if (!vivo) return;
        const texto = (n?: number | null) => (n ? String(n).replace(".", ",") : "");
        setValores({ teto_mensal: texto(value?.teto_mensal), aviso_pct: texto(value?.aviso_pct), caro_no_dia: texto(value?.caro_no_dia) });
        setTeto(value?.teto_mensal ?? null);
        setLido(true);
      })
      // Sem ler não deixa gravar: salvaria vazio por cima do que existe.
      .catch(() => { if (vivo) toast.error("Não foi possível ler o teto de consumo."); });
    return () => { vivo = false; };
  }, []);

  const salvar = async () => {
    const lidos = Object.fromEntries(CAMPOS.map(([c]) => [c, lerValor(valores[c])]));
    if (Object.values(lidos).some((v) => v === undefined) || (lidos.aviso_pct ?? 80) >= 100) {
      toast.error("Use números maiores que zero, e o aviso abaixo de 100%.");
      return;
    }
    setGravando(true);
    try {
      await api("/configuracoes/orcamento_ia", { method: "PUT", body: { value: lidos } });
      setTeto(lidos.teto_mensal ?? null);
      toast.success("Limites salvos.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setGravando(false);
    }
  };

  const pct = teto ? Math.round((100 * gastoDoMes) / teto) : null;
  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-background/60 p-5 shadow-2xl backdrop-blur-2xl">
      <div>
        <p className="text-sm text-foreground">
          Gasto deste mês: <strong>{BRL.format(gastoDoMes)}</strong>
          {pct !== null && teto && <> de {BRL.format(teto)} ({pct}%)</>}
        </p>
        {pct !== null && (
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted/40" role="progressbar" aria-label="Uso do teto do mês" aria-valuenow={Math.min(pct, 100)}>
            <div className={cn("h-full rounded-full", pct >= 100 ? "bg-destructive" : "bg-primary")} style={{ width: `${Math.min(pct, 100)}%` }} />
          </div>
        )}
      </div>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
        {CAMPOS.map(([c, nome, vazio]) => (
          <label key={c} className="space-y-1 text-xs text-muted-foreground">
            <span className="block">{nome}</span>
            <Input inputMode="decimal" className="h-9 w-44" placeholder={vazio} value={valores[c]} disabled={!lido}
              onChange={(e) => setValores((v) => ({ ...v, [c]: e.target.value }))} />
          </label>
        ))}
        <Button type="submit" size="sm" disabled={!lido || gravando}>Salvar limites</Button>
      </form>
      <p className="text-xs text-muted-foreground">Os administradores recebem o aviso pela conversa com a Nina. Passar do teto não interrompe nada.</p>
    </div>
  );
}
