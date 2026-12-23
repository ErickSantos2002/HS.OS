/** O vídeo grande que está subindo (ou que parou), acima do campo da conversa com a Cora. */
import { AlertTriangle, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { falarTamanho } from "@/lib/estudio-projetos";
import { preencherResposta } from "@/lib/opcoes-do-agente";
import { cancelarEnvio, descartarPendente, faltaDoEnvio, tentarDeNovo, useEnvioDeVideo, useEnvioPendente } from "@/lib/video/novo-video";
import { falarTempo } from "@/lib/video/vigia-de-exportacoes";

const caixa = "mb-2 flex min-w-0 flex-col gap-1.5 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground";
const botao = "h-7 px-2 text-xs";

export function EnvioParaOEstudio() {
  const envio = useEnvioDeVideo();
  const pendente = useEnvioPendente();
  if (!envio || envio.etapa === "pronto") {
    return pendente && (
      <div role="status" className={caixa}>
        <p className="flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0 text-warning" aria-hidden />
          <span className="min-w-0 flex-1">O envio de "{pendente.nome}" parou em {pendente.pct}%. Escolha o mesmo arquivo de novo para continuar.</span>
          <Button variant="ghost" size="sm" className={botao} onClick={descartarPendente}>Descartar</Button>
        </p>
      </div>
    );
  }
  const { pedido, erro, etapa } = envio;
  const pct = (envio.enviado / Math.max(1, envio.total)) * 100, falta = faltaDoEnvio(envio);
  const cancelar = () => { const p = cancelarEnvio(); if (p?.recado) preencherResposta(p.recado); };
  return (
    <div role="status" className={caixa}>
      <p className="flex items-center gap-2">
        {erro ? <AlertTriangle size={14} className="shrink-0 text-warning" aria-hidden /> : <Upload size={14} className="shrink-0 text-primary" aria-hidden />}
        <span className="min-w-0 flex-1 truncate">
          {erro ? `O envio de "${pedido.nome}" parou` : etapa === "iniciando" || etapa === "avisando" ? `"${pedido.nome}" chegou; começando a análise` : `Enviando "${pedido.nome}"`}
          {etapa === "enviando" && ` · ${falarTamanho(envio.enviado)} de ${falarTamanho(envio.total)}`}
          {!erro && falta !== null && ` · falta ${falarTempo(falta)}`}
        </span>
        <b className="font-mono font-medium text-foreground">{Math.round(pct)}%</b>
      </p>
      <div className="h-1 overflow-hidden rounded-full bg-border" role="progressbar" aria-label="Envio do vídeo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
      {erro
        ? <p role="alert" className="text-destructive">{erro}</p>
        : <p>Sua mensagem chega à Cora quando o envio terminar. Se fechar a aba, escolha o mesmo arquivo de novo para continuar.</p>}
      {(erro || etapa === "criando" || etapa === "enviando") && (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" className={botao} onClick={cancelar}>{etapa === "avisando" ? "Deixar sem avisar" : "Cancelar envio"}</Button>
          {erro && <Button variant="outline" size="sm" className={botao} onClick={tentarDeNovo}>Tentar de novo</Button>}
        </div>
      )}
    </div>
  );
}
