/**
 * "Sobre você": o que a pessoa conta ao Guardi dela, a hora do resumo da manhã
 * e o silêncio das notificações (PK-35, #2826). Some para quem não tem Guardi.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api, ErroApi } from "@/lib/api";

interface Combinado {
  chamar_de: string;
  carteira: string;
  estilo: string;
  resumo_hora: string | null;
  silencio_de: string | null;
  silencio_ate: string | null;
}

const CAMPO = "mt-1 w-full rounded-md border border-border/40 bg-background px-2 py-1 text-sm text-foreground";
const ROTULO = "block text-xs text-muted-foreground";
// Até 8:00: às 8:30 a Nina junta os resumos da equipe.
const HORAS = ["06:00", "06:30", "07:00", "07:30", "08:00"];

export default function SobreVoce() {
  const [salvo, setSalvo] = useState<Combinado | null>(null);
  const [c, setC] = useState<Combinado | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api<Combinado>("/bots/meu/combinado").then((r) => { setSalvo(r); setC(r); }).catch(() => setC(null));
  }, []);
  if (!c) return null;

  const mudar = (parte: Partial<Combinado>) => setC({ ...c, ...parte });
  const silencio = c.silencio_de !== null;
  const salvar = async () => {
    setOcupado(true);
    try {
      const r = await api<Combinado>("/bots/meu/combinado", { method: "PUT", body: c });
      setSalvo(r);
      setC(r);
      toast.success("Salvo. O Guardi segue isto a partir da próxima mensagem.");
    } catch (e) {
      toast.error(e instanceof ErroApi ? e.message : "Não consegui salvar.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border/30 bg-secondary/20 px-4 py-3">
      <div>
        <h3 className="text-sm font-display font-semibold text-foreground">Sobre você</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Conte ao seu Guardi como prefere ser atendido. Tudo é opcional, e ele continua pedindo o seu ok antes de
          mudar qualquer coisa nos sistemas.
        </p>
      </div>
      <label className={ROTULO}>
        Como ele deve chamar você
        <input className={CAMPO} maxLength={40} value={c.chamar_de} onChange={(e) => mudar({ chamar_de: e.target.value })} />
      </label>
      <label className={ROTULO}>
        Sua carteira ou região
        <input className={CAMPO} maxLength={200} placeholder="Ex.: clientes de mineração em Minas" value={c.carteira}
          onChange={(e) => mudar({ carteira: e.target.value })} />
      </label>
      <label className={ROTULO}>
        Como prefere as respostas
        <input className={CAMPO} maxLength={200} placeholder="Ex.: bem curtas, com o valor primeiro" value={c.estilo}
          onChange={(e) => mudar({ estilo: e.target.value })} />
      </label>
      <label className={ROTULO}>
        Hora do resumo da manhã
        <select className={CAMPO} value={c.resumo_hora ?? ""} onChange={(e) => mudar({ resumo_hora: e.target.value || null })}>
          <option value="">Padrão da empresa</option>
          {HORAS.map((h) => <option key={h} value={h}>{h}</option>)}
        </select>
      </label>
      <div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={silencio}
            onChange={(e) => mudar(e.target.checked
              ? { silencio_de: "19:00", silencio_ate: "07:00" } : { silencio_de: null, silencio_ate: null })} />
          Não receber notificações no aparelho em certo horário
        </label>
        {silencio && (
          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            das
            <input type="time" aria-label="Início do silêncio" className={`${CAMPO} mt-0 w-auto`} value={c.silencio_de ?? ""}
              onChange={(e) => e.target.value && mudar({ silencio_de: e.target.value })} />
            às
            <input type="time" aria-label="Fim do silêncio" className={`${CAMPO} mt-0 w-auto`} value={c.silencio_ate ?? ""}
              onChange={(e) => e.target.value && mudar({ silencio_ate: e.target.value })} />
          </div>
        )}
        {silencio && <p className="mt-1 text-[11px] text-muted-foreground">As mensagens ficam na conversa. Lembretes tocam mesmo assim.</p>}
      </div>
      <button disabled={ocupado || JSON.stringify(c) === JSON.stringify(salvo)} onClick={() => void salvar()}
        className="rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50">
        {ocupado ? "Salvando..." : "Salvar"}
      </button>
    </div>
  );
}
