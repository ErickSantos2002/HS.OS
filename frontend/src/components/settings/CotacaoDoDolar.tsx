import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { CHAVE_COTACAO, lerCotacao, useCotacao } from "@/lib/custo";

export default function CotacaoDoDolar() {
  const qc = useQueryClient();
  const atual = useCotacao();
  const [digitado, setDigitado] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const novo = digitado === null ? atual : lerCotacao(digitado);

  const salvar = async () => {
    if (novo === null) return;
    setSalvando(true);
    try {
      await api(`/configuracoes/${CHAVE_COTACAO}`, { method: "PUT", body: { value: novo } });
      qc.setQueryData([CHAVE_COTACAO], novo);
      setDigitado(null);
      toast.success("Cotação salva.");
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível salvar a cotação.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl border border-border/40 bg-card/40 space-y-2">
      <Label htmlFor="cotacao-dolar">Cotação do dólar (R$)</Label>
      <div className="flex gap-2">
        <Input
          id="cotacao-dolar"
          inputMode="decimal"
          className="max-w-[140px]"
          value={digitado ?? atual.toFixed(2).replace(".", ",")}
          onChange={(e) => setDigitado(e.target.value)}
        />
        <Button onClick={salvar} disabled={digitado === null || novo === null || salvando}>Salvar</Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {novo === null
          ? "Digite um valor entre 1 e 20, como 5,42."
          : "Os provedores de IA cobram em dólar. O custo aparece em reais por este valor, em todos os períodos."}
      </p>
    </div>
  );
}
