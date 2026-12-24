/* Catálogo de legendas do editor (03/10): cada estilo animado de verdade, com
   o MESMO desenho que vai para o vídeo (lib/video/legenda.ts), sobre o quadro
   atual do vídeo. Clicar troca o estilo do projeto (uma operação, com desfazer). */
import { useEffect, useMemo, useRef } from "react";
import { criarCamadaDeLegenda, montarBlocos } from "@/lib/video/legenda";
import type { PalavraNoTempo } from "@/lib/video/linha-do-tempo";
import { ORDEM_DOS_PRESETS, PRESETS, type Preset } from "@/lib/video/presets";
import { lacoDeAmostra } from "@/lib/video/relogio";

const FRASE = ["Segurança", "se", "faz", "todo", "dia,", "com", "o", "time", "inteiro."];
const CHAVE = new Set([3, 4]);
const PASSO = 0.36, CICLO = 4.4;
const PALAVRAS: PalavraNoTempo[] = FRASE.map((texto, i) => ({
  midia: "exemplo", de_midia: i * PASSO, ate_midia: i * PASSO + PASSO * 0.9, inicio: 0.3 + i * PASSO, fim: 0.3 + i * PASSO + PASSO * 0.9,
  texto, pedaco: "p", corrigida: false, destaque: CHAVE.has(i),
}));

export function AmostraDeLegenda({ preset, fundo, largura, transparente }: { preset: Preset; fundo: string | null; largura: number; transparente?: boolean }) {
  const raiz = useRef<HTMLDivElement>(null);
  const blocos = useMemo(() => montarBlocos(PALAVRAS, preset.legenda.palavras_por_bloco), [preset]);
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    el.textContent = "";
    // prévia ampliada: numa miniatura, o tamanho real da legenda não dá para ler
    const camada = criarCamadaDeLegenda(el, blocos, { ...preset.legenda, largura: 600 }, (largura / 1080) * 1.6);
    const inicio = performance.now();
    camada.desenhar(1.6);
    // fora da tela ou com a prévia tocando, fica parada (06/12)
    return lacoDeAmostra(el, (agora) => camada.desenhar(((agora - inicio) / 1000) % CICLO));
  }, [blocos, preset, largura]);
  return <div ref={raiz} className={`estudio-amostra__camada ${fundo === null && transparente ? "estudio-amostra__camada--efeito" : ""}`} style={{ backgroundImage: fundo ? `url(${fundo})` : undefined }} />;
}

export function CatalogoDeLegendas({ emUso, onEscolher, fundo }: { emUso: string; onEscolher: (id: string) => void; fundo: string | null }) {
  const largura = 132;
  return (
    <div className="estudio-amostras">
      {ORDEM_DOS_PRESETS.map((id) => PRESETS[id]).filter(Boolean).map((p) => (
        <button key={p.id} className={`estudio-amostra ${emUso === p.id ? "is-on" : ""}`} onClick={() => emUso !== p.id && onEscolher(p.id)} title={p.descricao}>
          <span className="estudio-amostra__tela" style={{ width: largura, height: Math.round(largura * 16 / 9) }}>
            <AmostraDeLegenda preset={p} fundo={fundo} largura={largura} />
            {emUso === p.id && <em>em uso</em>}
            {p.proDesde && <em className="estudio-amostra__pro">✦ Pro</em>}
          </span>
          <b>{p.nome}</b>
        </button>
      ))}
    </div>
  );
}
