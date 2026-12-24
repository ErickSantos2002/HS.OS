/* Catálogo de presets (03/10, M4): cada pacote com o look de cor sobre o quadro
   atual e a legenda que o vídeo JÁ usa (o preset não troca a legenda). Clicar
   aplica o pacote inteiro (look, transição nas viradas, barra) num passo só.

   Presets da H&S: a equipe salva o vídeo atual como preset (a cor exata, a transição, a barra e os efeitos que combinam).
   Ficam na máquina de vídeo, valem para todos os projetos e a Cora aplica pelo id. */
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { AmostraDeLegenda } from "./CatalogoDeLegendas";
import { confirmar } from "./Confirmar";
import { ESCURO } from "./escuro";
import { ESTILOS_DE_VIDEO, ORDEM_DOS_ESTILOS_DE_VIDEO, type EstiloDeVideo } from "@/lib/video/estilos-de-video";
import { PRESETS } from "@/lib/video/presets";
import { LOOKS, filtroCss, gradeDoEstilo, type Grade } from "@/lib/video/cor";
import { ORDEM_DAS_TRANSICOES, TRANSICOES } from "@/lib/video/transicoes";
import { RECEITAS } from "@/lib/video/efeitos";
import type { Projeto } from "@/lib/video/projeto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type PresetNovo = ReturnType<typeof doVideo> & { nome: string; quando: string };

/** O que o vídeo usa hoje, para começar o preset novo já preenchido. */
function doVideo(projeto: Projeto) {
  const c = projeto.conteudo;
  const imagem: Record<string, unknown> = {};
  for (const m of c.estilo.mudancas) if (m.alcance.tipo === "projeto" && m.propriedades.imagem) Object.assign(imagem, m.propriedades.imagem);
  const contagem = new Map<string, number>();
  for (const p of c.pedacos) if (p.transicao) contagem.set(p.transicao.tipo, (contagem.get(p.transicao.tipo) ?? 0) + 1);
  const transicao = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "corte";
  const efeitos = [...new Set(c.efeitos.map((e) => e.receita).filter((r) => r !== "progresso" && RECEITAS[r]))];
  return { imagem: Object.keys(imagem).length ? imagem : { look: "natural" }, transicao, progresso: c.efeitos.some((e) => e.receita === "progresso"), efeitos };
}

function Cartao({ e, g, emUso, legenda, fundo, onClick, onTirar, nota, largura = 132 }: {
  e: EstiloDeVideo; g?: Grade; emUso: boolean; legenda: string; fundo: string | null; onClick: () => void; onTirar?: () => void; nota?: string; largura?: number;
}) {
  // 16/10: a lixeira era um "botão" (span role=button) dentro do botão do cartão; agora é um botão irmão, por cima do canto
  const cartao = (
    <button className={`estudio-amostra ${emUso ? "is-on" : ""}`} onClick={onClick} title={`${e.descricao}${e.quando ? ` Quando usar: ${e.quando}` : ""}`}>
      <span className="estudio-amostra__tela" style={{ width: largura, height: Math.round(largura * 16 / 9) }}>
        {/* look aproximado na miniatura: brilho/contraste/saturação + a cor das sombras */}
        <span className="estudio-amostra__camada" style={{ backgroundImage: fundo ? `url(${fundo})` : undefined, filter: g ? filtroCss(g) : undefined }} />
        {g && g.sombras.forca > 0 && <span className="estudio-amostra__camada" style={{ background: g.sombras.cor, mixBlendMode: "lighten", opacity: g.sombras.forca * 0.5 }} />}
        <AmostraDeLegenda preset={PRESETS[legenda] ?? PRESETS.moderno} fundo={null} largura={largura} transparente />
        {e.progresso && <span className="estudio-amostra__barra" />}
        {emUso && <em>em uso</em>}
      </span>
      <b>{e.nome}</b>
      <small className="estudio-amostra__nota">{nota ?? `${LOOKS[e.look]?.nome ?? "Cor do vídeo"} · ${TRANSICOES[e.transicao]?.nome}${e.progresso ? " · barra" : ""}`}</small>
    </button>
  );
  if (!onTirar) return cartao;
  return (
    <div className="estudio-amostra-caixa">
      {cartao}
      <button type="button" className="estudio-amostra__tirar" title="Tirar este preset da equipe" aria-label={`Tirar o preset ${e.nome}`} onClick={onTirar}>
        <Trash2 size={11} />
      </button>
    </div>
  );
}

export function CatalogoDeEstilos({ emUso, onEscolher, fundo, legenda, projeto, daEquipe, onSalvar, onTirar }: {
  emUso?: string; onEscolher: (id: string, pacote?: EstiloDeVideo) => void; fundo: string | null; legenda: string;
  projeto: Projeto; daEquipe: EstiloDeVideo[];
  /** devolvem o erro em texto, ou null quando deu certo */
  onSalvar: (p: PresetNovo) => Promise<string | null>; onTirar: (id: string) => Promise<string | null>;
}) {
  const prontos = useMemo(() => ORDEM_DOS_ESTILOS_DE_VIDEO.map((id) => ESTILOS_DE_VIDEO[id]), []);
  const [novo, setNovo] = useState<PresetNovo | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    if (!novo || !novo.nome.trim()) return;
    setSalvando(true);
    const falha = await onSalvar({ ...novo, nome: novo.nome.trim() });
    setSalvando(false); setErro(falha && `Não salvou: ${falha}`);
    if (!falha) setNovo(null);
  }
  async function tirar(p: EstiloDeVideo) {
    if (!(await confirmar({ titulo: `Tirar "${p.nome}" da equipe?`, texto: "Os vídeos que já usam continuam como estão.", acao: "Tirar", perigo: true }))) return;
    const falha = await onTirar(p.id);
    setErro(falha && `Não tirou: ${falha}`);
  }

  return (
    <div className="estudio-presets">
      {novo ? (
        <div className="estudio-biblio__envio">
          <label className="estudio-opt estudio-opt--col"><span>Nome do preset</span>
            <Input className="h-8 text-xs" autoFocus value={novo.nome} placeholder="ex.: Lançamento" onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></label>
          <label className="estudio-opt estudio-opt--col"><span>Quando usar (opcional)</span>
            <Input className="h-8 text-xs" value={novo.quando} placeholder="ex.: anúncio de produto" onChange={(e) => setNovo({ ...novo, quando: e.target.value })} /></label>
          <label className="estudio-opt estudio-opt--col"><span>Transição nas viradas de cena</span>
            <Select value={novo.transicao} onValueChange={(v) => setNovo({ ...novo, transicao: v })}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent className={ESCURO}>{ORDEM_DAS_TRANSICOES.map((t) => <SelectItem key={t} value={t}>{TRANSICOES[t].nome}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <label className="estudio-opt"><span>Barra de progresso</span><Switch checked={novo.progresso} onCheckedChange={(v) => setNovo({ ...novo, progresso: v })} /></label>
          {novo.efeitos.length > 0 && (
            <div className="estudio-opt estudio-opt--col"><span>Efeitos que combinam (toque para tirar)</span>
              <div className="estudio-biblio__filtros">
                {novo.efeitos.map((r) => <button key={r} className="is-on" onClick={() => setNovo({ ...novo, efeitos: novo.efeitos.filter((x) => x !== r) })}>{RECEITAS[r]?.nome ?? r} ×</button>)}
              </div>
            </div>
          )}
          <p className="estudio-dica">A cor vai exatamente como está neste vídeo. A legenda não entra no preset.</p>
          <div className="flex gap-2">
            <Button size="sm" className="h-8" onClick={() => void salvar()} disabled={salvando || !novo.nome.trim()}>{salvando ? "Salvando…" : "Salvar preset da equipe"}</Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => setNovo(null)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" className="h-8 w-full gap-1.5 text-xs" onClick={() => setNovo({ nome: "", quando: "", ...doVideo(projeto) })}>
          <Plus size={13} /> Salvar para a equipe
        </Button>
      )}
      {erro && <p className="estudio-dica" role="alert">{erro}</p>}

      {daEquipe.length > 0 && <div className="estudio-presets__titulo">Presets da equipe</div>}
      {daEquipe.length > 0 && (
        <div className="estudio-amostras">
          {daEquipe.map((p) => (
            <Cartao key={p.id} e={p} g={gradeDoEstilo(p.imagem ?? { look: p.look })} emUso={emUso === p.id} legenda={legenda} fundo={fundo}
              onClick={() => onEscolher(p.id, p)} onTirar={() => void tirar(p)} />
          ))}
        </div>
      )}

      {daEquipe.length > 0 && <div className="estudio-presets__titulo">Prontos</div>}
      <div className="estudio-amostras">
        {prontos.map((e) => (
          <Cartao key={e.id} e={e} g={LOOKS[e.look]?.grade} emUso={emUso === e.id} legenda={legenda} fundo={fundo} onClick={() => onEscolher(e.id)} />
        ))}
      </div>
    </div>
  );
}
