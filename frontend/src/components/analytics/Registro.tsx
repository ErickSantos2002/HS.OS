/*
 * Aba Registro do Analytics (PK-43, #2834): quem mudou acesso, papel, rotina,
 * skill ou conector, e quando. Quem grava é `backend/app/registro.py`.
 */
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

type Mudanca = [unknown, unknown] | string;
interface Item { id: number; quando: string; quem: string; assunto: string; acao: string; alvo: string; detalhes: Record<string, Mudanca> }

const ASSUNTOS = ["acesso", "pessoas", "agentes", "rotinas", "skills", "conectores", "configuração"];
const CAMPOS: Record<string, string> = {
  access_type: "quem pode usar", allowed_user_ids: "pessoas liberadas", user_ids: "pessoas", caixas: "caixas",
  role: "papel", status: "situação", departamento: "setor", department: "setor", cargo: "cargo", email: "e-mail",
  name: "nome", model: "modelo", leader_id: "responde a", is_leader: "é líder", integrations_used: "conectores",
  expression: "horário (UTC)", enabled: "ligada", agent_ids: "agentes", agents_using: "agentes", is_default: "padrão para todos",
  db_host: "servidor", db_base: "banco", db_somente_leitura: "só leitura", credentials: "credenciais", token: "chave",
  api_key: "chave", senha: "senha", url: "endereço", base_url: "endereço", value: "valor",
};
const VALORES: Record<string, string> = {
  all: "todos", admins_only: "só administradores", specific_users: "pessoas escolhidas", active: "ativo", inactive: "inativo",
};

export function valorLegivel(v: unknown): string {
  if (v === null || v === undefined || v === "") return "vazio";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (Array.isArray(v)) return v.length ? v.map(valorLegivel).join(", ") : "ninguém";
  if (typeof v === "object") return JSON.stringify(v);
  return VALORES[String(v)] ?? String(v);
}

export function mudancaLegivel(campo: string, m: Mudanca): string {
  const nome = CAMPOS[campo] ?? campo;
  if (!Array.isArray(m)) return `${nome}: ${m}`;
  const [antes, depois] = m;
  return antes === null ? `${nome}: ${valorLegivel(depois)}` : `${nome}: de ${valorLegivel(antes)} para ${valorLegivel(depois)}`;
}

export default function Registro({ desde, ate }: { desde: string; ate: string }) {
  const [assunto, setAssunto] = useState("");
  const [digitado, setDigitado] = useState("");
  const [busca, setBusca] = useState("");
  const [r, setR] = useState<{ ativo: boolean; itens: Item[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setBusca(digitado.trim()), 300);
    return () => clearTimeout(t);
  }, [digitado]);

  useEffect(() => {
    let vivo = true;
    setErro(null);
    const q = new URLSearchParams({ desde, ate, ...(assunto && { assunto }), ...(busca && { busca }) });
    api<{ ativo: boolean; itens: Item[] }>(`/analytics/registro?${q}`)
      .then((x) => { if (vivo) setR(x); })
      .catch((e) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [desde, ate, assunto, busca]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Input className="max-w-xs" placeholder="Buscar pessoa, agente ou conector" aria-label="Buscar no registro"
          value={digitado} onChange={(e) => setDigitado(e.target.value)} />
        <select className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground" aria-label="Assunto"
          value={assunto} onChange={(e) => setAssunto(e.target.value)}>
          <option value="">Todos os assuntos</option>
          {ASSUNTOS.map((a) => <option key={a} value={a}>{a.charAt(0).toUpperCase() + a.slice(1)}</option>)}
        </select>
      </div>
      {erro ? <p className="py-10 text-center text-sm text-destructive">Não foi possível carregar o registro: {erro}</p>
        : !r ? <p className="py-10 text-center text-sm text-muted-foreground">Carregando…</p>
        : !r.ativo ? <p className="py-10 text-center text-sm text-muted-foreground">O registro ainda não está ligado neste servidor.</p>
        : r.itens.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Nenhuma mudança neste período.</p>
        : (
          <ul className="divide-y divide-border/40 rounded-2xl border border-white/10 bg-background/60 px-5 shadow-2xl backdrop-blur-2xl">
            {r.itens.map((i) => (
              <li key={i.id} className="py-3 text-sm">
                <p className="text-foreground"><strong className="font-medium">{i.quem}</strong> {i.acao}: <strong className="font-medium">{i.alvo}</strong></p>
                {Object.entries(i.detalhes).map(([c, m]) => (
                  <p key={c} className="break-words text-xs text-muted-foreground">{mudancaLegivel(c, m)}</p>
                ))}
                <p className="mt-0.5 text-xs text-muted-foreground">{new Date(i.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</p>
              </li>
            ))}
          </ul>
        )}
      {r && r.itens.length >= 300 && <p className="text-xs text-muted-foreground">Mostrando as 300 mais recentes. Reduza o período para ver as outras.</p>}
      <p className="text-xs text-muted-foreground">Mostra o que foi mudado pelo HS.OS. Mudança feita direto no servidor dos agentes não aparece aqui.</p>
    </div>
  );
}
