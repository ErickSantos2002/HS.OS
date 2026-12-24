/* Linha do tempo do editor (02/10): faixas Notas, Efeitos, Texto, Apoio, Vídeo,
   Voz e Música. Arrastar apoio = operação "mover"; arrastar a ponta de um
   pedaço = "aparar"; clicar na faixa de notas = nova nota. Tudo passa pelas
   operações do projeto (as mesmas da Cora). */
import { confirmar } from "./Confirmar";
import { blocosDoProjeto } from "@/lib/video/blocos-da-legenda";
import { useEffect, useMemo, useRef, useState } from "react";
import { midiaEm, velocidadeDe, type LinhaDoTempo } from "@/lib/video/linha-do-tempo";
import { relogioDaPrevia } from "@/lib/video/relogio";
import type { Projeto } from "@/lib/video/projeto";
import type { Operacao } from "@/lib/video/operacoes";
import { montarBlocos } from "@/lib/video/legenda";
import { presetEfetivo } from "@/lib/video/presets";
import type { Selecao } from "@/hooks/use-projeto-de-video";
import { Button } from "@/components/ui/button";
import { Scissors, Volume2, VolumeX } from "lucide-react";
import { camadasDosEfeitos, RECEITAS } from "@/lib/video/efeitos";
import { TRANSICOES } from "@/lib/video/transicoes";
import { nomeDoAutor } from "@/lib/estudio-autor";
import { caminhoDaOnda, usePicos } from "@/lib/video/picos";
import { usePassoAoDesenhar } from "@/lib/video/abertura";
import { useTiras, type Tira } from "@/lib/video/quadros";

interface Props {
  projeto: Projeto;
  linha: LinhaDoTempo;
  tempo: number;
  /** tocando, `tempo` fica parado (a página só recebe ao pausar): as tesouras perguntam o tempo da agulha na hora */
  tocando?: boolean;
  onTempo: (t: number) => void;
  selecao: Selecao;
  onSelecionar: (s: Selecao) => void;
  fazer: (op: Operacao) => string | null | undefined;
  fazerVarias?: (ops: Operacao[]) => void;
  pxPorSegundo: number;
  autor: string;
  ultimoDoAgente?: { id: string; autor: string }; // o item que um agente ou um Claude mexeu por último (cursor)
  vozMuda: boolean;
  onSilenciarVoz: () => void;
  onSilenciarMusica: () => void;
  /** endereço de cada arquivo na prévia (a onda do som usa o mesmo áudio da prévia) */
  urlDaMidia?: (arquivo: string) => string | undefined;
  /** motor de vídeo (tira de quadros da faixa Vídeo) */
  servico?: string;
  /** algo sendo arrastado para a linha do tempo: mostra a camada nova para soltar */
  soltando?: boolean;
  /** ímã: ao arrastar, as bordas grudam na agulha, nos cortes e nas pontas dos outros blocos */
  ima?: boolean;
  /** zoom pelo trackpad (pinça) ou ⌘ + rolagem, centrado no mouse */
  onPx?: (px: number) => void;
  /** efeitos atrás da pessoa cujo fundo ainda não foi tirado (15/10): selo no bloco; "andando" = recortando, com % */
  fundoPendente?: Record<string, { andando: boolean; pct?: number }>;
}

/** Imagens do trecho [de, ...] do arquivo, lado a lado no tamanho da faixa (como o CapCut). */
function Quadros({ tira, de, largura, altura, pxPorSegundo, velocidade = 1 }: { tira: Tira; de: number; largura: number; altura: number; pxPorSegundo: number; velocidade?: number }) {
  const w = (tira.largura * altura) / tira.altura;
  const n = Math.min(400, Math.ceil(largura / w));
  return (
    <span className="estudio-clip__quadros" aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const t = de + ((i * w + w / 2) / pxPorSegundo) * velocidade; // fala acelerada: a faixa cobre mais mídia
        const k = Math.max(0, Math.min(tira.quadros - 1, Math.floor(t / tira.passo)));
        return <i key={i} style={{ width: w, backgroundImage: `url(${tira.url})`, backgroundSize: `${tira.quadros * w}px ${altura}px`, backgroundPosition: `${-k * w}px 0` }} />;
      })}
    </span>
  );
}

/** Onda do som num trecho do áudio. */
function Onda({ picos, de, ate, largura, altura, className }: { picos: Float32Array; de: number; ate: number; largura: number; altura: number; className?: string }) {
  if (largura < 2) return null;
  return (
    <svg className={className} width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} preserveAspectRatio="none" aria-hidden>
      <path d={caminhoDaOnda(picos, de, ate, largura, altura)} />
    </svg>
  );
}

/** Etiqueta em cima do item que o agente (ou o Claude de alguém) mexeu por último. */
function CursorDoAgente({ autor }: { autor: string }) {
  return <i className="estudio-cursor-cora">{nomeDoAutor(autor)}</i>;
}

const FAIXAS = ["Notas", "Efeitos", "Texto", "Apoio", "Vídeo", "Voz", "Narração", "Música"] as const;
const LARGURA_NOME = 112;
type Faixa = (typeof FAIXAS)[number];
// alturas das faixas (04/10: mais altas, como no CapCut — vídeo com quadros, som com a onda).
// A pessoa ajusta cada uma arrastando a borda de baixo do nome; fica guardado neste navegador.
const ALTURAS_PADRAO: Record<Faixa, number> = { Notas: 34, Efeitos: 30, Texto: 34, Apoio: 34, Vídeo: 56, Voz: 46, Narração: 40, Música: 46 };
const CHAVE_DAS_ALTURAS = "estudio-alturas-das-faixas";
function alturasGuardadas(): Record<Faixa, number> {
  try { return { ...ALTURAS_PADRAO, ...JSON.parse(localStorage.getItem(CHAVE_DAS_ALTURAS) ?? "{}") }; } catch { return { ...ALTURAS_PADRAO }; }
}

type Arrasto = ArrastoBase & { ima?: number }; // ima: o tempo onde a borda grudou (linha amarela)
type ArrastoBase =
  | { tipo: "apoio" | "som"; id: string; x0: number; inicio0: number; dx: number }
  // pontas da narração: puxar corta o começo ou o fim do áudio
  | { tipo: "som-ponta"; id: string; lado: "de" | "ate"; x0: number; dx: number }
  // efeito: arrastar para os lados muda o tempo; para cima/baixo, a camada
  | { tipo: "efeito"; id: string; x0: number; inicio0: number; dx: number; y0: number; dy: number; camada0: number }
  | { tipo: "ponta"; id: string; lado: "de" | "ate"; x0: number; dx: number }
  // pontas do efeito (03/10): puxar muda a duração (fim) ou o começo, sem limite
  | { tipo: "efeito-ponta"; id: string; lado: "de" | "ate"; x0: number; dx: number; inicio0: number; dur0: number }
  // bloco da legenda (05/10): arrastar muda quando aparece; as pontas, quanto fica (presos à 1ª palavra do bloco)
  | { tipo: "legenda"; id: string; lado: "meio" | "de" | "ate"; midia: string; de: number; desloc0: number; estica0: number; inicio0: number; fim0: number; x0: number; dx: number };

export function LinhaDoTempoDoProjeto({ projeto, linha, tempo, tocando = false, onTempo, selecao, onSelecionar, fazer, fazerVarias, pxPorSegundo, autor, ultimoDoAgente, vozMuda, onSilenciarVoz, onSilenciarMusica, urlDaMidia, servico, soltando, ima = true, onPx, fundoPendente }: Props) {
  usePassoAoDesenhar("linha");
  const pistaRef = useRef<HTMLDivElement>(null);
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const [notaAberta, setNotaAberta] = useState<string | null>(null);
  const [novaNota, setNovaNota] = useState<{ t: number; texto: string } | null>(null);
  const salvarNota = () => {
    if (!novaNota?.texto.trim()) return;
    const p = pedacoEm(novaNota.t);
    fazer({ tipo: "nota", ancora: p.id, deslocamento: novaNota.t - p.inicio, texto: novaNota.texto.trim() });
    setNovaNota(null);
  };
  const largura = Math.max(400, linha.duracao * pxPorSegundo);
  const [alt, setAlt] = useState(alturasGuardadas);
  const [puxandoAltura, setPuxandoAltura] = useState<{ f: Faixa; y0: number; h0: number } | null>(null);
  useEffect(() => {
    if (!puxandoAltura) return;
    const mover = (e: MouseEvent) => setAlt((a) => ({ ...a, [puxandoAltura.f]: Math.round(Math.max(22, Math.min(140, puxandoAltura.h0 + e.clientY - puxandoAltura.y0))) }));
    const soltarAltura = () => setPuxandoAltura(null);
    window.addEventListener("mousemove", mover); window.addEventListener("mouseup", soltarAltura);
    return () => { window.removeEventListener("mousemove", mover); window.removeEventListener("mouseup", soltarAltura); };
  }, [puxandoAltura]);
  useEffect(() => { if (!puxandoAltura) try { localStorage.setItem(CHAVE_DAS_ALTURAS, JSON.stringify(alt)); } catch { /* sem storage */ } }, [alt, puxandoAltura]);
  /** Alça na borda de baixo do nome da faixa: arrastar muda a altura; duplo clique volta ao padrão. */
  const alca = (f: Faixa) => (
    <i className="estudio-tl__alca" title="Arraste para mudar a altura da faixa (duplo clique volta ao padrão)" aria-hidden
      onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setPuxandoAltura({ f, y0: e.clientY, h0: alt[f] }); }}
      onDoubleClick={() => setAlt((a) => ({ ...a, [f]: ALTURAS_PADRAO[f] }))} />
  );
  const h = (f: Faixa) => ({ height: alt[f] });
  const x = (t: number) => t * pxPorSegundo;

  const blocos = useMemo(() => blocosDoProjeto(projeto, linha), [linha, projeto]); // os mesmos blocos da prévia

  const arquivoDe = (midia: string) => projeto.midias.find((m) => m.id === midia)?.arquivo;
  const arquivosDeVideo = useMemo(() => [...new Set([...linha.pedacos.map((p) => p.midia), ...linha.apoios.map((a) => a.midia)])]
    .map((id) => projeto.midias.find((m) => m.id === id)).filter((m) => m?.tipo === "video").map((m) => m!.arquivo), [linha.pedacos, linha.apoios, projeto.midias]);
  const tiraDe = useTiras(servico, arquivosDeVideo);
  const urlDaMusica = projeto.conteudo.musica && urlDaMidia ? urlDaMidia(arquivoDe(projeto.conteudo.musica.midia) ?? "") : undefined;
  const picosDe = usePicos([], [urlDaMusica]);

  const tempoDoMouse = (clientX: number) => {
    const r = pistaRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(linha.duracao, (clientX - r.left) / pxPorSegundo));
  };
  // raspar (08/10, como no CapCut): segurar o botão na régua ou num espaço vazio e arrastar leva a agulha junto,
  // e a prévia mostra cada momento por onde o mouse passa. Um pedido de tempo por quadro de tela (rAF).
  function raspar(e: React.MouseEvent) {
    e.preventDefault();
    // o preventDefault (para arrastar sem selecionar texto) também segurava o foco onde estava: com o chat da gaveta
    // aberto, pôr a agulha e apertar espaço escrevia no chat em vez de tocar (10/10). Clicar aqui solta o campo.
    const foco = document.activeElement as HTMLElement | null;
    if (foco?.matches?.("input,textarea,select,[contenteditable]:not([contenteditable='false'])")) foco.blur();
    onTempo(tempoDoMouse(e.clientX));
    let pendente = 0, ultimoX = e.clientX;
    // o cursor vem de uma capa por cima da tela: a regra em `body *` refazia o estilo de tudo e o clique engasgava em vídeo longo
    // só depois que o mouse anda: soltar em cima dela tirava o duplo clique da faixa de notas
    const capa = document.createElement("div"); capa.className = "estudio-raspando";
    const mover = (ev: MouseEvent) => {
      ultimoX = ev.clientX;
      if (!capa.isConnected && Math.abs(ultimoX - e.clientX) > 3) document.body.appendChild(capa);
      if (!pendente) pendente = requestAnimationFrame(() => { pendente = 0; onTempo(tempoDoMouse(ultimoX)); });
    };
    const soltar = () => {
      if (pendente) cancelAnimationFrame(pendente);
      onTempo(tempoDoMouse(ultimoX));
      capa.remove();
      window.removeEventListener("mousemove", mover); window.removeEventListener("mouseup", soltar);
    };
    window.addEventListener("mousemove", mover); window.addEventListener("mouseup", soltar);
  }
  // ímã (04/10): as bordas do que se arrasta grudam na agulha, nos cortes e nas pontas dos outros blocos (8 px)
  function encaixar(ar: Arrasto, dxCru: number): { dx: number; ima?: number } {
    if (!ima) return { dx: dxCru };
    let bordas: number[] = [];
    if (ar.tipo === "apoio" || ar.tipo === "efeito" || ar.tipo === "som") {
      const it = (ar.tipo === "apoio" ? linha.apoios : ar.tipo === "som" ? linha.sons : linha.efeitos).find((i) => i.id === ar.id);
      if (!it) return { dx: dxCru };
      bordas = [it.inicio, it.fim];
    } else if (ar.tipo === "som-ponta") {
      const it = linha.sons.find((i) => i.id === ar.id);
      if (!it) return { dx: dxCru };
      bordas = [ar.lado === "de" ? it.inicio : it.fim];
    } else if (ar.tipo === "efeito-ponta") bordas = [ar.lado === "de" ? ar.inicio0 : ar.inicio0 + ar.dur0];
    else if (ar.tipo === "legenda") bordas = ar.lado === "meio" ? [ar.inicio0, ar.fim0] : [ar.lado === "de" ? ar.inicio0 : ar.fim0];
    else if (ar.tipo === "ponta") {
      const p = linha.pedacos.find((i) => i.id === ar.id);
      if (!p) return { dx: dxCru };
      bordas = [ar.lado === "de" ? p.inicio : p.fim];
    }
    const pontos = [0, linha.duracao, relogioDaPrevia.agora(tempo)]; // tocando, gruda na agulha de verdade
    linha.pedacos.forEach((p) => pontos.push(p.inicio, p.fim));
    linha.efeitos.forEach((e) => { if (e.id !== ar.id && !RECEITAS[e.receita]?.inteira) pontos.push(e.inicio, e.fim); });
    linha.apoios.forEach((a) => { if (a.id !== ar.id) pontos.push(a.inicio, a.fim); });
    linha.sons.forEach((a) => { if (a.id !== ar.id) pontos.push(a.inicio, a.fim); });
    const d = dxCru / pxPorSegundo, limite = 8 / pxPorSegundo;
    let melhor: { d: number; t: number } | null = null;
    for (const b of bordas) for (const t of pontos) {
      const nd = t - b;
      if (Math.abs(nd - d) <= limite && (!melhor || Math.abs(nd - d) < Math.abs(melhor.d - d))) melhor = { d: nd, t };
    }
    return melhor ? { dx: melhor.d * pxPorSegundo, ima: melhor.t } : { dx: dxCru };
  }

  // zoom pela pinça do trackpad (Chrome manda wheel com ctrl; WebKit/app do Mac manda gesture) ou ⌘ + rolagem, mantendo o tempo sob o mouse
  const rolagemRef = useRef<HTMLDivElement>(null);
  const raizRef = useRef<HTMLDivElement>(null);
  // rolagem lateral pelo trackpad (11/10): em qualquer lugar da linha do tempo (nomes das faixas, notas, efeitos,
  // régua), não só sobre o vídeo; shift + roda também vai para o lado. Com ⌘/ctrl continua sendo o zoom.
  useEffect(() => {
    const raiz = raizRef.current;
    if (!raiz) return;
    const roda = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      const el = rolagemRef.current, area = raiz.closest(".estudio-tl-area") as HTMLElement | null;
      if (!el) return;
      // A linha do tempo cuida de toda a rolagem dela, desde o 1º evento do gesto (11/10): no Safari/app do Mac o 1º
      // evento decide quem rola o gesto inteiro; deixá-lo passar (vinha quase vertical) prendia o gesto na rolagem de
      // cima/baixo e o arraste lateral do trackpad não andava.
      e.preventDefault();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1; // linhas/páginas → px
      let dx = e.deltaX * k, dy = e.deltaY * k;
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }
      // roda do mouse (como no CapCut): sem faixas para rolar para cima/baixo naquela direção, anda para o lado
      if (dy && area) {
        const podeSubirDescer = area.scrollHeight > area.clientHeight + 1 && (dy > 0 ? area.scrollTop + area.clientHeight < area.scrollHeight - 1 : area.scrollTop > 0);
        if (podeSubirDescer && Math.abs(dy) >= Math.abs(dx)) area.scrollTop += dy;
        else if (!dx && Math.abs(dy) > 0) dx = dy;
      } else if (dy && !dx) dx = dy;
      if (dx) el.scrollLeft += dx;
    };
    raiz.addEventListener("wheel", roda, { passive: false });
    return () => raiz.removeEventListener("wheel", roda);
  }, []);
  const ancoraDoZoom = useRef<{ t: number; x: number } | null>(null);
  const pxRef = useRef(pxPorSegundo);
  pxRef.current = pxPorSegundo;
  useEffect(() => {
    const el = rolagemRef.current;
    if (!el || !onPx) return;
    const zoom = (fator: number, clientX: number) => {
      const r = el.getBoundingClientRect(), xNaTela = clientX - r.left;
      const novo = Math.max(2, Math.min(400, pxRef.current * fator));
      ancoraDoZoom.current = { t: (el.scrollLeft + xNaTela) / pxRef.current, x: xNaTela };
      onPx(Math.round(novo * 10) / 10);
    };
    const roda = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.01), e.clientX); };
    let escala = 1;
    const gInicio = (e: Event) => { e.preventDefault(); escala = 1; };
    const gMuda = (e: Event) => { e.preventDefault(); const g = e as Event & { scale: number; clientX: number }; zoom(g.scale / escala, g.clientX); escala = g.scale; };
    el.addEventListener("wheel", roda, { passive: false });
    el.addEventListener("gesturestart", gInicio); el.addEventListener("gesturechange", gMuda);
    return () => { el.removeEventListener("wheel", roda); el.removeEventListener("gesturestart", gInicio); el.removeEventListener("gesturechange", gMuda); };
  }, [onPx]);
  useEffect(() => {
    const a = ancoraDoZoom.current, el = rolagemRef.current;
    if (a && el) { el.scrollLeft = Math.max(0, a.t * pxPorSegundo - a.x); ancoraDoZoom.current = null; }
  }, [pxPorSegundo]);

  const pedacoEm = (t: number) => linha.pedacos.find((p) => t >= p.inicio && t < p.fim) ?? linha.pedacos[linha.pedacos.length - 1];

  function soltar() {
    if (!arrasto) return;
    if (arrasto.tipo === "legenda" && Math.abs(arrasto.dx) > 2) {
      const d = arrasto.dx / pxPorSegundo, r3 = (v: number) => Math.round(v * 1000) / 1000, dur = arrasto.fim0 - arrasto.inicio0;
      const base = { tipo: "tempo_da_legenda" as const, midia: arrasto.midia, de: arrasto.de };
      if (arrasto.lado === "meio") fazer({ ...base, desloc: r3(arrasto.desloc0 + Math.max(-arrasto.inicio0, d)) });
      else if (arrasto.lado === "ate") fazer({ ...base, estica: r3(arrasto.estica0 + Math.max(0.2 - dur, d)) });
      else { const dd = Math.max(-arrasto.inicio0, Math.min(dur - 0.2, d)); fazer({ ...base, desloc: r3(arrasto.desloc0 + dd), estica: r3(arrasto.estica0 - dd) }); }
    }
    if (arrasto.tipo === "efeito") {
      const nova = Math.max(0, Math.min(30, arrasto.camada0 - Math.round(arrasto.dy / alt.Efeitos)));
      if (nova !== arrasto.camada0) fazer({ tipo: "ajustar_efeito", id: arrasto.id, camada: nova });
    }
    if (arrasto.tipo === "som-ponta" && Math.abs(arrasto.dx) > 2) {
      const so = projeto.conteudo.sons.find((x) => x.id === arrasto.id), noTempo = linha.sons.find((x) => x.id === arrasto.id);
      const d = Math.round((arrasto.dx / pxPorSegundo) * 1000) / 1000;
      if (so && noTempo) {
        if (arrasto.lado === "ate") fazer({ tipo: "ajustar_som", id: so.id, ate: Math.max(so.de + 0.1, so.ate + d) });
        else {
          const dd = Math.max(-so.de, Math.min(so.ate - so.de - 0.1, d)), novoInicio = noTempo.inicio + dd, p = pedacoEm(novoInicio);
          const ops: Operacao[] = [{ tipo: "ajustar_som", id: so.id, de: so.de + dd }, { tipo: "mover", id: so.id, ancora: p.id, deslocamento: Math.max(0, novoInicio - p.inicio) }];
          if (fazerVarias) fazerVarias(ops); else ops.forEach((o) => fazer(o));
        }
      }
    }
    if ((arrasto.tipo === "apoio" || arrasto.tipo === "efeito" || arrasto.tipo === "som") && Math.abs(arrasto.dx) > 2) {
      const novoInicio = Math.max(0, arrasto.inicio0 + arrasto.dx / pxPorSegundo);
      const p = pedacoEm(novoInicio);
      fazer({ tipo: "mover", id: arrasto.id, ancora: p.id, deslocamento: novoInicio - p.inicio });
    }
    if (arrasto.tipo === "efeito-ponta" && Math.abs(arrasto.dx) > 2) {
      const d = arrasto.dx / pxPorSegundo, r3 = (v: number) => Math.round(v * 1000) / 1000;
      if (arrasto.lado === "ate") fazer({ tipo: "ajustar_efeito", id: arrasto.id, duracao: r3(Math.max(0.2, arrasto.dur0 + d)) });
      else {
        const dd = Math.min(arrasto.dur0 - 0.2, Math.max(-arrasto.inicio0, d));
        const novoInicio = arrasto.inicio0 + dd, p = pedacoEm(novoInicio);
        if (fazer({ tipo: "mover", id: arrasto.id, ancora: p.id, deslocamento: r3(novoInicio - p.inicio) }) !== null)
          fazer({ tipo: "ajustar_efeito", id: arrasto.id, duracao: r3(arrasto.dur0 - dd) });
      }
    }
    if (arrasto.tipo === "ponta" && Math.abs(arrasto.dx) > 2) {
      const p = projeto.conteudo.pedacos.find((x) => x.id === arrasto.id)!;
      const d = (arrasto.dx / pxPorSegundo) * velocidadeDe(p); // arrasto em tempo do vídeo → tempo da mídia
      fazer({ tipo: "aparar", pedaco: p.id, ...(arrasto.lado === "de" ? { de: p.de + d } : { ate: p.ate + d }) });
    }
    setArrasto(null);
  }

  const sel = (s: Selecao) => (e: React.MouseEvent) => { e.stopPropagation(); onSelecionar(s); };
  const ehSel = (tipo: string, id: string) => "id" in selecao && selecao.tipo === tipo && selecao.id === id;
  // régua limpa (03/10): tracinho fino a cada passo e o tempo (mm:ss) a cada marca maior, conforme o zoom
  const passoMaior = pxPorSegundo >= 150 ? 1 : pxPorSegundo >= 80 ? 2 : pxPorSegundo >= 40 ? 5 : pxPorSegundo >= 16 ? 10 : pxPorSegundo >= 6 ? 30 : 60; // 11/10: zoom até 400 px/s
  const passoMenor = passoMaior / 5;
  const marcas = Array.from({ length: Math.floor(linha.duracao / passoMenor) + 1 }, (_, i) => +(i * passoMenor).toFixed(3));
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  // camadas da faixa Efeitos: as usadas + as abertas no "+" (vazias, para receber um efeito arrastado)
  const camadas = useMemo(() => camadasDosEfeitos(linha.efeitos), [linha.efeitos]);
  const [camadasExtras, setCamadasExtras] = useState(0);
  const nCamadas = Math.max(1 + camadasExtras, ...[...camadas.values()].map((l) => l + 1)); // o "+" garante pelo menos mais uma; usada, não sobra vazia
  const ordemDasCamadas = Array.from({ length: nCamadas }, (_, i) => nCamadas - 1 - i); // de cima para baixo
  /** Troca a camada a com a b (todos os efeitos juntos): a de número maior aparece por cima no vídeo. */
  function trocarCamadas(a: number, b: number) {
    const ops: Operacao[] = [];
    for (const e of linha.efeitos) {
      if (RECEITAS[e.receita]?.inteira) continue;
      const l = camadas.get(e.id) ?? 0;
      if (l === a) ops.push({ tipo: "ajustar_efeito", id: e.id, camada: b });
      else if (l === b) ops.push({ tipo: "ajustar_efeito", id: e.id, camada: a });
    }
    if (ops.length) { if (fazerVarias) fazerVarias(ops); else ops.forEach((o) => fazer(o)); }
  }
  /** Apaga a camada l: os efeitos dela saem (com confirmação) e as de cima descem uma. Tudo num passo por operação, com desfazer. */
  async function apagarCamada(l: number) {
    const dela = linha.efeitos.filter((e) => (camadas.get(e.id) ?? 0) === l && !RECEITAS[e.receita]?.inteira);
    const acima = linha.efeitos.filter((e) => (camadas.get(e.id) ?? 0) > l);
    if (dela.length && !(await confirmar({ titulo: `Apagar a camada ${l + 1}?`, texto: `${dela.length === 1 ? "O efeito dela sai" : `Os ${dela.length} efeitos dela saem`} junto. Dá para desfazer pelo histórico.`, acao: "Apagar", perigo: true }))) return;
    const ops: Operacao[] = [...dela.map((e) => ({ tipo: "remover" as const, id: e.id })), ...acima.map((e) => ({ tipo: "ajustar_efeito" as const, id: e.id, camada: (camadas.get(e.id) ?? 1) - 1 }))];
    if (ops.length) { if (fazerVarias) fazerVarias(ops); else ops.forEach((o) => fazer(o)); }
    setCamadasExtras((n) => Math.max(0, Math.min(n, nCamadas - 2)));
  }

  const tempoDaPagina = tempo;
  /** Tesoura da faixa (04/10): corta o item dela que está sob a agulha. */
  function dividirVideo() {
    const tempo = relogioDaPrevia.agora(tempoDaPagina);
    const p = linha.pedacos.find((x) => tempo > x.inicio + 0.05 && tempo < x.fim - 0.05);
    if (p) fazer({ tipo: "dividir", pedaco: p.id, em: midiaEm(p, tempo) });
  }
  function dividirEfeito(l: number) {
    const tempo = relogioDaPrevia.agora(tempoDaPagina);
    const e = linha.efeitos.find((x) => (camadas.get(x.id) ?? 0) === l && !RECEITAS[x.receita]?.inteira && tempo > x.inicio + 0.1 && tempo < x.fim - 0.1);
    const orig = e && projeto.conteudo.efeitos.find((x) => x.id === e.id);
    if (!e || !orig) return;
    const p = pedacoEm(tempo), r3 = (v: number) => Math.round(v * 1000) / 1000;
    const ops: Operacao[] = [
      { tipo: "ajustar_efeito", id: e.id, duracao: r3(tempo - e.inicio) },
      { tipo: "efeito", ancora: p.id, deslocamento: r3(tempo - p.inicio), duracao: r3(e.fim - tempo), receita: e.receita, parametros: { ...(orig.parametros ?? {}) }, camada: l },
    ];
    if (fazerVarias) fazerVarias(ops); else ops.forEach((o) => fazer(o));
  }
  const somEm = (t: number) => linha.sons.find((x) => t > x.inicio + 0.1 && t < x.fim - 0.1);
  /** Divide a narração sob a agulha: a primeira parte encurta e a segunda vira um som novo dali em diante. */
  function dividirSom() {
    const tempo = relogioDaPrevia.agora(tempoDaPagina);
    const somNaAgulha = somEm(tempo);
    const so = somNaAgulha && projeto.conteudo.sons.find((x) => x.id === somNaAgulha.id);
    if (!so || !somNaAgulha) return;
    const corte = Math.round((so.de + (tempo - somNaAgulha.inicio)) * 1000) / 1000, p = pedacoEm(tempo);
    const ops: Operacao[] = [{ tipo: "ajustar_som", id: so.id, ate: corte },
      { tipo: "por_som", ancora: p.id, deslocamento: Math.round((tempo - p.inicio) * 1000) / 1000, midia: so.midia, de: corte, ate: so.ate, volume: so.volume }];
    if (fazerVarias) fazerVarias(ops); else ops.forEach((o) => fazer(o));
  }
  // tocando, as tesouras ficam ligadas e conferem na hora do clique (o tempo da página está parado)
  const temSomNaAgulha = tocando || !!somEm(tempo);
  const temVideoNaAgulha = tocando || linha.pedacos.some((x) => tempo > x.inicio + 0.05 && tempo < x.fim - 0.05);
  const efeitoNaAgulha = (l: number) => tocando || linha.efeitos.some((x) => (camadas.get(x.id) ?? 0) === l && !RECEITAS[x.receita]?.inteira && tempo > x.inicio + 0.1 && tempo < x.fim - 0.1);

  return (
    <div ref={raizRef} className="estudio-tl"
      // clicar em qualquer lugar da linha do tempo (régua, agulha, faixa) solta o foco de fora dela — um controle do
      // painel (deslizante, chave, aba) ou o chat seguravam o espaço e o play não saía (11/10)
      onMouseDownCapture={() => {
        const foco = document.activeElement as HTMLElement | null;
        if (foco && foco !== document.body && !raizRef.current?.contains(foco)) foco.blur();
      }}
      onMouseMove={(e) => {
      if (!arrasto) return;
      const enc = encaixar(arrasto, e.clientX - arrasto.x0);
      setArrasto(arrasto.tipo === "efeito" ? { ...arrasto, dx: enc.dx, ima: enc.ima, dy: e.clientY - arrasto.y0 } : { ...arrasto, dx: enc.dx, ima: enc.ima });
    }}
      onMouseUp={soltar} onMouseLeave={soltar}>
      <div className="estudio-tl__nomes" style={{ width: LARGURA_NOME }}>
        <div className="estudio-tl__regua-nome" />
        {FAIXAS.map((f) => {
          // Efeitos: uma linha por camada (a de cima aparece por cima no vídeo) e o + para abrir mais uma
          if (f === "Efeitos") return [
            soltando && <div key="camada-nova" className="estudio-tl__nome estudio-tl__nome--camada estudio-tl__nome--nova" style={h("Efeitos")}>+ nova</div>,
            ...ordemDasCamadas.map((l, i) => (
            <div key={`camada-${l}`} className="estudio-tl__nome estudio-tl__nome--camada" style={h("Efeitos")}>
              {i === ordemDasCamadas.length - 1 && alca("Efeitos")}
              <span title={i === ordemDasCamadas.length - 1 ? "Camada 1 de efeitos (a de baixo)" : `Camada ${l + 1} de efeitos: fica por cima das de baixo`}>{i === ordemDasCamadas.length - 1 ? "Efeitos" : `Camada ${l + 1}`}</span>
              <span className="estudio-tl__camada-acoes">
                {l < nCamadas - 1 && <button className="estudio-tl__mudo estudio-tl__apagar" onClick={() => trocarCamadas(l, l + 1)} title="Subir esta camada (fica por cima)" aria-label={`Subir a camada ${l + 1}`}>↑</button>}
                {l > 0 && <button className="estudio-tl__mudo estudio-tl__apagar" onClick={() => trocarCamadas(l, l - 1)} title="Descer esta camada (fica por baixo)" aria-label={`Descer a camada ${l + 1}`}>↓</button>}
                {nCamadas > 1 && <button className="estudio-tl__mudo estudio-tl__apagar" onClick={() => apagarCamada(l)} title={`Apagar a camada ${l + 1}`} aria-label={`Apagar a camada ${l + 1}`}>×</button>}
                <button className="estudio-tl__mudo estudio-tl__apagar" onClick={() => dividirEfeito(l)} disabled={!efeitoNaAgulha(l)} title="Dividir o efeito desta camada na agulha" aria-label={`Dividir o efeito da camada ${l + 1} na agulha`}><Scissors size={12} /></button>
                {i === 0 && <button className="estudio-tl__mudo" onClick={() => setCamadasExtras(nCamadas)} title="Nova camada de efeitos (ou solte um arquivo ou efeito na linha do tempo)" aria-label="Nova camada de efeitos">+</button>}
              </span>
            </div>
          ))];
          // Vídeo e Voz são o mesmo som (o da fala): os dois mostram a tesoura ao lado do som (04/10)
          const som = f === "Voz" || f === "Vídeo" ? { mudo: vozMuda, alternar: onSilenciarVoz }
            : f === "Música" && projeto.conteudo.musica ? { mudo: projeto.conteudo.musica.volume === 0, alternar: onSilenciarMusica } : null;
          return (
            <div key={f} className={`estudio-tl__nome ${som?.mudo ? "is-mudo" : ""} ${f === "Vídeo" ? "estudio-tl__nome--video" : f === "Voz" || f === "Música" ? "estudio-tl__nome--som" : ""}`} style={h(f)}>
              {alca(f)}
              <span>{f}</span>
              <span className="estudio-tl__camada-acoes">
              {/* 16/10 (revisão de UI/UX): nota também por botão (antes só com dois cliques, sem aviso) */}
              {f === "Notas" && (
                <button className="estudio-tl__mudo estudio-tl__nova-nota" onClick={() => { setNotaAberta(null); setNovaNota({ t: relogioDaPrevia.agora(tempo), texto: "" }); }} title="Deixar uma nota onde está a agulha" aria-label="Nova nota na agulha">+ Nota</button>
              )}
              {(f === "Vídeo" || f === "Voz") && (
                <button className="estudio-tl__mudo" onClick={dividirVideo} disabled={!temVideoNaAgulha} title="Dividir o vídeo na agulha (S)" aria-label={`Dividir na agulha (faixa ${f})`}><Scissors size={13} /></button>
              )}
              {f === "Narração" && (
                <button className="estudio-tl__mudo" onClick={dividirSom} disabled={!temSomNaAgulha} title="Dividir a narração na agulha" aria-label="Dividir a narração na agulha"><Scissors size={13} /></button>
              )}
              {som && (
                <button className="estudio-tl__mudo" onClick={som.alternar} aria-pressed={som.mudo}
                  title={som.mudo ? `Devolver o som da faixa ${f}` : `Silenciar a faixa ${f}`} aria-label={som.mudo ? `Devolver o som da faixa ${f}` : `Silenciar a faixa ${f}`}>
                  {som.mudo ? <VolumeX size={13} /> : <Volume2 size={13} />}
                </button>
              )}
              </span>
            </div>
          );
        })}
      </div>
      <div ref={rolagemRef} className="estudio-tl__rolagem">
        <div ref={pistaRef} className="estudio-tl__pistas" style={{ width: largura }}
          onMouseDown={(e) => { if (e.button === 0 && (e.target as HTMLElement).dataset.fundo) raspar(e); }}>
          <div className="estudio-tl__regua" data-fundo="1">
            {projeto.conteudo.capa?.tempo !== undefined && <i className="estudio-tl__capa" style={{ left: x(projeto.conteudo.capa.tempo) }} title="Quadro da capa" />}
            {marcas.map((m) => {
              const maior = Math.abs(m / passoMaior - Math.round(m / passoMaior)) < 0.001;
              return <span key={m} className={maior ? "is-maior" : ""} style={{ left: x(m) }} data-fundo="1">{maior ? mmss(m) : ""}</span>;
            })}
          </div>

          {/* Notas */}
          <div className="estudio-tl__faixa estudio-tl__faixa--notas" data-fundo="1" style={h("Notas")}
            onDoubleClick={(e) => setNovaNota({ t: tempoDoMouse(e.clientX), texto: "" })} title="Duplo clique para deixar uma nota neste ponto">
            {linha.notas.map((n) => (
              <button key={n.id} aria-label={`Nota de ${n.autor}: ${n.texto}`} title={`${n.autor}: ${n.texto}`} className={`estudio-pin estudio-pin--${n.estado === "resolvida" ? "ok" : n.autor === "cora" ? "ag" : "vc"}`}
                style={{ left: x(n.tempo) }} onClick={(e) => { e.stopPropagation(); setNotaAberta(notaAberta === n.id ? null : n.id); onTempo(n.tempo); }}>
                <span>{n.estado === "resolvida" ? "✓" : n.autor.slice(0, 1).toUpperCase()}</span>
              </button>
            ))}
            {linha.notas.filter((n) => n.id === notaAberta).map((n) => (
              <div key={n.id} className="estudio-balao" style={{ left: Math.max(130, x(n.tempo)) }} onMouseDown={(e) => e.stopPropagation()}>
                <b>{n.tempo.toFixed(1)}s</b> {n.texto}
                <small>{n.autor} · {n.estado === "resolvida" ? `resolvida por ${n.resolvida_por}` : "aberta"}</small>
                {(n.estado === "aberta" || n.autor === autor) && (
                  <div className="estudio-balao__acoes">
                    {n.estado === "aberta" && <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => { fazer({ tipo: "resolver_nota", nota: n.id }); setNotaAberta(null); }}>Resolvi</Button>}
                    {/* 11/10: quem escreveu a nota pode apagar (fica no histórico, com desfazer) */}
                    {n.autor === autor && <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" onClick={() => { fazer({ tipo: "remover", id: n.id }); setNotaAberta(null); }}>Apagar</Button>}
                  </div>
                )}
              </div>
            ))}
            {novaNota && (
              <div className="estudio-balao" style={{ left: Math.max(130, x(novaNota.t)) }} onMouseDown={(e) => e.stopPropagation()}>
                <b>{novaNota.t.toFixed(1)}s</b>
                <input autoFocus className="estudio-campo" placeholder="O que mudar aqui?" value={novaNota.texto} aria-label="Texto da nota"
                  onChange={(e) => setNovaNota({ ...novaNota, texto: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setNovaNota(null);
                    if (e.key === "Enter") salvarNota();
                  }} />
                <div className="estudio-balao__acoes">
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setNovaNota(null)}>Cancelar</Button>
                  <Button size="sm" className="h-7 text-xs" disabled={!novaNota.texto.trim()} onClick={salvarNota}>Salvar</Button>
                </div>
              </div>
            )}
          </div>

          {/* Efeitos: uma faixa por camada (a de cima por cima no vídeo); arrastar para cima/baixo troca de camada */}
          {soltando && <div className="estudio-tl__faixa estudio-tl__faixa--camada estudio-tl__faixa--nova" data-camada={nCamadas} style={h("Efeitos")}>solte aqui para uma camada nova</div>}
          {ordemDasCamadas.map((l) => (
          <div key={`faixa-camada-${l}`} className="estudio-tl__faixa estudio-tl__faixa--camada" data-fundo="1" data-camada={l} style={h("Efeitos")}>
            {linha.efeitos.filter((e) => (camadas.get(e.id) ?? 0) === l).map((e) => {
              const ar = arrasto?.tipo === "efeito" && arrasto.id === e.id ? arrasto : null;
              const dx = ar ? ar.dx : 0, dy = ar ? ar.dy : 0;
              const pe = arrasto?.tipo === "efeito-ponta" && arrasto.id === e.id ? arrasto : null;
              const dIni = pe?.lado === "de" ? pe.dx : 0, dFim = pe?.lado === "ate" ? pe.dx : 0;
              const inteira = !!RECEITAS[e.receita]?.inteira;
              return (
                <span key={e.id} className={`estudio-clip estudio-clip--efeito ${inteira ? "estudio-clip--inteira" : ""} ${ehSel("efeito", e.id) ? "is-sel" : ""} ${ultimoDoAgente?.id === e.id ? "is-cora" : ""}`}
                  style={{ left: x(e.inicio) + dx + dIni, width: Math.max(8, x(e.fim - e.inicio) - 1 - dIni + dFim), cursor: inteira ? "pointer" : "grab",
                    ...(dy ? { transform: `translateY(${dy}px)`, zIndex: 5 } : {}) }}
                  title={`${RECEITAS[e.receita]?.nome ?? e.receita}${inteira ? " · vale o vídeo inteiro" : " · arraste para mover; para cima/baixo troca de camada"}`}
                  onMouseDown={(ev) => { sel({ tipo: "efeito", id: e.id })(ev); if (!inteira) setArrasto({ tipo: "efeito", id: e.id, x0: ev.clientX, inicio0: e.inicio, dx: 0, y0: ev.clientY, dy: 0, camada0: camadas.get(e.id) ?? 0 }); }}>
                  {ultimoDoAgente?.id === e.id && <CursorDoAgente autor={ultimoDoAgente.autor} />}
                  {!inteira && <span className="estudio-clip__txt">{RECEITAS[e.receita]?.nome ?? e.receita}</span>}
                  {fundoPendente?.[e.id] && (
                    <span className={`estudio-selo-fundo ${fundoPendente[e.id].andando ? "is-andando" : ""}`}
                      title={fundoPendente[e.id].andando ? "Recortando a pessoa do fundo" : "Falta tirar o fundo: o efeito ainda aparece na frente da pessoa"}>
                      {fundoPendente[e.id].andando ? `fundo ${Math.round(fundoPendente[e.id].pct ?? 0)}%` : "⚠ fundo"}
                    </span>
                  )}
                  {!inteira && <>
                    <i className="estudio-ponta estudio-ponta--de" title="Puxe para mudar onde o efeito começa"
                      onMouseDown={(ev) => { ev.stopPropagation(); sel({ tipo: "efeito", id: e.id })(ev); setArrasto({ tipo: "efeito-ponta", id: e.id, lado: "de", x0: ev.clientX, dx: 0, inicio0: e.inicio, dur0: e.fim - e.inicio }); }} />
                    <i className="estudio-ponta estudio-ponta--ate" title="Puxe para mudar a duração"
                      onMouseDown={(ev) => { ev.stopPropagation(); sel({ tipo: "efeito", id: e.id })(ev); setArrasto({ tipo: "efeito-ponta", id: e.id, lado: "ate", x0: ev.clientX, dx: 0, inicio0: e.inicio, dur0: e.fim - e.inicio }); }} />
                  </>}
                </span>
              );
            })}
          </div>
          ))}

          {/* Texto: blocos da legenda */}
          <div className="estudio-tl__faixa" data-fundo="1" style={h("Texto")}>
            {blocos.map((b, i) => {
              const w0 = b.palavras[0];
              const naSel = (k: { pedaco: string; de_midia: number }) => b.palavras.some((w) => w.de_midia === k.de_midia && w.pedaco === k.pedaco);
              const s = selecao.tipo === "legenda" && (naSel(selecao) || !!selecao.mais?.some(naSel));
              // o ajuste fica na palavra que já o tem (ou na primeira): arrastar mexe nele
              const wa = b.palavras.find((w) => w.desloc || w.estica) ?? w0;
              const ar = arrasto?.tipo === "legenda" && arrasto.midia === wa.midia && Math.abs(arrasto.de - wa.de_midia) < 0.01 ? arrasto : null;
              const dd = ar ? ar.dx : 0;
              const esq = ar && ar.lado !== "ate" ? dd : 0, larg = x(b.fim - b.inicio) + (ar?.lado === "ate" ? dd : ar?.lado === "de" ? -dd : 0);
              const comecar = (lado: "meio" | "de" | "ate") => (e: React.MouseEvent) => {
                e.stopPropagation();
                // shift/⌘ + clique (11/10): soma ou tira o bloco da seleção, para mudar vários de lugar juntos
                if ((e.shiftKey || e.metaKey || e.ctrlKey) && selecao.tipo === "legenda") {
                  const todos = [{ pedaco: selecao.pedaco, de_midia: selecao.de_midia }, ...(selecao.mais ?? [])];
                  const fica = todos.filter((k) => !naSel(k));
                  const lista = fica.length === todos.length ? [...todos, { pedaco: wa.pedaco, de_midia: wa.de_midia }] : fica;
                  if (lista.length) onSelecionar({ tipo: "legenda", ...lista[0], mais: lista.slice(1) });
                  return;
                }
                onSelecionar({ tipo: "legenda", pedaco: wa.pedaco, de_midia: wa.de_midia }); // a palavra que guarda o tempo do bloco
                setArrasto({ tipo: "legenda", id: `leg:${wa.midia}@${wa.de_midia}`, lado, midia: wa.midia, de: wa.de_midia, desloc0: wa.desloc ?? 0, estica0: wa.estica ?? 0,
                  inicio0: b.inicio, fim0: b.fim, x0: e.clientX, dx: 0 });
              };
              const mexido = !!(wa.desloc || wa.estica);
              return (
                <span key={i} className={`estudio-clip estudio-clip--texto ${s ? "is-sel" : ""} ${mexido ? "is-mexido" : ""}`} style={{ left: x(b.inicio) + esq, width: Math.max(4, larg - 2), cursor: "grab" }}
                  title={`${b.palavras.map((w) => w.texto).join(" ")} · arraste para mudar quando aparece; puxe as pontas para ficar mais ou menos tempo${mexido ? " (fora do tempo da fala)" : ""}`}
                  onMouseDown={comecar("meio")}>
                  <i className="estudio-ponta estudio-ponta--de" onMouseDown={comecar("de")} />
                  <span className="estudio-clip__txt">{b.palavras.map((w) => w.texto).join(" ")}</span>
                  <i className="estudio-ponta estudio-ponta--ate" onMouseDown={comecar("ate")} />
                </span>
              );
            })}
          </div>

          {/* Apoio */}
          <div className="estudio-tl__faixa" data-fundo="1" style={h("Apoio")}>
            {linha.apoios.map((a) => {
              const dx = arrasto?.tipo === "apoio" && arrasto.id === a.id ? arrasto.dx : 0;
              return (
                <span key={a.id} className={`estudio-clip estudio-clip--apoio ${ehSel("apoio", a.id) ? "is-sel" : ""} ${ultimoDoAgente?.id === a.id ? "is-cora" : ""}`}
                  style={{ left: x(a.inicio) + dx, width: x(a.fim - a.inicio) }}
                  title={a.motivo ? `${a.motivo} · arraste para mover` : "arraste para mover"}
                  onMouseDown={(e) => { sel({ tipo: "apoio", id: a.id })(e); setArrasto({ tipo: "apoio", id: a.id, x0: e.clientX, inicio0: a.inicio, dx: 0 }); }}>
                  {(() => { const t = tiraDe(arquivoDe(a.midia)); return t ? <Quadros tira={t} de={a.de} largura={x(a.fim - a.inicio)} altura={Math.max(10, alt.Apoio - 12)} pxPorSegundo={pxPorSegundo} /> : null; })()}
                  {ultimoDoAgente?.id === a.id && <CursorDoAgente autor={ultimoDoAgente.autor} />}
                  <span className="estudio-clip__txt">tela {a.de.toFixed(1)}s</span>
                </span>
              );
            })}
          </div>

          {/* Vídeo: pedaços com a imagem de cada trecho, e as pontas para aparar */}
          <div className="estudio-tl__faixa estudio-tl__faixa--video" data-fundo="1" data-faixa="video" style={h("Vídeo")}>
            {linha.pedacos.map((p) => {
              const ar = arrasto?.tipo === "ponta" && arrasto.id === p.id ? arrasto : null;
              const esq = ar?.lado === "de" ? ar.dx : 0, dir = ar?.lado === "ate" ? ar.dx : 0;
              const cena = projeto.conteudo.cenas.find((c) => c.id === p.cena);
              return (
                <span key={p.id} className={`estudio-clip estudio-clip--video ${ehSel("pedaco", p.id) ? "is-sel" : ""} ${ultimoDoAgente?.id === p.id ? "is-cora" : ""}`}
                  style={{ left: x(p.inicio) + esq, width: Math.max(6, x(p.fim - p.inicio) - 1 - esq + dir) }}
                  title={`${cena?.nome ?? ""} · ${p.de.toFixed(2)}–${p.ate.toFixed(2)}s do original`}
                  onMouseDown={sel({ tipo: "pedaco", id: p.id })}>
                  {(() => { const t = tiraDe(arquivoDe(p.midia)); return t ? <Quadros tira={t} de={p.de} largura={x(p.fim - p.inicio)} altura={Math.max(10, alt.Vídeo - 10)} pxPorSegundo={pxPorSegundo} velocidade={velocidadeDe(p)} /> : null; })()}
                  <i className="estudio-ponta estudio-ponta--de" onMouseDown={(e) => { e.stopPropagation(); onSelecionar({ tipo: "pedaco", id: p.id }); setArrasto({ tipo: "ponta", id: p.id, lado: "de", x0: e.clientX, dx: 0 }); }} />
                  {p.transicao && <i className="estudio-clip__entrada" title={`Entra com ${TRANSICOES[p.transicao.tipo]?.nome ?? p.transicao.tipo}`} aria-label="transição na entrada" />}
                  {p.volume === 0 && <VolumeX size={11} className="estudio-clip__mudo" aria-label="sem som" />}
                  {cena && linha.pedacos.find((q) => q.cena === p.cena)?.id === p.id ? <span className="estudio-clip__rotulo">{cena.nome}</span> : ""}
                  <i className="estudio-ponta estudio-ponta--ate" onMouseDown={(e) => { e.stopPropagation(); onSelecionar({ tipo: "pedaco", id: p.id }); setArrasto({ tipo: "ponta", id: p.id, lado: "ate", x0: e.clientX, dx: 0 }); }} />
                </span>
              );
            })}
          </div>

          {/* Voz: a onda do som de cada trecho (a mesma que a prévia toca); sem ela ainda, onde há fala */}
          <div className="estudio-tl__faixa estudio-tl__faixa--som" data-fundo="1" style={h("Voz")}>
            {linha.pedacos.map((p) => {
              const pc = picosDe(urlDaMidia?.(arquivoDe(p.midia) ?? ""));
              // clicar seleciona o som deste trecho (05/10): volume e velocidade no painel Áudio
              const extra = [p.volume !== undefined && p.volume !== 1 ? `${Math.round(p.volume * 100)}%` : "", p.velocidade ? `${String(p.velocidade).replace(".", ",")}×` : ""].filter(Boolean).join(" · ");
              return <span key={p.id} className={`estudio-onda-trecho is-clicavel ${p.volume === 0 || vozMuda ? "is-mudo" : ""} ${ehSel("voz", p.id) ? "is-sel" : ""}`}
                style={{ left: x(p.inicio), width: x(p.fim - p.inicio) }} title={`Som deste trecho${extra ? ` · ${extra}` : ""} · clique para ajustar o volume`}
                onMouseDown={sel({ tipo: "voz", id: p.id })}>
                {pc && <Onda picos={pc} de={p.de} ate={p.ate} largura={Math.max(1, x(p.fim - p.inicio) - 1)} altura={Math.max(8, alt.Voz - 12)} />}
                {extra && <span className="estudio-onda-trecho__rotulo">{extra}</span>}
              </span>;
            })}
            {linha.pedacos.some((p) => !picosDe(urlDaMidia?.(arquivoDe(p.midia) ?? ""))) && linha.legenda.map((w, i) => {
              const mudo = linha.pedacos.find((p) => p.id === w.pedaco)?.volume === 0;
              return <span key={i} className={`estudio-onda ${mudo ? "is-mudo" : ""}`} style={{ left: x(w.inicio), width: Math.max(1, x(w.fim - w.inicio)) }} />;
            })}
          </div>

          {/* Narração: sons soltos (gravados pelo microfone ou soltos na linha do tempo); arrastar move, as pontas cortam */}
          <div className="estudio-tl__faixa estudio-tl__faixa--som" data-fundo="1" style={h("Narração")}>
            {linha.sons.map((so) => {
              const ar = arrasto && "id" in arrasto && arrasto.id === so.id ? arrasto : null;
              const mv = ar?.tipo === "som" ? ar.dx : 0;
              const esq = ar?.tipo === "som-ponta" && ar.lado === "de" ? ar.dx : 0, dir = ar?.tipo === "som-ponta" && ar.lado === "ate" ? ar.dx : 0;
              const larg = Math.max(6, x(so.fim - so.inicio) - esq + dir);
              const pc = picosDe(urlDaMidia?.(arquivoDe(so.midia) ?? ""));
              const nome = projeto.midias.find((m) => m.id === so.midia)?.nome ?? "narração";
              return (
                <span key={so.id} className={`estudio-clip estudio-clip--narracao ${ehSel("som", so.id) ? "is-sel" : ""} ${ultimoDoAgente?.id === so.id ? "is-cora" : ""}`}
                  style={{ left: x(so.inicio) + mv + esq, width: larg, cursor: "grab" }} title={`${nome} · arraste para mover; puxe as pontas para cortar`}
                  onMouseDown={(e) => { sel({ tipo: "som", id: so.id })(e); setArrasto({ tipo: "som", id: so.id, x0: e.clientX, inicio0: so.inicio, dx: 0 }); }}>
                  {pc && <Onda className="estudio-clip__onda" picos={pc} de={so.de} ate={so.ate} largura={Math.max(2, x(so.fim - so.inicio))} altura={Math.max(8, alt["Narração"] - 12)} />}
                  <i className="estudio-ponta estudio-ponta--de" onMouseDown={(e) => { e.stopPropagation(); onSelecionar({ tipo: "som", id: so.id }); setArrasto({ tipo: "som-ponta", id: so.id, lado: "de", x0: e.clientX, dx: 0 }); }} />
                  <span className="estudio-clip__txt">{nome}{so.volume !== 1 ? ` · ${Math.round(so.volume * 100)}%` : ""}</span>
                  <i className="estudio-ponta estudio-ponta--ate" onMouseDown={(e) => { e.stopPropagation(); onSelecionar({ tipo: "som", id: so.id }); setArrasto({ tipo: "som-ponta", id: so.id, lado: "ate", x0: e.clientX, dx: 0 }); }} />
                </span>
              );
            })}
            {!linha.sons.length && <span className="estudio-tl__vazio" data-fundo="1">grave pelo microfone (●) ou solte um áudio aqui</span>}
          </div>

          {/* Música */}
          <div className="estudio-tl__faixa estudio-tl__faixa--som" data-fundo="1" style={h("Música")}>
            {projeto.conteudo.musica
              ? <span className={`estudio-clip estudio-clip--musica ${selecao.tipo === "musica" ? "is-sel" : ""}`} style={{ left: 0, width: largura, cursor: "pointer" }}
                  title="Música · clique para ajustar o volume" onMouseDown={sel({ tipo: "musica" })}>
                  {(() => { const pc = picosDe(urlDaMusica); const m = projeto.conteudo.musica!; return pc ? <Onda className="estudio-clip__onda" picos={pc} de={m.de ?? 0} ate={(m.de ?? 0) + linha.duracao} largura={largura} altura={Math.max(8, alt.Música - 12)} /> : null; })()}
                  {(() => { const m = projeto.midias.find((x) => x.id === projeto.conteudo.musica!.midia); return `${m?.nome ?? "trilha"} · ${Math.round(projeto.conteudo.musica.volume * 100)}%${projeto.conteudo.musica.abaixa_na_voz ? " · abaixa sob a voz" : ""}`; })()}
                </span>
              : <span className="estudio-tl__vazio" data-fundo="1">sem trilha</span>}
          </div>

          <Agulha tempo={tempo} pxPorSegundo={pxPorSegundo} onPegar={raspar} />
          {arrasto?.ima !== undefined && Math.abs(arrasto.dx) > 0 && <div className="estudio-tl__ima" style={{ left: x(arrasto.ima) }} />}
        </div>
      </div>
    </div>
  );
}

/** A agulha: parada, vai pelo tempo da página; tocando, escuta o relógio da prévia e anda a cada quadro sem
    redesenhar a linha do tempo inteira. */
function Agulha({ tempo, pxPorSegundo, onPegar }: { tempo: number; pxPorSegundo: number; onPegar?: (e: React.MouseEvent) => void }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => relogioDaPrevia.ouvir((t) => { if (el.current) el.current.style.left = `${t * pxPorSegundo}px`; }), [pxPorSegundo]);
  // a cabeça (na régua) se pega e arrasta, como no CapCut (08/10)
  return <div ref={el} className="estudio-tl__agulha" style={{ left: tempo * pxPorSegundo }}>
    {onPegar && <i className="estudio-tl__agulha-cabeca" title="Arraste para ver cada momento" onMouseDown={(e) => { if (e.button === 0) { e.stopPropagation(); onPegar(e); } }} />}
  </div>;
}
