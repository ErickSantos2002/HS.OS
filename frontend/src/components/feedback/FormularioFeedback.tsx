import { useState } from "react";
import { comentarioValido, MIN_COMENTARIO, useResponderFeedback, type Pesquisa } from "@/lib/feedback";

const TITULO: Record<Pesquisa, string> = {
  hsos: "De 0 a 10, quanto o HS.OS ajuda no seu trabalho?",
  guardi: "De 0 a 10, quanto o seu Guardi ajuda no seu trabalho?",
};

export function FormularioFeedback({ pesquisa, aoEnviar }: { pesquisa: Pesquisa; aoEnviar?: () => void }) {
  const [nota, setNota] = useState<number | null>(null);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const responder = useResponderFeedback();
  const faltam = Math.max(0, MIN_COMENTARIO - comentario.trim().length);
  const pronto = nota !== null && comentarioValido(comentario) && !enviando;

  const enviar = async () => {
    if (!pronto || nota === null) return;
    setEnviando(true);
    setErro("");
    try {
      await responder(pesquisa, nota, comentario.trim());
      aoEnviar?.();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-foreground">{TITULO[pesquisa]}</p>
      <div className="grid grid-cols-11 gap-1" role="radiogroup" aria-label="Nota">
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={nota === n}
            onClick={() => setNota(n)}
            className={`h-9 rounded-md text-sm border transition-colors ${
              nota === n ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-secondary/50"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      <div>
        <textarea
          aria-label="Comentário"
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="Conte o porquê da nota: o que ajuda, o que atrapalha, o que falta."
          className="w-full rounded-md border border-border bg-background p-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          {faltam > 0 ? `Faltam ${faltam} caracteres.` : "Obrigado pelo detalhe."}
        </p>
      </div>
      {erro && <p className="text-xs text-destructive">{erro}</p>}
      <button
        type="button"
        disabled={!pronto}
        onClick={() => void enviar()}
        className="w-full rounded-md bg-primary py-2 text-sm font-medium text-primary-foreground disabled:opacity-40"
      >
        {enviando ? "Enviando…" : "Enviar avaliação"}
      </button>
    </div>
  );
}

/** Janela por cima de tudo. Sem `aoFechar` não há como fechar: é o bloqueio. */
export function JanelaFeedback({ pesquisa, aoFechar, aviso }: { pesquisa: Pesquisa; aoFechar?: () => void; aviso?: string }) {
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold">Sua avaliação {pesquisa === "hsos" ? "do HS.OS" : "do Guardi"}</h2>
          {aoFechar && (
            <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-muted-foreground hover:text-foreground">✕</button>
          )}
        </div>
        {aviso && <p className="mb-3 text-xs text-muted-foreground">{aviso}</p>}
        <FormularioFeedback pesquisa={pesquisa} aoEnviar={aoFechar} />
      </div>
    </div>
  );
}
