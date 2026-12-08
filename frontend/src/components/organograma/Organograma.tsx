/*
 * Organograma da HS (item 4.5 do cartão 2880). Visual do DN.OS
 * (OrganogramaDesenhado, 20/11): folha sempre clara — é a peça que se mostra
 * e se baixa —, topo em cima, uma coluna por departamento. A montagem vem
 * pronta de `GET /times/organograma` (departamento de cada pessoa + dono de
 * cada Guardi); ninguém cadastra nada.
 */
import { useRef, useState } from "react";
import { Bot, Download, Loader2, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fotoDireta } from "@/lib/foto-direta";
import logoClaro from "@/assets/hs-os-logo.png";

export interface CartaoGuardi { id: string; nome: string; foto: string | null }
export interface CartaoPessoa { id: string; nome: string; cargo: string | null; foto: string | null; guardi: CartaoGuardi | null }
export interface DadosDoOrganograma {
  topo: CartaoPessoa[];
  colunas: { nome: string; pessoas: CartaoPessoa[] }[];
  especialistas: (CartaoGuardi & { funcao: string | null })[];
  humanos: number;
  agentes: number;
}

const AZUL = "#2747D9";
const IA = "#B3261E";
const LINHA = "#B9C3EE";

/** "COMERCIAL-VENDAS" → "Comercial-Vendas"; siglas curtas (TI, RH) ficam. */
export function nomeDoDepartamento(d: string): string {
  return d.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep, l) => sep + l.toUpperCase())
    .replace(/\b(Ti|Rh|Sdr)\b/g, (s) => s.toUpperCase());
}

function Foto({ url, ia, tamanho }: { url: string | null; ia?: boolean; tamanho: number }) {
  const [quebrou, setQuebrou] = useState(false);
  const src = fotoDireta(url);
  const estilo = { width: tamanho, height: tamanho, borderRadius: ia ? 8 : 999 };
  if (!src || quebrou) {
    return (
      <span className="flex shrink-0 items-center justify-center" style={{ ...estilo, background: ia ? "#F6DCD7" : "#E4E8FB" }}>
        {ia ? <Bot style={{ width: tamanho / 2, height: tamanho / 2, color: IA }} /> : <User style={{ width: tamanho / 2, height: tamanho / 2, color: AZUL }} />}
      </span>
    );
  }
  return <img src={src} alt="" crossOrigin="anonymous" onError={() => setQuebrou(true)} className="shrink-0 object-cover" style={estilo} />;
}

function Pessoa({ p, grande = false }: { p: CartaoPessoa; grande?: boolean }) {
  return (
    <div className="rounded-xl border" style={{ background: "#FFFFFF", borderColor: "#E2DFD5", padding: grande ? "14px 18px" : "10px 12px" }}>
      <div className="flex items-center gap-3">
        <Foto url={p.foto} tamanho={grande ? 44 : 32} />
        <span className="flex min-w-0 flex-col">
          <span className="line-clamp-2 font-bold leading-tight" style={{ color: "#141414", fontSize: grande ? 18 : 13 }}>{p.nome}</span>
          {p.cargo && <span className="line-clamp-2 leading-tight" style={{ color: "#5B5B5B", fontSize: 11 }}>{p.cargo}</span>}
        </span>
      </div>
      {p.guardi && (
        <div className="mt-2 flex items-center gap-2 rounded-lg px-2 py-1" style={{ background: "#FBEDEA" }}>
          <Foto url={p.guardi.foto} ia tamanho={18} />
          <span className="truncate" style={{ color: IA, fontSize: 11 }}>{p.guardi.nome}</span>
        </div>
      )}
    </div>
  );
}

export default function Organograma({ dados }: { dados: DadosDoOrganograma }) {
  const folha = useRef<HTMLDivElement>(null);
  const [baixando, setBaixando] = useState(false);
  const colunas = [...dados.colunas];
  // Grade de 6 por fileira (12 departamentos + especialistas = 3 fileiras):
  // numa fileira só a folha ficava com 2.300 px e cortava os nomes.
  const POR_FILEIRA = 6;

  const baixar = async () => {
    if (!folha.current) return;
    setBaixando(true);
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(folha.current, { pixelRatio: 2, backgroundColor: "#FAF9F5" });
      const a = document.createElement("a");
      a.href = url;
      a.download = "organograma-hs.png";
      a.click();
    } catch (e) {
      toast.error("Não consegui gerar a imagem", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBaixando(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={() => void baixar()} disabled={baixando}>
          {baixando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />} Baixar imagem
        </Button>
      </div>
      <div className="w-fit max-w-full overflow-x-auto rounded-2xl border border-border">
        <div ref={folha} className="space-y-6 p-6 sm:p-8" style={{ background: "#FAF9F5", color: "#141414", width: 1360 }}>
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em]" style={{ color: AZUL }}>Organograma</p>
              <h3 className="text-2xl font-bold tracking-tight sm:text-3xl">Pessoas e agentes, <span style={{ color: AZUL }}>operando como um só time.</span></h3>
            </div>
            <img src={logoClaro} alt="HS.OS" className="h-8 w-auto max-w-[160px] object-contain" />
          </div>

          {dados.topo.length > 0 && (
            <div className="flex flex-wrap justify-center gap-4">
              {dados.topo.map((p) => <div key={p.id} className="w-full max-w-[300px]"><Pessoa p={p} grande /></div>)}
            </div>
          )}

          <div>
            {dados.topo.length > 0 && <div className="mx-auto h-6 w-0 border-l-[1.5px]" style={{ borderColor: LINHA }} />}
            <div className="grid gap-3 border-t-[1.5px] pt-4" style={{ borderColor: LINHA, gridTemplateColumns: `repeat(${POR_FILEIRA}, minmax(0, 1fr))` }}>
              {colunas.map((c) => (
                <div key={c.nome} className="flex min-w-0 flex-col gap-2 rounded-2xl p-2.5" style={{ background: "#F1EFE8" }}>
                  <p className="px-1 font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: "#6B6B6B" }}>
                    {nomeDoDepartamento(c.nome)} · {c.pessoas.length}
                  </p>
                  {c.pessoas.map((p) => <Pessoa key={p.id} p={p} />)}
                </div>
              ))}
              {dados.especialistas.length > 0 && (
                <div className="flex min-w-0 flex-col gap-2 rounded-2xl p-2.5" style={{ background: "#F7E4E0" }}>
                  <p className="px-1 font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: IA }}>Especialistas IA · {dados.especialistas.length}</p>
                  {dados.especialistas.map((e) => (
                    <div key={e.id} className="flex items-center gap-3 rounded-xl border px-3 py-2.5" style={{ background: "#FBEDEA", borderColor: "#EFC9C1" }}>
                      <Foto url={e.foto} ia tamanho={32} />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-bold" style={{ color: "#141414", fontSize: 14 }}>{e.nome}</span>
                        {e.funcao && <span className="line-clamp-2" style={{ color: IA, fontSize: 11 }}>{e.funcao}</span>}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-4" style={{ borderColor: "#E2DFD5" }}>
            <p className="max-w-xl text-sm" style={{ color: "#3A3A3A" }}>
              Cada pessoa tem um <strong>Guardi</strong>, o seu agente pessoal; os <strong>especialistas</strong> servem a empresa toda.
            </p>
            <div className="flex items-end gap-8">
              <span className="flex flex-col items-center"><span className="text-4xl font-bold" style={{ color: AZUL }}>{dados.humanos}</span><span className="font-mono text-[10px] uppercase tracking-[0.16em]" style={{ color: "#5B5B5B" }}>Pessoas</span></span>
              <span className="flex flex-col items-center"><span className="text-4xl font-bold" style={{ color: IA }}>{dados.agentes}</span><span className="font-mono text-[10px] uppercase tracking-[0.16em]" style={{ color: "#5B5B5B" }}>Agentes IA</span></span>
            </div>
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Montado sozinho a partir do departamento de cada pessoa (em Usuários) e do Guardi de cada uma.</p>
    </div>
  );
}
