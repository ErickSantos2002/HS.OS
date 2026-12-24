/* "Exportar vídeo" (14/10, no lugar do "Gerar a final"): nome, qualidade e trecho antes de mandar a máquina de vídeo
   gerar. O formato só aparece (mudar reenquadra a edição inteira: fica no seletor de proporção, na barra do vídeo). */
import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { conferirTrecho, lerTempo, mostrarTempo, type OpcoesDeExportar, type Qualidade } from "@/lib/video/exportar";
import { ESCURO } from "./escuro";

const PROPORCAO: Record<string, string> = { "1080x1920": "9:16", "1080x1350": "4:5", "1080x1080": "1:1", "1920x1080": "16:9" };

function Opcao({ ativa, titulo, texto, aoEscolher }: { ativa: boolean; titulo: string; texto: string; aoEscolher: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={ativa} onClick={aoEscolher}
      className={`flex-1 rounded-lg border px-3 py-2.5 text-left transition-colors ${ativa ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50"}`}>
      <span className="block text-sm font-medium">{titulo}</span>
      <span className="block text-xs text-muted-foreground">{texto}</span>
    </button>
  );
}

export function JanelaDeExportar({ aberta, aoFechar, nomeInicial, duracao, largura, altura, aoExportar, agulha }: {
  aberta: boolean; aoFechar: () => void; nomeInicial: string; duracao: number; largura?: number; altura?: number;
  /** onde está a agulha (s): "usar a agulha" no começo ou no fim do trecho */
  agulha?: number;
  aoExportar: (o: OpcoesDeExportar) => void;
}) {
  const [nome, setNome] = useState(nomeInicial);
  const [qualidade, setQualidade] = useState<Qualidade>("alta");
  const [soTrecho, setSoTrecho] = useState(false);
  const [de, setDe] = useState("0:00");
  const [ate, setAte] = useState(mostrarTempo(duracao));
  const [motivo, setMotivo] = useState<string | null>(null);
  // da lista não vem o tamanho (só o editor sabe): aí a linha do formato some
  const temTamanho = !!largura && !!altura;
  const formato = temTamanho ? PROPORCAO[`${largura}x${altura}`] ?? `${largura}×${altura}` : "";
  const dimensoes = !temTamanho ? "" : qualidade === "leve" ? `${Math.round((largura! * 2) / 3 / 2) * 2}×${Math.round((altura! * 2) / 3 / 2) * 2}` : `${largura}×${altura}`;

  function exportar() {
    let trecho: OpcoesDeExportar["trecho"] = null;
    if (soTrecho) {
      const c = conferirTrecho(lerTempo(de), lerTempo(ate), duracao);
      if (c.ok === false) { setMotivo(c.motivo); return; }
      trecho = { de: c.de, ate: c.ate };
    }
    aoExportar({ nome: nome.trim() || nomeInicial, qualidade, trecho });
  }

  return (
    <Dialog open={aberta} onOpenChange={(v) => { if (!v) aoFechar(); }}>
      <DialogContent className={`${ESCURO} max-w-md`}>
        <DialogHeader>
          <DialogTitle>Exportar vídeo</DialogTitle>
          <DialogDescription>A máquina de vídeo gera o arquivo; quando ficar pronto, o HS.OS avisa e você baixa.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Nome do arquivo</span>
            <Input id="exportar-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} />
          </label>

          <div className="space-y-1.5" role="radiogroup" aria-label="Qualidade">
            <span className="text-xs font-medium text-muted-foreground">Qualidade</span>
            <div className="flex gap-2">
              <Opcao ativa={qualidade === "alta"} titulo="Alta" texto="1080p, para publicar" aoEscolher={() => setQualidade("alta")} />
              <Opcao ativa={qualidade === "leve"} titulo="Leve" texto="720p, arquivo menor (WhatsApp, aprovação)" aoEscolher={() => setQualidade("leve")} />
            </div>
          </div>

          <div className="space-y-1.5" role="radiogroup" aria-label="Trecho">
            <span className="text-xs font-medium text-muted-foreground">Trecho</span>
            <div className="flex gap-2">
              <Opcao ativa={!soTrecho} titulo="Vídeo inteiro" texto={mostrarTempo(duracao)} aoEscolher={() => { setSoTrecho(false); setMotivo(null); }} />
              <Opcao ativa={soTrecho} titulo="Só um trecho" texto="do início ao fim que você escolher" aoEscolher={() => setSoTrecho(true)} />
            </div>
            {soTrecho && (
              <div className="flex items-center gap-2 pt-1 text-sm">
                <span className="text-muted-foreground">de</span>
                <Input id="exportar-de" value={de} onChange={(e) => { setDe(e.target.value); setMotivo(null); }} className="h-8 w-20 font-mono text-xs" aria-label="Início do trecho" placeholder="0:00" />
                <span className="text-muted-foreground">até</span>
                <Input id="exportar-ate" value={ate} onChange={(e) => { setAte(e.target.value); setMotivo(null); }} className="h-8 w-20 font-mono text-xs" aria-label="Fim do trecho" placeholder="0:30" />
              </div>
            )}
            {soTrecho && agulha !== undefined && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => { setDe(mostrarTempo(agulha)); setMotivo(null); }}>Começar na agulha ({mostrarTempo(agulha)})</Button>
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => { setAte(mostrarTempo(agulha)); setMotivo(null); }}>Terminar na agulha</Button>
              </div>
            )}
            {soTrecho && <p className="text-xs text-muted-foreground">Em minutos e segundos, como 0:12 ou 1:05.</p>}
            {motivo && <p className="text-xs text-destructive" role="alert">{motivo}</p>}
          </div>

          <p className="text-xs text-muted-foreground">
            {temTamanho ? <>Formato <b className="text-foreground">{formato}</b> · {dimensoes}. Para mudar, use a proporção na barra do vídeo (reenquadra a edição). </> : <>Sai no formato do projeto. </>}
            A capa sai junto com o vídeo.
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={aoFechar}>Cancelar</Button>
          <Button onClick={exportar} className="gap-1.5"><Download className="h-4 w-4" /> Exportar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
