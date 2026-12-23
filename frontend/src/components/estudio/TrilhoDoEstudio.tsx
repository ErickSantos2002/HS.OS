/** O trilho do Estúdio: visões, árvore de pastas (que recebem vídeo arrastado) e, no pé, arquivados, lixeira e acesso. */
import { useState, type DragEvent, type ReactNode } from "react";
import {
  Archive, Check, Clapperboard, Clock, EllipsisVertical, Folder, FolderInput, FolderPlus, Lock, Pencil, Trash2, UserCog, Users,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AcoesDoEstudio } from "@/hooks/use-estudio";
import {
  CORES_DE_PASTA, NIVEIS_DE_PASTA, emArvore, podeMoverPara, rotuloDeQuemVe, type Pasta, type PessoaDoEstudio, type Visao, type contar,
} from "@/lib/estudio-projetos";
import { cn } from "@/lib/utils";

export type VisaoDaTela = Visao | { tipo: "lixeira" };
export type PedidoDePasta = { tipo: "nova"; pai: string | null } | { tipo: "renomear" | "quem_ve" | "apagar"; pasta: Pasta };
const ARRASTO = "text/estudio-projeto";
export const arrastavel = (projeto: string) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => { e.dataTransfer.setData(ARRASTO, projeto); e.dataTransfer.effectAllowed = "move"; },
});

export function MarcaDaPasta({ pasta, tamanho = 14 }: { pasta: Pasta; tamanho?: number }) {
  const v = pasta.visibilidade ?? "equipe", cor = pasta.cor ?? "var(--text-muted)";
  if (v === "equipe") return <i aria-hidden className="mx-0.5 h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: cor }} />;
  const Icone = v === "so_eu" ? Lock : Users;
  return <Icone size={tamanho} className="shrink-0" style={{ color: cor }} role="img" aria-label={v === "so_eu" ? "só quem criou vê" : "algumas pessoas veem"} />;
}

const item = (ativo: boolean, alvo = false) => cn(
  "flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-secondary",
  ativo && "bg-[var(--action-tint)] font-semibold text-primary hover:bg-[var(--action-tint)]", alvo && "ring-2 ring-inset ring-primary");

export function TrilhoDoEstudio({ visao, aoMudar, pastas, pessoas, eu, contagem, admin, acoes, aoPedir, aoAbrirAcesso }: {
  visao: VisaoDaTela; aoMudar: (v: VisaoDaTela) => void; pastas: Pasta[]; pessoas: PessoaDoEstudio[]; eu: string | null;
  contagem: ReturnType<typeof contar>; admin: boolean; acoes: AcoesDoEstudio; aoPedir: (p: PedidoDePasta) => void; aoAbrirAcesso: () => void;
}) {
  const [alvo, setAlvo] = useState<string | null>(null);
  const arvore = emArvore(pastas);
  const solta = (chave: string, pasta: string | null) => ({
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes(ARRASTO)) { e.preventDefault(); setAlvo(chave); } },
    onDragLeave: () => setAlvo((a) => (a === chave ? null : a)),
    onDrop: (e: DragEvent) => {
      setAlvo(null);
      const projeto = e.dataTransfer.getData(ARRASTO);
      if (projeto) { e.preventDefault(); void acoes.mudarVideo(projeto, { pasta_id: pasta }); }
    },
  });
  const linha = (tipo: Exclude<VisaoDaTela["tipo"], "pasta">, nome: string, icone: ReactNode, n?: number, extra = {}) => (
    <button type="button" className={item(visao.tipo === tipo, alvo === tipo)} aria-current={visao.tipo === tipo || undefined} onClick={() => aoMudar({ tipo })} {...extra}>
      {icone}<span className="flex-1 truncate">{nome}</span>{n !== undefined && <small className="text-xs font-normal tabular-nums text-muted-foreground">{n}</small>}
    </button>
  );
  return (
    <nav aria-label="Pastas" className="flex w-56 shrink-0 flex-col gap-px overflow-y-auto border-r border-border px-2.5 py-3.5">
      {linha("todos", "Todos", <Clapperboard size={15} />, contagem.todos)}
      {linha("recentes", "Recentes", <Clock size={15} />, contagem.recentes)}
      {linha("sem_pasta", "Sem pasta", <Folder size={15} />, contagem.sem_pasta, solta("sem_pasta", null))}
      <h2 className="px-2.5 pb-1 pt-2.5 text-xs font-normal text-muted-foreground">Pastas</h2>
      {arvore.map(({ pasta, nivel }) => {
        const ativa = visao.tipo === "pasta" && visao.id === pasta.id;
        return (
          <div key={pasta.id} className="flex items-center" style={{ paddingLeft: (nivel - 1) * 16 }}>
            <button type="button" className={item(ativa, alvo === pasta.id)} aria-current={ativa || undefined} title={rotuloDeQuemVe(pasta, pessoas, eu, pastas)}
              onClick={() => aoMudar({ tipo: "pasta", id: pasta.id })} {...solta(pasta.id, pasta.id)}>
              <MarcaDaPasta pasta={pasta} /><span className="flex-1 truncate">{pasta.nome}</span>
              <small className="text-xs font-normal tabular-nums text-muted-foreground">{contagem.porPasta[pasta.id] ?? 0}</small>
            </button>
            <MenuDaPasta pasta={pasta} nivel={nivel} pastas={pastas} arvore={arvore} dono={!!eu && pasta.criado_por === eu} admin={admin}
              quemVe={rotuloDeQuemVe(pasta, pessoas, eu, pastas)} acoes={acoes} aoPedir={aoPedir} />
          </div>
        );
      })}
      <button type="button" className={cn(item(false), "text-muted-foreground")} onClick={() => aoPedir({ tipo: "nova", pai: null })}><FolderPlus size={15} />Nova pasta</button>
      <div className="mt-auto pt-3.5">
        {linha("arquivados", "Arquivados", <Archive size={15} />, contagem.arquivados)}
        {linha("lixeira", "Lixeira", <Trash2 size={15} />)}
        {admin && <button type="button" className={item(false)} onClick={aoAbrirAcesso}><UserCog size={15} />Quem usa o Estúdio</button>}
      </div>
    </nav>
  );
}

function MenuDaPasta({ pasta, nivel, pastas, arvore, dono, admin, quemVe, acoes, aoPedir }: {
  pasta: Pasta; nivel: number; pastas: Pasta[]; arvore: ReturnType<typeof emArvore>; dono: boolean; admin: boolean; quemVe: string;
  acoes: AcoesDoEstudio; aoPedir: (p: PedidoDePasta) => void;
}) {
  const destinos = arvore.filter((x) => x.pasta.id !== pasta.pai_id && podeMoverPara(pastas, pasta.id, x.pasta.id));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Ações da pasta ${pasta.nome}`} className="grid h-7 w-6 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary">
        <EllipsisVertical size={15} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuItem className="gap-2" onSelect={() => aoPedir({ tipo: "renomear", pasta })}><Pencil size={15} />Renomear</DropdownMenuItem>
        {nivel < NIVEIS_DE_PASTA && <DropdownMenuItem className="gap-2" onSelect={() => aoPedir({ tipo: "nova", pai: pasta.id })}><FolderPlus size={15} />Nova subpasta</DropdownMenuItem>}
        {dono && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="gap-2"><FolderInput size={15} />Mover para</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {pasta.pai_id && <DropdownMenuItem onSelect={() => void acoes.mudarPasta(pasta.id, { pai_id: null })}>Fora de qualquer pasta</DropdownMenuItem>}
              {destinos.map((x) => <DropdownMenuItem key={x.pasta.id} style={{ paddingLeft: 8 + (x.nivel - 1) * 12 }} onSelect={() => void acoes.mudarPasta(pasta.id, { pai_id: x.pasta.id })}>{x.pasta.nome}</DropdownMenuItem>)}
              {!pasta.pai_id && !destinos.length && <DropdownMenuItem disabled>Nenhuma pasta cabe esta</DropdownMenuItem>}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuItem className="gap-2" disabled={!dono} onSelect={() => aoPedir({ tipo: "quem_ve", pasta })}><Users size={15} />Quem vê: {quemVe}</DropdownMenuItem>
        <div className="flex gap-1.5 px-2 py-2" role="group" aria-label="Cor da pasta">
          {CORES_DE_PASTA.map((cor) => (
            <button key={cor} type="button" aria-label={`Cor ${cor}`} aria-pressed={pasta.cor === cor} onClick={() => void acoes.mudarPasta(pasta.id, { cor })}
              className="grid h-5 w-5 place-items-center rounded-full text-primary-foreground" style={{ background: cor }}>{pasta.cor === cor && <Check size={12} />}</button>
          ))}
        </div>
        {(dono || (admin && (pasta.visibilidade ?? "equipe") === "equipe")) && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="gap-2 text-destructive" onSelect={() => aoPedir({ tipo: "apagar", pasta })}><Trash2 size={15} />Apagar pasta</DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
