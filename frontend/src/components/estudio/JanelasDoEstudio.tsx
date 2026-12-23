/** As janelas pequenas do Estúdio: confirmar, nome, quem vê a pasta, exportar e quem usa. */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import type { Pasta, PessoaDoEstudio, QuemVe } from "@/lib/estudio-projetos";
import type { Qualidade } from "@/lib/video/exportar";
import { cn } from "@/lib/utils";

function Janela({ aberta, titulo, texto, aoFechar, aoEnviar, botao, perigo, pode = true, children }: {
  aberta: boolean; titulo: string; texto?: string; aoFechar: () => void; botao: string; perigo?: boolean; pode?: boolean; children?: ReactNode;
  /** devolve se deu certo: a janela só fecha com `true` */
  aoEnviar: () => Promise<boolean>;
}) {
  const [indo, setIndo] = useState(false);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!pode || indo) return;
    setIndo(true);
    const deu = await aoEnviar().catch(() => false);
    setIndo(false);
    if (deu) aoFechar();
  };
  return (
    <Dialog open={aberta} onOpenChange={(v) => { if (!v) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <form className="grid gap-4" onSubmit={(e) => void enviar(e)}>
          <DialogHeader><DialogTitle>{titulo}</DialogTitle><DialogDescription className={texto ? undefined : "sr-only"}>{texto ?? titulo}</DialogDescription></DialogHeader>
          {children}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={aoFechar}>Cancelar</Button>
            <Button type="submit" variant={perigo ? "destructive" : "default"} disabled={!pode || indo}>{botao}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Confirmar({ aoConfirmar, ...resto }: { aberta: boolean; titulo: string; texto: string; botao: string; aoFechar: () => void; aoConfirmar: () => Promise<boolean> }) {
  return <Janela {...resto} perigo aoEnviar={aoConfirmar} />;
}

export function JanelaDeNome({ titulo, inicial, aoFechar, aoSalvar }: { titulo: string; inicial: string; aoFechar: () => void; aoSalvar: (nome: string) => Promise<boolean> }) {
  const [nome, setNome] = useState(inicial);
  return (
    <Janela aberta titulo={titulo} botao="Salvar" pode={!!nome.trim()} aoFechar={aoFechar} aoEnviar={() => aoSalvar(nome.trim())}>
      <label className="grid gap-1.5 text-sm font-medium">Nome<Input value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} /></label>
    </Janela>
  );
}

/** Pasta nova (com nome) ou quem vê uma que já existe (sem nome). */
export function JanelaDaPasta({ pasta, naPasta, pessoas, eu, aoFechar, aoSalvar }: {
  pasta: Pasta | null; naPasta?: string; pessoas: PessoaDoEstudio[]; eu: string | null; aoFechar: () => void;
  aoSalvar: (m: { nome?: string; visibilidade: QuemVe; pessoas: string[] }) => Promise<boolean>;
}) {
  const [nome, setNome] = useState("");
  const [quem, setQuem] = useState<QuemVe>(pasta?.visibilidade ?? "equipe");
  const [marcadas, setMarcadas] = useState<string[]>(pasta?.pessoas ?? []);
  const pode = (!!pasta || !!nome.trim()) && (quem !== "pessoas" || marcadas.length > 0);
  return (
    <Janela aberta titulo={pasta ? `Quem vê "${pasta.nome}"` : naPasta ? `Nova pasta em ${naPasta}` : "Nova pasta"} texto={pasta ? "Vale para os vídeos dela também." : undefined}
      botao={pasta ? "Salvar" : "Criar pasta"} pode={pode} aoFechar={aoFechar}
      aoEnviar={() => aoSalvar({ ...(pasta ? {} : { nome: nome.trim() }), visibilidade: quem, pessoas: quem === "pessoas" ? marcadas : [] })}>
      {!pasta && <label className="grid gap-1.5 text-sm font-medium">Nome<Input value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Campanha de verão" /></label>}
      <label className="grid gap-1.5 text-sm font-medium">Quem vê
        <select value={quem} onChange={(e) => setQuem(e.target.value as QuemVe)} className="h-10 rounded-lg border border-border bg-card px-3 text-sm font-normal">
          <option value="equipe">Todos do Estúdio</option><option value="pessoas">Algumas pessoas</option><option value="so_eu">Só eu (nem o administrador vê)</option>
        </select>
      </label>
      {quem === "pessoas" && <Pessoas lista={pessoas.filter((p) => p.id !== eu)} marcadas={marcadas} aoMudar={setMarcadas} />}
    </Janela>
  );
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function Pessoas({ lista, marcadas, aoMudar, fixas = [] }: { lista: PessoaDoEstudio[]; marcadas: string[]; aoMudar: (ids: string[]) => void; fixas?: string[] }) {
  const [busca, setBusca] = useState("");
  return (
    <div className="grid gap-2">
      <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pessoa" aria-label="Buscar pessoa" />
      <div className="max-h-64 overflow-y-auto">
        {lista.filter((p) => semAcento(p.nome).includes(semAcento(busca.trim()))).map((p) => (
          <label key={p.id} className="flex items-center gap-3 border-t border-border py-2 text-sm first:border-t-0">
            <input type="checkbox" className="h-4 w-4 accent-[var(--action)]" disabled={fixas.includes(p.id)} checked={fixas.includes(p.id) || marcadas.includes(p.id)}
              onChange={(e) => aoMudar(e.target.checked ? [...marcadas, p.id] : marcadas.filter((x) => x !== p.id))} />
            {p.nome}{fixas.includes(p.id) && <small className="ml-auto text-xs text-muted-foreground">administrador</small>}
          </label>
        ))}
        {!lista.length && <p className="py-2 text-sm text-muted-foreground">Ninguém mais usa o Estúdio ainda.</p>}
      </div>
    </div>
  );
}

export function JanelaDeExportar({ nomeInicial, aoFechar, aoExportar }: { nomeInicial: string; aoFechar: () => void; aoExportar: (nome: string, q: Qualidade) => Promise<boolean> }) {
  const [nome, setNome] = useState(nomeInicial);
  const [qualidade, setQualidade] = useState<Qualidade>("alta");
  const opcao = (q: Qualidade, titulo: string, texto: string) => (
    <button type="button" role="radio" aria-checked={qualidade === q} onClick={() => setQualidade(q)}
      className={cn("flex-1 rounded-lg border border-border px-3 py-2 text-left text-sm", qualidade === q && "border-primary bg-[var(--action-tint)]")}>
      <b className="block font-semibold">{titulo}</b><small className="text-xs text-muted-foreground">{texto}</small>
    </button>
  );
  return (
    <Janela aberta titulo="Exportar vídeo" texto="Você recebe um aviso quando ficar pronto." botao="Exportar" pode={!!nome.trim()} aoFechar={aoFechar} aoEnviar={() => aoExportar(nome.trim(), qualidade)}>
      <label className="grid gap-1.5 text-sm font-medium">Nome do arquivo<Input value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} /></label>
      <div role="radiogroup" aria-label="Qualidade" className="flex gap-2">{opcao("alta", "Alta", "1080p, para publicar")}{opcao("leve", "Leve", "720p, para WhatsApp")}</div>
    </Janela>
  );
}

export function QuemUsaOEstudio({ aoFechar }: { aoFechar: () => void }) {
  const qc = useQueryClient();
  const { data, isError } = useQuery({
    queryKey: ["estudio-quem-usa"], retry: false, staleTime: 0, gcTime: 0,
    queryFn: () => api<{ pessoas: (PessoaDoEstudio & { usa: boolean; admin: boolean })[] }>("/estudio/pessoas?todas=true"),
  });
  const [marcadas, setMarcadas] = useState<string[] | null>(null);
  useEffect(() => { if (data) setMarcadas((m) => m ?? data.pessoas.filter((p) => p.usa && !p.admin).map((p) => p.id)); }, [data]);
  const salvar = async () => {
    try {
      await api("/estudio/acesso", { method: "PUT", body: { usuarios: marcadas } });
      toast.success("Lista atualizada");
      void qc.invalidateQueries({ queryKey: ["estudio"] });
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não consegui salvar a lista."); return false; }
  };
  return (
    <Janela aberta titulo="Quem usa o Estúdio" texto="Quem está marcado vê o Estúdio e conversa com a Cora. Só administradores mudam esta lista." botao="Salvar" pode={!!marcadas} aoFechar={aoFechar} aoEnviar={salvar}>
      {/* sem a lista na tela não há o que salvar: gravar vazio tiraria todo mundo */}
      {data && marcadas ? <Pessoas lista={data.pessoas} marcadas={marcadas} aoMudar={setMarcadas} fixas={data.pessoas.filter((p) => p.admin).map((p) => p.id)} />
        : <p className="text-sm text-muted-foreground">{isError ? "Não consegui carregar a lista." : "Carregando…"}</p>}
    </Janela>
  );
}
