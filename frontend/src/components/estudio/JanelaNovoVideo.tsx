/** Novo vídeo: o formulário e, depois de enviar, o andamento. Fechar não para o envio (`lib/video/novo-video.ts`). */
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { falarTamanho } from "@/lib/estudio-projetos";
import { falarTempo } from "@/lib/video/vigia-de-exportacoes";
import {
  cancelarEnvio, descartarPendente, enviarVideo, esquecerEnvio, faltaDoEnvio, lerLinks, recusaDoArquivo, tentarDeNovo, useEnvioDeVideo,
  useEnvioPendente, type EnvioDeVideo,
} from "@/lib/video/novo-video";

const VAZIO = { nome: "", arquivos: [] as File[], links: "", recado: "" };
const rotulo = "grid gap-1.5 text-sm font-medium";

export function JanelaNovoVideo({ aberta, aoFechar, pasta }: { aberta: boolean; aoFechar: () => void; pasta: { id: string; nome: string } | null }) {
  const envio = useEnvioDeVideo();
  const [form, setForm] = useState(VAZIO);
  // recusado antes de existir o projeto: nada foi enviado, volta ao formulário
  const recusado = envio?.erro && !envio.projeto ? envio.erro : null;
  const pronto = envio?.etapa === "pronto";
  useEffect(() => {
    if (!pronto) return;
    setForm(VAZIO); esquecerEnvio(); aoFechar();
  }, [pronto, aoFechar]);

  return (
    <Dialog open={aberta} onOpenChange={(v) => { if (!v) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        {envio && !recusado && !pronto
          ? <Andamento envio={envio} aoFechar={aoFechar} />
          : <Formulario form={form} setForm={setForm} erro={recusado} pasta={pasta} aoFechar={aoFechar} />}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ form, setForm, erro, pasta, aoFechar }: {
  form: typeof VAZIO; setForm: (f: typeof VAZIO) => void; erro: string | null; pasta: { id: string; nome: string } | null; aoFechar: () => void;
}) {
  const escolher = useRef<HTMLInputElement>(null);
  const [recusas, setRecusas] = useState<string[]>([]);
  const pendente = useEnvioPendente();
  const links = lerLinks(form.links);
  const pode = !!form.nome.trim() && (form.arquivos.length > 0 || links.length > 0);
  const mudar = (m: Partial<typeof VAZIO>) => setForm({ ...form, ...m });
  const juntar = (novos: File[]) => {
    setRecusas(novos.map(recusaDoArquivo).filter((x): x is string => !!x));
    mudar({ arquivos: [...form.arquivos, ...novos.filter((f) => !recusaDoArquivo(f))] });
  };
  return (
    <form className="grid gap-4" onSubmit={(e) => {
      e.preventDefault();
      if (pode) enviarVideo({ nome: form.nome.trim(), arquivos: form.arquivos, links, recado: form.recado.trim(), pasta: pasta?.id ?? null });
    }}>
      <DialogHeader>
        <DialogTitle>Novo vídeo</DialogTitle>
        <DialogDescription>
          {pasta ? `O vídeo entra na pasta ${pasta.nome}. ` : ""}A Cora analisa e avisa na conversa quando a montagem estiver pronta.
        </DialogDescription>
      </DialogHeader>
      {pendente && (
        <p className="flex items-center gap-2 rounded-lg bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
          <span className="flex-1">O envio de "{pendente.nome}" parou em {pendente.pct}%. Escolha o mesmo arquivo de novo para continuar.</span>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={descartarPendente}>Descartar</Button>
        </p>
      )}
      <label className={rotulo}>Nome
        <Input value={form.nome} maxLength={60} onChange={(e) => mudar({ nome: e.target.value })} placeholder="Ex.: Como usar o protetor auricular" />
      </label>
      <div className={rotulo}>Arquivos
        <button type="button" onClick={() => escolher.current?.click()}
          onDragOver={(e: DragEvent) => e.preventDefault()} onDrop={(e: DragEvent) => { e.preventDefault(); juntar(Array.from(e.dataTransfer.files)); }}
          className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed border-border px-3 py-5 text-xs font-normal text-muted-foreground hover:border-primary hover:bg-[var(--action-tint)]">
          <Upload size={22} aria-hidden /><b className="text-sm font-semibold text-foreground">Escolher ou arrastar vídeos</b>até 8 GB cada
        </button>
        <input ref={escolher} type="file" multiple hidden accept="video/*,image/*,audio/*"
          onChange={(e) => { const l = Array.from(e.target.files ?? []); e.target.value = ""; juntar(l); }} />
        {form.arquivos.map((f, i) => (
          <span key={`${f.name}${i}`} className="flex items-center gap-2 text-xs font-normal">
            <span className="min-w-0 flex-1 truncate">{f.name}</span><span className="text-muted-foreground">{falarTamanho(f.size)}</span>
            <button type="button" aria-label={`Tirar ${f.name}`} className="rounded p-1 text-muted-foreground hover:bg-secondary"
              onClick={() => mudar({ arquivos: form.arquivos.filter((_, j) => j !== i) })}><X size={14} /></button>
          </span>
        ))}
        {recusas.map((r) => <span key={r} role="alert" className="text-xs font-normal text-destructive">{r}</span>)}
      </div>
      <label className={rotulo}>Ou links do Drive
        <Textarea rows={2} value={form.links} onChange={(e) => mudar({ links: e.target.value })} placeholder="Um por linha, abertos para quem tiver o link" />
      </label>
      <label className={rotulo}>O que você quer? (opcional)
        <Textarea rows={2} value={form.recado} maxLength={2000} onChange={(e) => mudar({ recado: e.target.value })} placeholder="Ex.: 40 segundos, vertical, tom direto" />
      </label>
      {erro && <p role="alert" className="text-sm text-destructive">Não deu para enviar: {erro}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={aoFechar}>Cancelar</Button>
        <Button type="submit" disabled={!pode}>Enviar para a Cora</Button>
      </div>
    </form>
  );
}

function Andamento({ envio, aoFechar }: { envio: EnvioDeVideo; aoFechar: () => void }) {
  const { pedido, etapa, erro } = envio;
  const quantos = pedido.arquivos.length;
  const falta = faltaDoEnvio(envio);
  const subindo = etapa === "criando" || etapa === "enviando";
  const titulo = erro ? "O envio parou" : etapa === "enviando" ? `Enviando ${Math.min(envio.arquivo + 1, quantos)} de ${quantos}` : etapa === "criando" ? "Preparando o envio" : "Começando a análise";
  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{titulo}</DialogTitle>
        <DialogDescription>{pedido.nome}</DialogDescription>
      </DialogHeader>
      {quantos > 0 && (
        <div className="grid gap-2">
          <p className="flex justify-between gap-3 text-sm">
            <b className="truncate font-semibold">{pedido.arquivos[Math.min(envio.arquivo, quantos - 1)].name}</b>
            <span className="shrink-0 tabular-nums text-muted-foreground">{falarTamanho(envio.enviado)} de {falarTamanho(envio.total)}</span>
          </p>
          <Progress value={(envio.enviado / Math.max(1, envio.total)) * 100} className="h-2" aria-label="Envio" />
          {!erro && etapa === "enviando" && <p className="text-xs text-muted-foreground">{falta === null ? "" : `Falta ${falarTempo(falta)}. `}Se a internet cair, continua de onde parou.</p>}
        </div>
      )}
      {erro
        ? <p role="alert" className="text-sm text-destructive">{subindo ? "" : "O vídeo já chegou, mas "}{erro}</p>
        : <p className="text-sm text-muted-foreground">Pode usar o resto do HS.OS enquanto envia. Se fechar a aba, escolha o mesmo arquivo de novo para continuar.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {(subindo || erro) && <Button variant="ghost" className="text-destructive" onClick={() => cancelarEnvio()}>{etapa === "avisando" ? "Deixar sem avisar" : "Cancelar envio"}</Button>}
        {erro ? <Button onClick={tentarDeNovo}>Tentar de novo</Button> : <Button variant="outline" onClick={aoFechar}>Continuar em segundo plano</Button>}
      </div>
    </div>
  );
}
