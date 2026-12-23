/**
 * O vídeo que está sendo trabalhado agora, acima do campo de digitação da
 * conversa com a Cora (#2801). Cobre os minutos entre mandar o vídeo e chegar o
 * cartão. Só aparece com algo andando ou com uma falha recente.
 */
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { AlertTriangle, Clapperboard } from "lucide-react";
import { useAcessoAoEstudio } from "@/hooks/use-acesso-estudio";
import { api } from "@/lib/api";
import { linkNovoDe } from "@/lib/estudio-links";
import { assinar } from "@/lib/realtime";
import { fimRuimAntigo, linhaDoAndamento, useAndamentoDoEstudio } from "@/lib/video/andamento-estudio";

// à parte: o envio não entra no pacote inicial (`estudio-peso.test.ts`)
const EnvioParaOEstudio = lazy(() => import("@/components/chat/EnvioParaOEstudio").then((x) => ({ default: x.EnvioParaOEstudio })));

const CORA = "cora";
/** O andamento para de perguntar num vídeo quieto; depois disso, um aviso novo recomeça. */
const QUIETO = 5 * 60_000;

export function VideoNoEstudio({ agentId, userId, trabalhando }: { agentId?: string | null; userId?: string; trabalhando: boolean }) {
  const daCora = agentId?.replace(/^openclaw:/, "") === CORA && !!userId;
  const acesso = useAcessoAoEstudio(daCora);
  return daCora && acesso?.pode ? <><Suspense fallback={null}><EnvioParaOEstudio /></Suspense><Faixa userId={userId!} trabalhando={trabalhando} /></> : null;
}

function Faixa({ userId, trabalhando }: { userId: string; trabalhando: boolean }) {
  const [projeto, setProjeto] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const ultimo = useRef(0);

  // o aviso ao vivo não é reenviado: ao abrir a conversa e a cada fim de turno, pergunta
  useEffect(() => {
    if (trabalhando) return;
    let vivo = true;
    api<{ projeto: string | null }>("/estudio/em-andamento")
      .then((r) => { if (vivo && r.projeto) { setProjeto(r.projeto); setVez((v) => v + 1); } })
      .catch(() => { /* sem resposta, sem faixa */ });
    return () => { vivo = false; };
  }, [trabalhando]);

  useEffect(() => assinar(`usuario:${userId}`, (tipo, dados) => {
    const p = tipo === "estudio-trabalhando" ? (dados as { projeto?: string })?.projeto : undefined;
    if (!p) return;
    setProjeto(p);
    if (Date.now() - ultimo.current > QUIETO) setVez((v) => v + 1);
    ultimo.current = Date.now();
  }), [userId]);

  return projeto ? <Andamento key={`${projeto}:${vez}`} projeto={projeto} /> : null;
}

function Andamento({ projeto }: { projeto: string }) {
  const [base, setBase] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void linkNovoDe(projeto).then((r) => { if (vivo && "base" in r) setBase(r.base); });
    return () => { vivo = false; };
  }, [projeto]);
  const a = useAndamentoDoEstudio(base);
  if (!a) return null;
  const linha = linhaDoAndamento(a);
  if (!linha.ativo && (!linha.erro || fimRuimAntigo(a))) return null;
  const texto = [linha.titulo, linha.ativo ? linha.detalhe : linha.erro].filter(Boolean).join(" · ");
  const Icone = linha.ativo ? Clapperboard : AlertTriangle;
  return (
    <div role="status" className="mb-2 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
      <p className="flex items-center gap-2">
        <Icone size={14} className={linha.ativo ? "shrink-0 text-primary" : "shrink-0 text-warning"} aria-hidden />
        <span className="min-w-0 flex-1 truncate">{texto}</span>
        {linha.pct !== null && <b className="font-mono font-medium text-foreground">{Math.round(linha.pct)}%</b>}
      </p>
      {linha.ativo && (
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-border" role="progressbar" aria-label={linha.titulo}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={linha.pct === null ? undefined : Math.round(linha.pct)}>
          <div className={`h-full rounded-full bg-primary ${linha.pct === null ? "w-1/3 motion-safe:animate-pulse" : "transition-[width] duration-700"}`}
            style={linha.pct === null ? undefined : { width: `${Math.min(100, Math.max(3, linha.pct))}%` }} />
        </div>
      )}
    </div>
  );
}
