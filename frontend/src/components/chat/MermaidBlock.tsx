/**
 * Diagrama mermaid desenhado direto na bolha do chat.
 *
 * Fluxograma, sequência, gantt, jornada — os agentes já sabem a sintaxe sem
 * precisar aprender nada, o que é justamente a graça: nenhum trabalho de
 * prompt para o recurso passar a existir.
 *
 * A biblioteca entra por import dinâmico. Ela é grande (~500 kB) e a maioria
 * das conversas nunca tem um diagrama — carregar no bundle inicial faria todo
 * mundo pagar pelo caso raro.
 *
 * Durante o streaming o texto chega pela metade quase o tempo todo, então
 * "não compila ainda" é o estado NORMAL, não um erro. Por isso a falha mantém
 * o último desenho que funcionou em vez de piscar mensagem vermelha a cada
 * caractere.
 */

import { useEffect, useRef, useState } from "react";
import { VisualComAcoes } from "@/components/chat/VisualComAcoes";
import { corResolvida } from "@/lib/svg-para-png";

let carregando: Promise<typeof import("mermaid")["default"]> | null = null;

function carregarMermaid() {
  if (!carregando) carregando = import("mermaid").then((mod) => mod.default);
  return carregando;
}

// O mermaid não entende `hsl(var(--primary))` — passa cada cor por um parser
// próprio, que estoura em qualquer coisa que dependa da cascata do CSS. Quem
// resolve é o navegador, pela mesma sonda dos gráficos (que também cai no
// padrão quando a variável não existe).
const lerCor = (expressao: string) => corResolvida(expressao, "#3D61FF");

/** Lida a cada render para o diagrama acompanhar a troca de tema. */
function paleta() {
  return {
    primaryColor: lerCor("hsl(var(--primary) / 0.15)"),
    primaryTextColor: lerCor("hsl(var(--foreground))"),
    primaryBorderColor: lerCor("hsl(var(--primary))"),
    lineColor: lerCor("hsl(var(--muted-foreground))"),
    secondaryColor: lerCor("hsl(var(--muted))"),
    tertiaryColor: lerCor("hsl(var(--card))"),
    mainBkg: lerCor("hsl(var(--primary) / 0.12)"),
    nodeBorder: lerCor("hsl(var(--primary) / 0.5)"),
    textColor: lerCor("hsl(var(--foreground))"),
    background: "transparent",
  };
}

let contador = 0;

export function MermaidBlock({
  codigo,
  fallback,
}: {
  codigo: string;
  /** O que mostrar quando a sintaxe não compila — o bloco de código cru. */
  fallback: React.ReactNode;
}) {
  const [svg, setSvg] = useState<string | null>(null);
  const [falhouDeVez, setFalhouDeVez] = useState(false);
  const idRef = useRef(`mermaid-${++contador}`);

  useEffect(() => {
    let cancelado = false;
    const texto = codigo.trim();
    if (!texto) return;

    void (async () => {
      try {
        const mermaid = await carregarMermaid();
        if (cancelado) return;
        mermaid.initialize({
          startOnLoad: false,
          // Obrigatório: o texto vem de um LLM. Sem strict, o mermaid aceita
          // HTML e clique arbitrário dentro do diagrama.
          securityLevel: "strict",
          theme: "base",
          fontFamily: getComputedStyle(document.body).fontFamily || "Inter, system-ui, sans-serif",
          themeVariables: paleta(),
        });
        // parse antes de render: valida sem sujar o DOM com o nó de erro que o
        // mermaid injeta no body quando a sintaxe está incompleta.
        await mermaid.parse(texto);
        if (cancelado) return;
        const { svg: desenhado } = await mermaid.render(idRef.current, texto);
        if (cancelado) return;
        setSvg(desenhado);
        setFalhouDeVez(false);
      } catch {
        if (cancelado) return;
        // Só admite derrota se nunca chegou a desenhar nada. Enquanto o texto
        // ainda está chegando, o desenho anterior fica na tela.
        // Sintaxe que não compila NUNCA vira tela vazia: sem desenho anterior,
        // mostra o código cru. Sumir com o conteúdo seria o pior desfecho.
        setSvg((anterior) => {
          if (!anterior) setFalhouDeVez(true);
          return anterior;
        });
      }
    })();

    return () => { cancelado = true; };
  }, [codigo]);

  // Note que `falhouDeVez` volta a false assim que uma versão compila: durante
  // o streaming o texto chega pela metade e o mesmo bloco passa por aqui várias
  // vezes. Ele se recupera sozinho quando o diagrama fecha.
  if (falhouDeVez) return <>{fallback}</>;

  if (!svg) {
    return (
      <div className="my-3 flex h-[120px] items-center justify-center rounded-xl border border-border/40 bg-card/40">
        <span className="animate-pulse text-[11px] uppercase tracking-wider text-muted-foreground">
          montando diagrama
        </span>
      </div>
    );
  }

  // O SVG vem do mermaid com securityLevel strict, que remove script e
  // atributo de evento do texto do agente antes de gerar o desenho.
  const desenho = (
    <figure
      // pt-9: o gráfico tem a linha do título para a barra de ações ocupar; o
      // diagrama não tem, e os botões caíam em cima do primeiro nó.
      className="my-3 overflow-x-auto rounded-xl border border-border/40 bg-card/40 p-3 pt-9 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );

  return (
    <VisualComAcoes prefixo="diagrama">
      {desenho}
    </VisualComAcoes>
  );
}

export default MermaidBlock;
