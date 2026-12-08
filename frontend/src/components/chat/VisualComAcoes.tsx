/**
 * Moldura de gráfico e diagrama no chat: expandir, copiar e baixar em PNG.
 *
 * A barra aparece no hover e some fora dele — na altura de uma conversa, três
 * botões fixos em cada gráfico viram ruído. No toque, onde não existe hover,
 * ela fica sempre visível (não há como revelar de outro jeito).
 *
 * O PNG é gerado a partir do SVG que já está na tela, com os estilos
 * computados copiados um a um. Ver svg-para-png.ts para o porquê.
 */

import { useCallback, useRef, useState } from "react";
import { Check, Copy, Download, Maximize2 } from "lucide-react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { baixarBlob, copiarImagem, corResolvida, svgParaPng } from "@/lib/svg-para-png";

function nomeDeArquivo(titulo: string | undefined, prefixo: string) {
  const base = (titulo || prefixo)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base || prefixo}.png`;
}

export function VisualComAcoes({
  titulo,
  prefixo,
  children,
  expandido,
}: {
  titulo?: string;
  /** Usado no nome do arquivo quando não há título: "grafico" | "diagrama". */
  prefixo: string;
  children: React.ReactNode;
  /** Versão grande, mostrada no diálogo. Sem ela, repete o próprio conteúdo. */
  expandido?: React.ReactNode;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [aberto, setAberto] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const gerarPng = useCallback(async () => {
    // A moldura tem ícones em SVG (lucide); o desenho de verdade fica marcado com data-desenho.
    const svg = areaRef.current?.querySelector("[data-desenho] svg") ?? areaRef.current?.querySelector("svg");
    if (!svg) throw new Error("Não achei o desenho para exportar.");
    return await svgParaPng(svg as SVGSVGElement, {
      fundo: corResolvida("hsl(var(--card))"),
    });
  }, []);

  const aoCopiar = useCallback(async () => {
    setOcupado(true);
    try {
      const png = await gerarPng();
      const deu = await copiarImagem(png);
      if (deu) {
        setCopiado(true);
        setTimeout(() => setCopiado(false), 2000);
      } else {
        // Firefox não copia imagem, e sem https/localhost nenhum navegador
        // copia. Baixar é a saída — melhor que "não funcionou".
        baixarBlob(png, nomeDeArquivo(titulo, prefixo));
        toast("Seu navegador não copia imagem. Baixei o PNG.");
      }
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não consegui gerar a imagem.");
    } finally {
      setOcupado(false);
    }
  }, [gerarPng, titulo, prefixo]);

  const aoBaixar = useCallback(async () => {
    setOcupado(true);
    try {
      baixarBlob(await gerarPng(), nomeDeArquivo(titulo, prefixo));
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não consegui gerar a imagem.");
    } finally {
      setOcupado(false);
    }
  }, [gerarPng, titulo, prefixo]);

  const botao =
    "flex h-7 w-7 items-center justify-center rounded-md border border-border/40 bg-background/80 text-muted-foreground backdrop-blur transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40";

  return (
    <>
      <div className="group/visual relative">
        {/* Sem `w-full` nestes wrappers, de propósito: a bolha do chat é
            `w-max` (encolhe até o conteúdo), e um `width:100%` no meio do
            caminho resolve contra um pai que ainda não tem largura — dá zero e
            trava a largura mínima do gráfico em 0. Largura automática deixa o
            mínimo do <figure> empurrar a bolha.
            A ref cobre SÓ o conteúdo: os ícones da barra também são <svg>, e
            um querySelector no container inteiro exportaria a lupa. */}
        <div ref={areaRef}>{children}</div>
        <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/visual:opacity-100 [@media(hover:none)]:opacity-100">
          <button type="button" onClick={() => setAberto(true)} className={botao} title="Expandir">
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={aoCopiar} disabled={ocupado} className={botao} title="Copiar como imagem">
            {copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <button type="button" onClick={aoBaixar} disabled={ocupado} className={botao} title="Baixar PNG">
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>{titulo || (prefixo === "diagrama" ? "Diagrama" : "Gráfico")}</DialogTitle>
          </DialogHeader>
          <div className="min-w-0 overflow-auto">{expandido ?? children}</div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default VisualComAcoes;
