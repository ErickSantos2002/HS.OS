/** Vídeos apagados: restaurar e, só o administrador, apagar de vez. A API só lista os que a pessoa pode ver. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AcoesDoEstudio } from "@/hooks/use-estudio";
import { api } from "@/lib/api";
import { falarDias } from "@/lib/estudio-projetos";
import { Confirmar } from "./JanelasDoEstudio";
import { Aviso, Cabecalho } from "./partes";
import { ha } from "./VideosDoEstudio";

interface ItemDaLixeira { item: string; projeto: string; nome: string; apagado_em: string; por: string | null; some_em: string }
const porQuem = (por: string | null) => (!por ? "" : por === "estudio" ? " (envio que não terminou)" : ` por ${por.charAt(0).toUpperCase()}${por.slice(1)}`);

export function LixeiraDoEstudio({ acoes, admin }: { acoes: AcoesDoEstudio; admin: boolean }) {
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["estudio", "lixeira"], retry: false, queryFn: () => api<{ itens: ItemDaLixeira[]; lixeira_dias: number | null }>("/estudio/lixeira"),
  });
  const [fazendo, setFazendo] = useState<string | null>(null);
  const [apagar, setApagar] = useState<ItemDaLixeira | null>(null);
  const restaurar = async (i: ItemDaLixeira) => { setFazendo(i.item); await acoes.restaurar(i.item); setFazendo(null); };
  return (
    <>
      <Cabecalho titulo="Lixeira" legenda={`vídeos apagados ficam ${data?.lixeira_dias ?? 15} dias aqui`} />
      {isError && !data ? <Aviso titulo="Não consegui abrir a lixeira" texto="O Estúdio não respondeu." botao="Tentar de novo" aoClicar={() => void refetch()} />
        : !isPending && !data?.itens.length ? <Aviso icone={<Trash2 size={34} />} titulo="Lixeira vazia" />
        : <ul className="overflow-hidden rounded-xl border border-border bg-card">
          {data?.itens.map((i) => (
            <li key={i.item} className="flex flex-wrap items-center gap-3 border-t border-border px-3.5 py-3 first:border-t-0">
              <div className="min-w-[190px] flex-1">
                <b className="block text-sm font-semibold">{i.nome}</b>
                <small className="text-xs text-muted-foreground">apagado {ha(i.apagado_em)}{porQuem(i.por)} · some {falarDias(Math.ceil((Date.parse(i.some_em) - Date.now()) / 86400_000))}</small>
              </div>
              <Button size="sm" variant="outline" className="gap-1.5" disabled={fazendo === i.item} onClick={() => void restaurar(i)}><RotateCcw size={14} />Restaurar</Button>
              {admin && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setApagar(i)}>Apagar de vez</Button>}
            </li>
          ))}
        </ul>}
      <Confirmar aberta={!!apagar} titulo={`Apagar "${apagar?.nome ?? ""}" de vez?`} texto="A edição, os arquivos e o final somem para todos. Não dá para desfazer."
        botao="Apagar de vez" aoFechar={() => setApagar(null)} aoConfirmar={() => acoes.apagarDeVez(apagar!.item)} />
    </>
  );
}
