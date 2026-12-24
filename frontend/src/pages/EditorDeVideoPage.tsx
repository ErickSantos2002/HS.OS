/**
 * `/estudio/editar/<projeto>`: abre o vídeo no editor (#2801).
 *
 * O endereço leva só o projeto. O link do motor escreve no vídeo sem login por 7 dias; por isso é pedido à API a cada
 * abertura, que confere quem a pessoa é, e fica na memória da página: não vai para a barra de endereço nem para o histórico.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Clapperboard, Loader2 } from "lucide-react";
import { EditorDeVideo } from "@/components/estudio/editor/EditorDeVideo";
import { Button } from "@/components/ui/button";
import { useAcessoAoEstudio } from "@/hooks/use-acesso-estudio";
import { useIsMobile } from "@/hooks/use-mobile";
import type { LinkDeEdicao } from "@/hooks/use-projeto-no-motor";
import { api, ErroApi } from "@/lib/api";
import type { ProjetoDoServico } from "@/lib/estudio-projetos";
import { lerProjeto, type Projeto } from "@/lib/video/projeto";

const DE_NOVO_MS = 20_000;

type Abertura =
  | { fase: "abrindo" | "analisando" | "enviando" | "sem_acesso" | "apagado" | "fora" }
  | { fase: "nao_analisou"; motivo?: string }
  | { fase: "aberto"; projeto: Projeto; base: string; autor: string };

type Pedido = { base: string; autor: string } | { problema: "sem_acesso" | "sumiu" | "fora" | "enviando" };

async function pedirEdicao(projeto: string): Promise<Pedido> {
  try { return await api<{ base: string; autor: string }>(`/estudio/projetos/${encodeURIComponent(projeto)}/editar`, { method: "POST" }); }
  catch (e) {
    const status = e instanceof ErroApi ? e.status : 0;
    return { problema: status === 403 ? "sem_acesso" : status === 404 ? "sumiu" : status === 409 ? "enviando" : "fora" };
  }
}

export default function EditorDeVideoPage() {
  const { projeto = "" } = useParams();
  const acesso = useAcessoAoEstudio();
  // decidido ao abrir: estreitar a janela no meio da edição fechava o editor
  const [celular] = useState(useIsMobile());
  const navegar = useNavigate();
  const verNoEstudio = useCallback(() => navegar(`/estudio?video=${encodeURIComponent(projeto)}`), [navegar, projeto]);
  if (!acesso) return <Recado girando titulo="Abrindo o vídeo" />;
  if (!acesso.pode) return <Navigate to="/chat" replace />;
  if (celular) return <Recado titulo="O editor é de computador" texto="Pelo celular você assiste, aprova com a Cora e baixa o vídeo pronto."><Button onClick={verNoEstudio}>Ver o vídeo</Button></Recado>;
  return <Abrir key={projeto} projeto={projeto} aoSair={verNoEstudio} />;
}

function Abrir({ projeto, aoSair }: { projeto: string; aoSair: () => void }) {
  const [a, setA] = useState<Abertura>({ fase: "abrindo" });
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true, espera: number | undefined;
    const por = (x: Abertura) => { if (vivo) setA(x); };
    const depois = () => { if (vivo) espera = window.setTimeout(() => void tentar(), DE_NOVO_MS); };
    const tentar = async () => {
      const link = await pedirEdicao(projeto);
      if (!vivo) return;
      if ("problema" in link && link.problema === "enviando") { por({ fase: "enviando" }); return depois(); }
      if ("problema" in link) return por({ fase: link.problema === "fora" ? "fora" : "sem_acesso" });
      const [r, lista] = await Promise.all([
        fetch(`${link.base}/projeto.json`, { cache: "no-store" }).catch(() => null),
        // só para saber se os originais ainda estão lá; sem resposta, abre assim mesmo
        api<{ projetos: ProjetoDoServico[] }>("/estudio/projetos").catch(() => null),
      ]);
      const v = lista?.projetos.find((p) => p.projeto === projeto);
      if (v && !v.tem_videos) return por({ fase: "apagado" });
      if (v?.etapa === "erro") return por({ fase: "nao_analisou", motivo: v.ultimo?.resumo });
      // o projeto.json só nasce no fim da análise
      if (r?.status === 404) { por({ fase: "analisando" }); return depois(); }
      if (!r?.ok) return por({ fase: "fora" });
      try { por({ fase: "aberto", projeto: lerProjeto(await r.json()), base: link.base, autor: link.autor }); }
      catch { por({ fase: "fora" }); }
    };
    void tentar();
    return () => { vivo = false; window.clearTimeout(espera); };
  }, [projeto, vez]);
  const renovar = useCallback(async (): Promise<LinkDeEdicao> => {
    const r = await pedirEdicao(projeto);
    return "base" in r ? { base: r.base } : { problema: r.problema === "enviando" ? "fora" : r.problema };
  }, [projeto]);

  const voltar = <Button variant="outline" onClick={aoSair}><ArrowLeft size={15} className="mr-1.5" />Voltar ao Estúdio</Button>;
  switch (a.fase) {
    case "aberto": return <EditorDeVideo inicial={a.projeto} base={a.base} autor={a.autor} renovar={renovar} aoSair={aoSair} />;
    case "abrindo": return <Recado girando titulo="Abrindo o vídeo" />;
    case "enviando": return <Recado girando titulo="O vídeo ainda está sendo enviado" texto="O editor abre sozinho depois do envio e da análise.">{voltar}</Recado>;
    case "analisando": return <Recado girando titulo="O vídeo ainda está sendo analisado" texto="O editor abre sozinho quando terminar. Pode sair desta tela: a Cora avisa no chat.">{voltar}</Recado>;
    case "nao_analisou": return <Recado titulo="Este vídeo não foi analisado" texto={`${a.motivo ? `${a.motivo}. ` : ""}Envie o vídeo de novo pelo Estúdio.`}>{voltar}</Recado>;
    case "apagado": return <Recado titulo="Os originais já saíram do Estúdio" texto="Para editar de novo, envie os vídeos originais outra vez. O final pronto continua para baixar.">{voltar}</Recado>;
    case "sem_acesso": return <Recado titulo="Não achei este vídeo" texto="Ele foi apagado ou está numa pasta que você não vê.">{voltar}</Recado>;
    case "fora": return <Recado titulo="O Estúdio não respondeu" texto="Seus vídeos estão guardados. Tente de novo em instantes."><Button onClick={() => { setA({ fase: "abrindo" }); setVez((x) => x + 1); }}>Tentar de novo</Button>{voltar}</Recado>;
  }
}

function Recado({ titulo, texto, girando, children }: { titulo: string; texto?: string; girando?: boolean; children?: ReactNode }) {
  return (
    <div className="grid h-full min-h-0 place-items-center bg-background p-6 text-foreground">
      <div role="status" className="flex max-w-md flex-col items-center gap-3 text-center">
        {girando ? <Loader2 size={28} className="animate-spin text-primary" aria-hidden /> : <Clapperboard size={32} className="text-muted-foreground" aria-hidden />}
        <h1 className="text-lg font-semibold">{titulo}</h1>
        {texto && <p className="text-sm text-muted-foreground">{texto}</p>}
        {children && <div className="mt-1 flex flex-wrap justify-center gap-2">{children}</div>}
      </div>
    </div>
  );
}
