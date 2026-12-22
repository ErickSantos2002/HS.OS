/** Corpo da página publicada em blocos: os mesmos componentes do chat (PK-25). */
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { BlocoBlock } from "@/components/chat/Blocos";
import { ChartBlock } from "@/components/chat/ChartBlock";
import { markdownContentClassName } from "@/components/chat/MessageContent";
import { celula, type BlocoDaPagina } from "@/lib/pagina-em-blocos";
import { cn } from "@/lib/utils";

function Titulo({ children }: { children?: string }) {
  return children ? <h2 className="mb-2 text-lg font-semibold text-foreground">{children}</h2> : null;
}

/** No chat os títulos do markdown são discretos; numa página precisam hierarquia. */
const SUBTITULOS = {
  h1: ({ children }: { children?: React.ReactNode }) => <h2 className="mb-2 text-xl font-semibold text-foreground">{children}</h2>,
  h2: ({ children }: { children?: React.ReactNode }) => <h2 className="mb-2 text-lg font-semibold text-foreground">{children}</h2>,
  h3: ({ children }: { children?: React.ReactNode }) => <h3 className="mb-1 text-base font-semibold text-foreground">{children}</h3>,
};

function Tabela({ titulo, colunas, linhas }: Extract<BlocoDaPagina, { classe: "tabela" }>) {
  const direita = colunas.map((_, i) => linhas.length > 0 && linhas.every((l) => l[i] === null || l[i] === "" || celula(l[i]).numerica));
  return (
    <section>
      <Titulo>{titulo}</Titulo>
      <div className="overflow-x-auto rounded-xl border border-border/60">
        <table className="w-full text-sm">
          <thead className="bg-secondary/40 text-muted-foreground">
            <tr>{colunas.map((c, i) => <th key={i} className={cn("px-3 py-2 font-medium", direita[i] ? "text-right" : "text-left")}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i} className="border-t border-border/40">
                {colunas.map((_, j) => <td key={j} className={cn("px-3 py-2", direita[j] && "text-right tabular-nums")}>{celula(l[j]).texto}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Um({ b }: { b: BlocoDaPagina }) {
  switch (b.classe) {
    case "texto": return (
      <section>
        <Titulo>{b.titulo}</Titulo>
        <div className={markdownContentClassName}><ReactMarkdown remarkPlugins={[remarkGfm]} components={SUBTITULOS}>{b.texto}</ReactMarkdown></div>
      </section>
    );
    case "tabela": return <Tabela {...b} />;
    case "bloco": return <BlocoBlock bloco={b.bloco} />;
    case "grafico": return <ChartBlock grafico={b.grafico} />;
    default: return <p className="text-sm text-muted-foreground">Não foi possível desenhar este trecho ({b.tipo}).</p>;
  }
}

export default function PaginaEmBlocos({ blocos }: { blocos: BlocoDaPagina[] }) {
  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 md:px-8">
        {blocos.map((b, i) => <Um key={i} b={b} />)}
      </div>
    </main>
  );
}
