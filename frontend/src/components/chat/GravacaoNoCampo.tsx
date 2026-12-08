/**
 * Gravar áudio DENTRO do campo da conversa — spec 2026-12-08-campo-de-mensagem,
 * portado do DN.OS (pacote 1.1.0, 21/11). Antes o chat com agente cobria a tela
 * inteira com a bola grande; agora a conversa fica à vista:
 *
 *   ✕ descarta · bolinha + tempo + onda · ■ para e põe o texto no campo · ↑ envia
 *
 * O ■ só existe onde há texto para revisar (conversa com agente). No canal o
 * áudio vai como áudio, com player — então lá são só ✕ e ↑.
 */
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Square, X } from "lucide-react";

import { tempoDaGravacao } from "@/lib/gravacao";

export function BolaPequena({ tamanho = 22, lenta = false }: { tamanho?: number; lenta?: boolean }) {
  return (
    <span
      aria-hidden
      className={`shrink-0 rounded-full ${lenta ? "animate-spin" : "gravacao-bola"}`}
      style={{
        width: tamanho,
        height: tamanho,
        background: lenta
          ? "conic-gradient(from 0deg, hsl(var(--primary)), hsl(var(--primary) / 0.4), transparent 70%)"
          : "conic-gradient(from 0deg, hsl(var(--primary)), #8B5CF6, #E41A11, hsl(var(--primary)))",
        boxShadow: lenta ? undefined : "0 0 14px hsl(var(--primary) / 0.55)",
      }}
    />
  );
}

interface Props {
  /** Volumes por frequência, do `useAudioLevel`. Sem eles a onda fica parada. */
  bars: number[];
  duration: number;
  isProcessing: boolean;
  /** O ↑ foi apertado: o texto sai sozinho quando a transcrição chegar. */
  enviando?: boolean;
  celular?: boolean;
  /** Texto do estado de espera; o padrão serve ao agente. */
  rotuloProcessando?: string;
  onCancel: () => void;
  /** Ausente = sem o ■ (canal). */
  onStop?: () => void;
  onSend: () => void;
}

export function GravacaoNoCampo({
  bars, duration, isProcessing, enviando = false, celular = false, rotuloProcessando,
  onCancel, onStop, onSend,
}: Props) {
  // A onda corre da direita para a esquerda: a cada ~90 ms entra o volume médio
  // do momento (as barras são frequências; a média é "quanto se fala agora").
  const [historico, setHistorico] = useState<number[]>([]);
  const ultimo = useRef(0);
  useEffect(() => {
    const agora = Date.now();
    if (agora - ultimo.current < 90) return;
    ultimo.current = agora;
    const lista = Array.isArray(bars) ? bars : [];
    const media = lista.length ? lista.reduce((a, b) => a + (Number(b) || 0), 0) / lista.length : 0;
    setHistorico((h) => [...h, Math.min(1, media * 2.4)].slice(-80));
  }, [bars]);

  if (isProcessing) {
    return (
      <div className="flex min-h-10 items-center gap-3 px-1" role="status">
        <BolaPequena tamanho={18} lenta />
        <span className="text-sm text-muted-foreground">
          {rotuloProcessando ?? (enviando ? "Transcrevendo e enviando…" : "Transcrevendo…")}
        </span>
      </div>
    );
  }

  const tam = celular ? "h-11 w-11" : "h-9 w-9";
  const ondas = historico.slice(celular ? -34 : -80);
  const onda = (
    <div className="flex h-8 min-w-0 flex-1 items-center gap-[3px] overflow-hidden" role="img" aria-label="Onda do áudio sendo gravado">
      {ondas.map((v, i) => (
        <span key={i} className="w-[3px] shrink-0 rounded-full bg-foreground/70" style={{ height: `${Math.max(3, Math.round(v * 30))}px` }} />
      ))}
    </div>
  );
  const btnCancelar = (
    <button type="button" onClick={onCancel} aria-label="Descartar gravação" title="Descartar"
      className={`flex shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-secondary/40 hover:text-foreground ${tam}`}>
      <X className="h-4 w-4" />
    </button>
  );
  const btnParar = onStop && (
    <button type="button" onClick={onStop} aria-label="Parar e revisar o texto" title="Parar e revisar o texto"
      className={`flex shrink-0 items-center justify-center rounded-full border border-border bg-secondary/40 text-foreground hover:bg-secondary/70 ${tam}`}>
      <Square className="h-3 w-3 fill-current" />
    </button>
  );
  const btnEnviar = (
    <button type="button" onClick={onSend} aria-label="Enviar agora" title="Enviar agora"
      className={`btn-send-gradient flex shrink-0 items-center justify-center ${tam}`}>
      <ArrowUp className="h-4 w-4" />
    </button>
  );
  const relogio = (
    <span className="w-10 shrink-0 font-mono text-[13px] text-foreground/80" aria-label="Tempo de gravação">
      {tempoDaGravacao(duration)}
    </span>
  );

  if (celular) {
    return (
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5 px-1">
          <BolaPequena tamanho={20} />
          {relogio}
          {onda}
        </div>
        <div className="flex items-center justify-between">
          {btnCancelar}
          <div className="flex items-center gap-2.5">{btnParar}{btnEnviar}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-h-10 items-center gap-3">
      {btnCancelar}
      <BolaPequena />
      {relogio}
      {onda}
      {btnParar}
      {btnEnviar}
    </div>
  );
}
