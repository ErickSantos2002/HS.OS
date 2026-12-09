import { createPortal } from "react-dom";
import { useState } from "react";
import { comentarioValido, MIN_COMENTARIO, PERGUNTAS, useResponderFeedback, type Pesquisa } from "@/lib/feedback";

const ESCALA = [1, 2, 3, 4, 5];

export function FormularioFeedback({ pesquisa, aoEnviar }: { pesquisa: Pesquisa; aoEnviar?: () => void }) {
  const perguntas = PERGUNTAS[pesquisa];
  const [notas, setNotas] = useState<(number | null)[]>(() => perguntas.map(() => null));
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const responder = useResponderFeedback();
  const faltam = Math.max(0, MIN_COMENTARIO - comentario.trim().length);
  const todasRespondidas = notas.every((n) => n !== null);
  const pronto = todasRespondidas && comentarioValido(comentario) && !enviando;

  const marcar = (i: number, n: number) => setNotas((v) => v.map((x, j) => (j === i ? n : x)));

  const enviar = async () => {
    if (!pronto) return;
    setEnviando(true);
    setErro("");
    try {
      await responder(pesquisa, notas as number[], comentario.trim());
      aoEnviar?.();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        De 1 a 5: <strong>1</strong> = discordo totalmente, <strong>5</strong> = concordo totalmente.
      </p>
      <ol className="space-y-3">
        {perguntas.map((texto, i) => (
          <li key={i}>
            <p className="mb-1.5 text-sm text-foreground">{i + 1}. {texto}</p>
            <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label={texto}>
              {ESCALA.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={notas[i] === n}
                  aria-label={`${texto}: ${n}`}
                  onClick={() => marcar(i, n)}
                  className={`h-8 rounded-md text-sm border transition-colors ${
                    notas[i] === n ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-secondary/50"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <div>
        <p className="mb-1.5 text-sm text-foreground">O que mais melhoraria?</p>
        <textarea
          aria-label="Comentário"
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          rows={3}
          maxLength={4000}
          placeholder="O que ajuda, o que atrapalha, o que falta."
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
        {enviando ? "Enviando…" : todasRespondidas ? "Enviar avaliação" : `Responda as ${perguntas.length} perguntas`}
      </button>
    </div>
  );
}

/** Janela por cima de tudo. Sem `aoFechar` não há como fechar: é o bloqueio. */
/**
 * Vai por portal ao <body>: o "Responder agora" do Guardi a abre de dentro da
 * caixa de mensagem, que tem backdrop-blur — e ancestral com backdrop-filter
 * ou transform prende um position:fixed, cortando a janela no rodapé.
 */
export function JanelaFeedback({ pesquisa, aoFechar, aviso }: { pesquisa: Pesquisa; aoFechar?: () => void; aviso?: string }) {
  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold">Sua avaliação {pesquisa === "hsos" ? "do HS.OS" : "do Guardi"}</h2>
          {aoFechar && (
            <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-muted-foreground hover:text-foreground">✕</button>
          )}
        </div>
        {aviso && <p className="mb-3 text-xs text-muted-foreground">{aviso}</p>}
        <FormularioFeedback pesquisa={pesquisa} aoEnviar={aoFechar} />
      </div>
    </div>,
    document.body,
  );
}
