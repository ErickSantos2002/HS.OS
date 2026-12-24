/* Estilos de edição (07/10): item próprio no menu do editor. O jeito de editar inteiro (legenda, cor, zooms,
   cenas, sons) num clique; "Livre" tira o que o estilo pôs e deixa cada peça na mão de quem edita. Os presets
   (cor, transição e barra) continuam no item Presets, para o ajuste fino.
   16/10 ("não fica muito claro o que é essa parte e como usá-la"): aviso do que acontece,
   "em uso" no alto, filtro por objetivo, cada estilo dizendo para que serve e como o vídeo fica, e o botão
   Experimentar — aplica de verdade e a barra em cima da prévia deixa manter ou desfazer. */
import { useState } from "react";
import { AmostraDeLegenda } from "./CatalogoDeLegendas";
import { ESTILOS_DE_EDICAO, ORDEM_DOS_ESTILOS_DE_EDICAO, type EstiloDeEdicao } from "@/lib/video/estilos-de-edicao";
import { PRESETS } from "@/lib/video/presets";
import { filtroCss, LOOKS, type Grade } from "@/lib/video/cor";

/** Miniatura: a cor e a legenda do estilo sobre o quadro atual. No original vem do catálogo de Presets (entrega 4). */
function Cartao({ nome, descricao, progresso, g, emUso, legenda, fundo, onClick }: {
  nome: string; descricao: string; progresso?: boolean; g?: Grade; emUso: boolean; legenda: string; fundo: string | null; onClick: () => void;
}) {
  const largura = 96;
  return (
    <button type="button" className={`estudio-amostra ${emUso ? "is-on" : ""}`} onClick={onClick} title={descricao} aria-label={`Usar ${nome}`}>
      <span className="estudio-amostra__tela" style={{ width: largura, height: Math.round(largura * 16 / 9) }}>
        <span className="estudio-amostra__camada" style={{ backgroundImage: fundo ? `url(${fundo})` : undefined, filter: g ? filtroCss(g) : undefined }} />
        {g && g.sombras.forca > 0 && <span className="estudio-amostra__camada" style={{ background: g.sombras.cor, mixBlendMode: "lighten", opacity: g.sombras.forca * 0.5 }} />}
        <AmostraDeLegenda preset={PRESETS[legenda] ?? PRESETS.moderno} fundo={null} largura={largura} transparente />
        {progresso && <span className="estudio-amostra__barra" />}
        {emUso && <em>em uso</em>}
      </span>
    </button>
  );
}

const GRUPOS: { id: string; nome: string; estilos: string[] }[] = [
  { id: "calmo", nome: "Calmo", estilos: ["abajur", "filme-antigo", "documentario", "plano-parado"] },
  { id: "didatico", nome: "Didático", estilos: ["aula", "lista-na-fala", "marcador", "voce-embaixo"] },
  { id: "energia", nome: "Com energia", estilos: ["zoom-a-cada-ideia", "blocos-de-cor", "agressivo", "viral"] },
];

/** Como o vídeo fica com o estilo, numa frase ("legenda Cinema, cor cinema quente, sem zoom e sem efeito sonoro"). */
function comoFica(e: EstiloDeEdicao): string {
  const partes = [
    `legenda ${PRESETS[e.legenda]?.nome ?? e.legenda}`,
    `cor ${(LOOKS[e.look]?.nome ?? e.look).toLowerCase()}`,
    e.zoom ? (e.zoom.a_cada <= 3 ? `zoom a cada ${e.zoom.a_cada} s` : `zoom leve a cada ~${e.zoom.a_cada} s`) : e.enquadramento_alternado ? "" : "sem zoom",
    e.cenas.capa ? "capa de episódio" : e.cenas.topicos ? "título em cada parte" : e.cenas.abertura ? "abertura cromada" : "",
    e.enquadramento_alternado ? "enquadramento alternado" : "",
    e.aproximacao ? "aproximação lenta" : "",
    e.tarjas ? "tarjas de cinema" : "",
    e.cenas.chamada ? "\"comente\" no fim" : "",
    e.sons ? "efeitos sonoros" : "sem efeito sonoro",
    e.progresso ? "barra de progresso" : "",
  ].filter(Boolean);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : partes[0] ?? "";
}

export function CatalogoDeEdicao({ emUso, fundo, onAplicar, onExperimentar, experimentando }: {
  emUso?: string; fundo: string | null; onAplicar: (id: string) => Promise<void>;
  /** aplica o estilo como experiência (a barra em cima da prévia deixa manter ou desfazer) */
  onExperimentar?: (id: string) => Promise<void>;
  experimentando?: string | null;
}) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [grupo, setGrupo] = useState<string | null>(null);
  async function usar(id: string) {
    if (ocupado) return;
    setOcupado(id);
    try { await (id !== "livre" && onExperimentar ? onExperimentar(id) : onAplicar(id)); } finally { setOcupado(null); }
  }
  const visiveis = grupo ? GRUPOS.find((g) => g.id === grupo)?.estilos ?? [] : ORDEM_DOS_ESTILOS_DE_EDICAO;
  const nomeEmUso = emUso ? ESTILOS_DE_EDICAO[emUso]?.nome ?? emUso : null;
  return (
    <div className="estudio-edicoes">
      <p className="estudio-edicoes__aviso">
        Escolha um jeito e o Estúdio <b>refaz o vídeo inteiro</b> nesse estilo: legenda, cor, zoom, títulos e sons. Experimente à vontade: dá para manter ou desfazer, e depois tudo continua editável peça por peça.
      </p>
      <div className="estudio-edicoes__emuso">
        <span>Em uso</span>
        <b>{experimentando ? `${ESTILOS_DE_EDICAO[experimentando]?.nome ?? experimentando} (experimentando)` : nomeEmUso ?? "Livre · você escolhe cada peça"}</b>
      </div>
      <div className="estudio-edicoes__filtros" role="group" aria-label="Filtrar estilos por objetivo">
        <button type="button" className={!grupo ? "is-on" : ""} onClick={() => setGrupo(null)}>Todos</button>
        {GRUPOS.map((g) => <button key={g.id} type="button" className={grupo === g.id ? "is-on" : ""} onClick={() => setGrupo(g.id)}>{g.nome}</button>)}
      </div>
      {visiveis.map((id) => {
        const e = ESTILOS_DE_EDICAO[id];
        if (!e) return null;
        const ativo = (experimentando ?? emUso) === id;
        return (
          <div key={id} className={`estudio-edicao ${ativo ? "is-on" : ""}`}>
            <Cartao nome={e.nome} descricao={e.descricao} progresso={e.progresso} g={LOOKS[e.look]?.grade} emUso={ativo} legenda={e.legenda} fundo={fundo} onClick={() => void usar(id)} />
            <div className="estudio-edicao__txt">
              <b>{e.nome}{e.proDesde && <em className="estudio-edicao__pro">✦ Pro</em>}</b>
              <small className="estudio-edicao__para">Para: {e.quando.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}.</small>
              <small>Fica assim: {comoFica(e)}.</small>
              <button className="estudio-edicao__usar" disabled={!!ocupado} onClick={() => void usar(id)}>
                {ocupado === id ? "Aplicando…" : ativo ? (experimentando === id ? "Experimentando" : "Em uso · aplicar de novo") : onExperimentar ? "Experimentar no vídeo" : "Usar este estilo"}
              </button>
            </div>
          </div>
        );
      })}
      <div className={`estudio-edicao estudio-edicao--livre ${!emUso && !experimentando ? "is-on" : ""}`}>
        <div className="estudio-edicao__txt">
          <b>Livre</b>
          <small>Sem estilo: você (ou a Cora) escolhe cada peça — legenda, presets, efeitos e sons.</small>
          {emUso && !experimentando && (
            <button className="estudio-edicao__usar" disabled={!!ocupado} onClick={() => void usar("livre")}>
              {ocupado === "livre" ? "Tirando…" : "Voltar ao livre (tira o que o estilo pôs)"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
