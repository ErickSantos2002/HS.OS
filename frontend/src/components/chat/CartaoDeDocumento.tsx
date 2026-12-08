/**
 * Link de documento da base de conhecimento vira cartão com prévia — item 2.7
 * do cartão 2880 (parte de tela do PK-39, cartão 2829).
 *
 * Feito só de <span>: o link mora dentro de um parágrafo do markdown, e <div>
 * dentro de <p> é HTML inválido (o React reclama e o navegador reorganiza).
 * Sem acesso ou documento apagado (404): fica o link comum, como antes.
 */
import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { api } from "@/lib/api";

const RE_DOC = /\/base-de-conhecimento\?(?:[^#]*&)?doc=([0-9a-f-]{36})/i;

export function idDoDocumento(href?: string): string | null {
  return href ? RE_DOC.exec(href)?.[1] ?? null : null;
}

interface Doc { id: string; title: string; content: string | null; space_id: string; updated_at: string }

export function trechoDoDocumento(html: string, max = 140): string {
  const texto = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  return texto.length > max ? `${texto.slice(0, max).trimEnd()}…` : texto;
}

export function CartaoDeDocumento({ id, fallback }: { id: string; fallback: React.ReactNode }) {
  const navigate = useNavigate();
  const { data, isError } = useQuery({
    queryKey: ["wiki-document-previa", id],
    queryFn: () => api<Doc>(`/wiki/documentos/${id}`),
    staleTime: 60_000,
    retry: false,
  });
  if (isError || !data) return <>{fallback}</>;
  const quando = new Date(data.updated_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
  return (
    <span
      role="link"
      tabIndex={0}
      onClick={() => navigate(`/base-de-conhecimento?space=${data.space_id}&doc=${data.id}`)}
      onKeyDown={(e) => { if (e.key === "Enter") navigate(`/base-de-conhecimento?space=${data.space_id}&doc=${data.id}`); }}
      className="my-1 flex w-full max-w-md cursor-pointer items-start gap-3 rounded-xl border border-border/60 bg-card/60 p-3 no-underline transition-colors hover:border-primary/40 hover:bg-primary/5"
    >
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <FileText className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{data.title || "Sem título"}</span>
        <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{trechoDoDocumento(data.content ?? "") || "Documento vazio."}</span>
        <span className="mt-1 block text-[10px] uppercase tracking-wide text-muted-foreground/70">Base de conhecimento · atualizado {quando}</span>
      </span>
    </span>
  );
}
