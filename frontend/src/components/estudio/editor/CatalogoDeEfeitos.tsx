/* Catálogo de efeitos do editor (03/10, M2): cada receita animada de verdade,
   com o MESMO desenho do vídeo (lib/video/efeitos.ts), sobre o quadro atual.
   Clicar põe o efeito na agulha; arrastar solta onde quiser na linha do tempo. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";
import { criarCamadaDeEfeitos, dividirPorCamada, ehPro, janelaDoVideo, ORDEM_DAS_RECEITAS, RECEITAS, vaiAtras, zoomDosEfeitos, type Receita } from "@/lib/video/efeitos";
import { MODELOS_DE_MOTION } from "@/lib/video/motion";
import { exemploDaAmostra, PESSOA_DE_EXEMPLO, SALA_DE_EXEMPLO } from "@/lib/video/exemplos-do-catalogo";
import { ANIMACOES_INFO, CATEGORIAS_DAS_ANIMACOES, duracaoDaAnimacao, montarAnimacaoSolta } from "@/lib/video/cenas-prontas";
import { lacoDeAmostra } from "@/lib/video/relogio";

function Amostra({ receita, fundo, pessoa, largura, parametros, duracao }: { receita: Receita; fundo: string | null; pessoa?: string | null; largura: number; parametros?: Record<string, unknown>; duracao?: number }) {
  const raiz = useRef<HTMLDivElement>(null);
  const imagem = useRef<HTMLDivElement>(null);
  const atrasEl = useRef<HTMLDivElement>(null);
  const pessoaEl = useRef<HTMLDivElement>(null);
  // 16/10: efeito que passa atrás da pessoa (órbita, paredes, tela de fundo) desenha a parte de trás por baixo dela.
  // Com o vídeo de fundo tirado, a pessoa é a do quadro; sem, uma sala e uma pessoa de exemplo.
  const atras = !parametros && vaiAtras({ receita: receita.id, parametros: {} });
  const recorte = atras ? (pessoa ?? PESSOA_DE_EXEMPLO) : null;
  const fundoDaAmostra = atras && !pessoa ? SALA_DE_EXEMPLO : fundo;
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const dur = receita.inteira ? 4 : Math.max(0.5, duracao ?? receita.duracao);
    const ciclo = Math.max(2.4, dur + 0.8);
    // 16/10: efeito que precisa de capa, print ou foto ganha imagens de exemplo só na miniatura (antes aparecia vazio)
    const exemplo = parametros ? { parametros: {}, midias: {} } : exemploDaAmostra(receita.id, fundo);
    const efeito = [{ id: "amostra", receita: receita.id, inicio: 0.3, fim: 0.3 + dur, parametros: parametros ?? exemplo.parametros }];
    const ctx = { duracaoVideo: ciclo, inicioJanela: 0, midias: exemplo.midias };
    const lista = receita.inteira ? [{ ...efeito[0], inicio: 0, fim: ciclo }] : efeito;
    const partes = dividirPorCamada(lista, !!recorte && !!atrasEl.current);
    const frente = criarCamadaDeEfeitos(el, partes.frente, largura / 1080, ctx);
    const tras = partes.atras.length && atrasEl.current ? criarCamadaDeEfeitos(atrasEl.current, partes.atras, largura / 1080, ctx) : null;
    const camada = { desenhar: (t: number) => { frente.desenhar(t); tras?.desenhar(t); }, destruir: () => { frente.destruir(); tras?.destruir(); } };
    const inicio = performance.now();
    // fora da tela não anima (10/10): 44 amostras rodando juntas pesavam no app do Mac; com a prévia tocando também não (06/12)
    const quadro = (agora: number) => {
      const t = ((agora - inicio) / 1000) % ciclo;
      camada.desenhar(t);
      const j = janelaDoVideo(efeito, t); // moldura / tela dividida: o quadro vai para a janela
      for (const alvo of [imagem.current, pessoaEl.current]) {
        if (!alvo) continue;
        alvo.style.transformOrigin = j ? "0 0" : "50% 50%";
        alvo.style.transform = j
          ? `translate(${(j.x * 100).toFixed(2)}%,${(j.y * 100).toFixed(2)}%) scale(${j.s.toFixed(3)})`
          : `scale(${zoomDosEfeitos(efeito, t).toFixed(3)})`;
      }
    };
    camada.desenhar(0.3 + dur * 0.6);
    const parar = lacoDeAmostra(el, quadro);
    return () => { parar(); camada.destruir(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- parametros dos modelos são fixos
  }, [receita, largura, duracao, fundo, recorte]);
  return (
    <>
      <div ref={imagem} className="estudio-amostra__camada" style={{ backgroundImage: fundoDaAmostra ? `url(${fundoDaAmostra})` : undefined }} />
      {recorte && <div ref={atrasEl} className="estudio-amostra__camada estudio-amostra__camada--efeito" />}
      {recorte && <div ref={pessoaEl} className="estudio-amostra__camada" style={{ backgroundImage: `url(${recorte})` }} />}
      <div ref={raiz} className="estudio-amostra__camada estudio-amostra__camada--efeito" />
    </>
  );
}

/** Animação do catálogo sozinha no cartão (28/11), deitada como ela é, rodando em volta só quando está na tela. */
export function AmostraDaAnimacao({ chave }: { chave: string }) {
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const caixa = document.createElement("div");
    caixa.style.cssText = "position:absolute;inset:0";
    el.appendChild(caixa);
    const cena = montarAnimacaoSolta(caixa, chave);
    const ciclo = duracaoDaAnimacao(chave) + 0.8;
    const inicio = performance.now();
    cena.desenhar(ciclo * 0.55);
    const parar = lacoDeAmostra(el, (agora) => cena.desenhar(((agora - inicio) / 1000) % ciclo));
    return () => { parar(); cena.destruir(); caixa.remove(); };
  }, [chave]);
  return <div ref={raiz} className="estudio-amostra__camada" style={{ background: "#0A0A0A" }} />;
}

/** Categorias do catálogo (auditoria 10/10: 44 efeitos numa coluna, sem busca). Chave = id da receita ou "motion:<modelo>". */
const CATEGORIAS: { id: string; nome: string; itens: string[] }[] = [
  { id: "gancho", nome: "Gancho e títulos", itens: ["titulo-abertura", "palavra-gigante", "parede-palavras", "parede-manchetes", "letreiro-mascara", "letreiro-espacado"] },
  { id: "texto", nome: "Texto e ideias", itens: ["checklist", "pilha-cartoes", "moldura-cartoes", "icone-desenha"] },
  { id: "numeros", nome: "Números", itens: ["numero", "odometro", "grafico"] },
  { id: "pessoas", nome: "Pessoas", itens: ["nome-cargo", "plaquinhas", "etiqueta-corpo", "cartoes-ligados", "congelar", "adesivo-congelado", "clone", "cartao-agente", "agente-responde", "pergunta"] },
  { id: "telas", nome: "Telas e imagens", itens: ["imagem", "imagem-por-cima", "video", "tela-dividida", "telas-flutuantes", "demo-e-pessoa", "cartao", "moldura", "antes-depois", "tela-de-fundo", "parede-capas", "orbita", "celular-3d", "moldura-rompida"] },
  { id: "ritmo", nome: "Ritmo e destaque", itens: ["zoom-impacto", "zoom-seco", "aproximacao", "flash", "holofote", "apagao", "scanner", "seta", "circulo", "progresso"] },
  { id: "chamadas", nome: "Chamadas", itens: ["cta", "comentario-resposta", "caixa-pergunta"] },
];
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Aba Motion (11/10): só as cenas animadas, separadas em tela cheia e por cima do vídeo, mais as cenas que a Cora
    escreveu neste vídeo (para reaproveitar). Mesmo cartão, amostra, clique e arraste dos efeitos. */
const CATEGORIAS_DO_MOTION: { id: string; nome: string; itens: (chave: string, porCima: boolean) => boolean }[] = [
  { id: "cheia", nome: "Tela cheia", itens: (k, porCima) => k.startsWith("motion:") && !porCima },
  { id: "porcima", nome: "Por cima do vídeo", itens: (k, porCima) => k.startsWith("motion:") && porCima },
  { id: "salvos", nome: "Modelos salvos", itens: (k) => k.startsWith("salvo:") },
  { id: "cora", nome: "Feitas pela Cora", itens: (k) => k.startsWith("cena:") },
];

/** Modelo de motion salvo pela equipe (12/10), lido do motor (modelos-motion.json). */
export interface ModeloSalvo { id: string; nome: string; descricao: string; duracao: number; por_cima: boolean; codigo: string; campos: { chave: string; rotulo: string; tipo: string; valor: string }[] }
export const parametrosDoSalvo = (m: ModeloSalvo): Record<string, unknown> => ({ codigo: m.codigo, campos_motion: m.campos, nome_modelo: m.nome, ...(m.por_cima ? { por_cima: true } : {}) });

export interface CenaDoProjeto { id: string; nome: string; parametros: Record<string, unknown>; duracao: number; porCima: boolean }

export function CatalogoDeEfeitos({ fundo, pessoa, onAdicionar, sugeridos = [], modo = "efeitos", cenasDoProjeto = [], modelosSalvos = [] }: { fundo: string | null; pessoa?: string | null; onAdicionar: (receita: string, parametros?: Record<string, unknown>) => void; sugeridos?: string[];
  modo?: "efeitos" | "motion" | "animacoes"; cenasDoProjeto?: CenaDoProjeto[]; modelosSalvos?: ModeloSalvo[] }) {
  // painel estreito = duas colunas de cartões menores; largo = cartões de 132 px (10/10)
  const raiz = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(132);
  useEffect(() => {
    const el = raiz.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      setLargura(w >= 2 * 136 + 12 ? 132 : Math.max(72, Math.floor((w - 12) / 2) - 4)); // 12 = gap da grade; 4 = borda do cartão
    });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);
  const motion = RECEITAS.motion;
  // a lista fica guardada entre desenhos; o "adicionar" sempre chama a versão de agora (a agulha muda)
  const adicionar = useRef(onAdicionar);
  adicionar.current = onAdicionar;
  // os que combinam com o estilo de vídeo em uso vêm primeiro, com selo
  const itens = useMemo(() => {
    const cenas = Object.values(MODELOS_DE_MOTION).map((m) => ({ chave: `motion:${m.id}`, nome: m.nome, descricao: m.descricao, receita: motion, parametros: { modelo: m.id } as Record<string, unknown>, duracao: m.duracao, selo: m.porCima ? "por cima" : "cena", porCima: !!m.porCima, adicionar: () => adicionar.current("motion", { modelo: m.id }), arrastar: `motion:${m.id}` as string | null }));
    // aba Animações (28/11): as 293 do catálogo, ao lado da moldura; as indicadas primeiro
    if (modo === "animacoes") {
      const q = semAcento(busca.trim());
      return [...ANIMACOES_INFO].sort((a, b) => Number(b.indicada) - Number(a.indicada))
        .filter((a) => (!categoria || a.categoria === categoria) && (!q || semAcento(`${a.nome} ${a.uso} ${a.chave}`).includes(q)))
        .map((a) => ({ chave: `animacao:${a.chave}`, nome: a.nome, descricao: a.uso, receita: RECEITAS["cena-pronta"], parametros: { cena: a.chave } as Record<string, unknown>,
          duracao: duracaoDaAnimacao(a.chave), selo: a.indicada ? "indicada" : null, adicionar: () => adicionar.current("cena-pronta", { cena: a.chave }), arrastar: null as string | null }));
    }
    if (modo === "motion") {
      const daCora = cenasDoProjeto.map((c) => ({ chave: `cena:${c.id}`, nome: c.nome, descricao: "Cena escrita pela Cora neste vídeo. Clique para pôr uma cópia na agulha.", receita: motion, parametros: c.parametros, duracao: c.duracao,
        selo: "da Cora", porCima: c.porCima, adicionar: () => adicionar.current("motion", c.parametros), arrastar: null as string | null }));
      const salvos = modelosSalvos.map((m) => ({ chave: `salvo:${m.id}`, nome: m.nome, descricao: m.descricao || "Modelo salvo pela equipe.", receita: motion, parametros: parametrosDoSalvo(m), duracao: m.duracao,
        selo: "salvo", porCima: m.por_cima, adicionar: () => adicionar.current("motion", parametrosDoSalvo(m)), arrastar: null as string | null }));
      const q = semAcento(busca.trim());
      const cat = categoria ? CATEGORIAS_DO_MOTION.find((c) => c.id === categoria) : null;
      return [...salvos, ...cenas, ...daCora].filter((x) => (!cat || cat.itens(x.chave, x.porCima)) && (!q || semAcento(`${x.nome} ${x.descricao}`).includes(q)));
    }
    // as cenas animadas moram na aba Motion (11/10): aqui só os efeitos comuns
    const todos = [
      ...[...sugeridos, ...ORDEM_DAS_RECEITAS.filter((id) => !sugeridos.includes(id))].map((id) => RECEITAS[id]).filter(Boolean).map((r) => ({ chave: r.id, nome: r.nome, descricao: r.descricao, receita: r, parametros: undefined, duracao: undefined, selo: sugeridos.includes(r.id) ? "combina" : null, novo: ehPro(r), adicionar: () => adicionar.current(r.id), arrastar: r.id })),
    ];
    const q = semAcento(busca.trim());
    const cat = categoria ? CATEGORIAS.find((c) => c.id === categoria) : null;
    // "✦ Pro" (15/10): os recursos da linha Pro
    return todos.filter((x) => (categoria === "pro" ? x.novo : !cat || cat.itens.includes(x.chave)) && (!q || semAcento(`${x.nome} ${x.descricao}`).includes(q)));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sugeridos e as cenas entram pela chave em texto; motion é fixo
  }, [busca, categoria, sugeridos.join(","), modo, cenasDoProjeto.map((c) => c.id).join(","), modelosSalvos.map((m) => m.id + m.nome).join(",")]);
  const temPro = ORDEM_DAS_RECEITAS.some((id) => ehPro(RECEITAS[id]));
  const categorias = modo === "animacoes" ? CATEGORIAS_DAS_ANIMACOES.filter((c) => ANIMACOES_INFO.some((a) => a.categoria === c.id))
    : modo === "motion" ? CATEGORIAS_DO_MOTION.filter((c) => (c.id !== "cora" || cenasDoProjeto.length) && (c.id !== "salvos" || modelosSalvos.length))
    : [...(temPro ? [{ id: "pro", nome: "✦ Pro", itens: [] as string[] }] : []), ...CATEGORIAS];
  return (
    <div ref={raiz} className="estudio-amostras-cat">
      <div className="estudio-amostras-cat__filtros">
        <label className="estudio-amostras-cat__busca">
          <Search size={13} aria-hidden />
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={modo === "motion" ? "Buscar cena" : modo === "animacoes" ? "Buscar animação (ex.: gráfico, lista)" : "Buscar efeito"} aria-label={modo === "motion" ? "Buscar cena" : modo === "animacoes" ? "Buscar animação" : "Buscar efeito"} />
        </label>
        <div className="estudio-amostras-cat__chips" role="group" aria-label="Categorias">
          <button type="button" className={categoria === null ? "is-on" : ""} onClick={() => setCategoria(null)}>Todos</button>
          {categorias.map((c) => <button key={c.id} type="button" className={categoria === c.id ? "is-on" : ""} onClick={() => setCategoria(categoria === c.id ? null : c.id)}>{c.nome}</button>)}
        </div>
      </div>
      {itens.length === 0 && <p className="estudio-dica">{modo === "motion" ? "Nenhuma cena" : modo === "animacoes" ? "Nenhuma animação" : "Nenhum efeito"}{busca ? ` com “${busca}”` : ""}{categoria ? " nesta categoria" : ""}.</p>}
      <div className="estudio-amostras" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${modo === "animacoes" ? Math.max(largura, 200) : largura}px, 1fr))` }}>
        {itens.map((x) => (
          <button key={x.chave} className="estudio-amostra" style={modo === "animacoes" ? { width: "100%" } : undefined} onClick={x.adicionar} title={`${x.descricao} ${x.arrastar ? "Clique para pôr na agulha ou arraste para a linha do tempo." : "Clique para pôr na agulha."}`}
            draggable={!!x.arrastar} onDragStart={(e) => { if (!x.arrastar) return; e.dataTransfer.setData("text/efeito", x.arrastar); e.dataTransfer.effectAllowed = "copy"; }}>
            <span className="estudio-amostra__tela" style={modo === "animacoes" ? { width: "100%", aspectRatio: "16 / 9" } : { width: largura, height: Math.round(largura * 16 / 9) }}>
              {modo === "animacoes" ? <AmostraDaAnimacao chave={String(x.parametros?.cena)} />
                : <Amostra receita={x.receita} fundo={fundo} pessoa={pessoa} largura={largura} parametros={x.parametros} duracao={x.duracao} />}
              {x.selo && <em className="estudio-amostra__selo">{x.selo}</em>}
              {"novo" in x && x.novo && <em className="estudio-amostra__pro">✦ Pro</em>}
              <em className="estudio-amostra__mais" aria-hidden><Plus size={11} /></em>
            </span>
            <b>{x.nome}</b>
          </button>
        ))}
      </div>
    </div>
  );
}
