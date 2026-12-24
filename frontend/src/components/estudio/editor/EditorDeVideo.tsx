/**
 * O editor do HS.Estúdio (#2801): mídia e catálogo à esquerda, vídeo no centro, ajustes à direita, linha do tempo embaixo
 * e o histórico de quem fez o quê. Veio do pacote do dn.os; o que mudou está em `estudio-video/ORIGEM.md`.
 *
 * Gravar, receber o que os outros fazem e trocar a chave vencida moram em `use-projeto-no-motor.ts`.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowLeftToLine, ArrowRightToLine, Blend, Captions, Clapperboard, Copy, Download, Eraser, Expand, Film, Image as ImageIcon, Magnet, Maximize2, MessageSquare, Mic, Music, Palette, Pause, Play, Plus, Redo2, Scissors, Shapes, Sparkles, Trash2, Undo2, Volume2, VolumeX, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { useProjetoNoMotor, type LinkDeEdicao } from "@/hooks/use-projeto-no-motor";
import { api } from "@/lib/api";
import { autorDeConector, nomeDoAutor } from "@/lib/estudio-autor";
import { blocosDoProjeto } from "@/lib/video/blocos-da-legenda";
import { duracaoDaAnimacao, ehDoCatalogo } from "@/lib/video/cenas-prontas";
import { chaveDaCopia, copiaLocal } from "@/lib/video/copia-local";
import type { Grade } from "@/lib/video/cor";
import { useAuthContext } from "@/contexts/auth-context";
import { useCoraNoVideo } from "@/hooks/use-cora-no-video";
import { montarContextoDoEstudio } from "@/lib/estudio-no-chat";
import { RECEITAS, parametrosEfetivos, podeIrAtras } from "@/lib/video/efeitos";
import { enviarArquivo } from "@/lib/video/envio";
import { ESTILOS_DE_EDICAO } from "@/lib/video/estilos-de-edicao";
import { ESTILOS_DE_VIDEO, type EstiloDeVideo } from "@/lib/video/estilos-de-video";
import { pedirExportacao, type OpcoesDeExportar } from "@/lib/video/exportar";
import { fundosPendentes } from "@/lib/video/fundo-pendente";
import { blocosMovidos } from "@/lib/video/legenda";
import { estiloDoPedaco, midiaEm } from "@/lib/video/linha-do-tempo";
import { cenaDoEfeito, MODELOS_DE_MOTION, partesDoEfeito } from "@/lib/video/motion";
import { presetEfetivo } from "@/lib/video/presets";
import { lerProjeto, type Projeto } from "@/lib/video/projeto";
import { useTiras } from "@/lib/video/quadros";
import { relogioDaPrevia } from "@/lib/video/relogio";
import { TRANSICOES } from "@/lib/video/transicoes";
import { linkNovoDe } from "@/lib/estudio-links";
import { toast } from "sonner";
import { registrarExportacao, useExportacao } from "@/lib/video/vigia-de-exportacoes";
import { BibliotecaDeMusicas, type MusicaDaBiblioteca } from "./BibliotecaDeMusicas";
import { CatalogoDeEdicao } from "./CatalogoDeEdicao";
import { CatalogoDeEfeitos, type ModeloSalvo } from "./CatalogoDeEfeitos";
import { CatalogoDeEstilos } from "./CatalogoDeEstilos";
import { CatalogoDeLegendas } from "./CatalogoDeLegendas";
import { CatalogoDeTransicoes } from "./CatalogoDeTransicoes";
import { ChipDoAutor } from "./ChipDoAutor";
import { ConversaAoLado } from "./ConversaAoLado";
import { confirmar, JanelaDeConfirmar } from "./Confirmar";
import { EfeitosSonoros } from "./EfeitosSonoros";
import { ESCURO } from "./escuro";
import { JanelaDeAndamento, SeloDeExportacao } from "./JanelaDeAndamento";
import { JanelaDeExportar } from "./JanelaDeExportar";
import { LinhaDoTempoDoProjeto } from "./LinhaDoTempoDoProjeto";
import { PainelDeAjustes, type Aba, type EstadoDoRecorte, type LookDaEquipe } from "./PainelDeAjustes";
import { PlayerDoProjeto } from "./PlayerDoProjeto";
import { ReguaDasEtapas } from "./ReguaDasEtapas";
import "@/styles/estudio.css";

const CONVERSA_ABERTA = "hsos:estudio:cora-ao-lado";
const SEM_RESPOSTA = "a máquina de vídeo não respondeu";
const ehAgente = (autor: string) => autor === "cora" || !!autorDeConector(autor);

type AbaDoCatalogo = "midia" | "edicao" | "estilos" | "legendas" | "efeitos" | "motion" | "animacoes" | "transicoes" | "sons";
const ABAS = [["midia", "Mídia", Film], ["edicao", "Edição", Clapperboard], ["estilos", "Presets", Palette], ["legendas", "Legendas", Captions], ["efeitos", "Efeitos", Sparkles], ["motion", "Motion", Shapes], ["animacoes", "Animações", Wand2], ["transicoes", "Transições", Blend], ["sons", "Sons", Music]] as const;
// o tipo obriga cada aba a ter título: aba sem título derrubava a tela no original
const TITULOS: Record<AbaDoCatalogo, [string, string]> = {
  midia: ["Mídia", "Arraste para a linha do tempo, ou solte arquivos do computador direto nela"],
  edicao: ["Jeito de editar", "O jeito de editar inteiro: legenda, cor, zooms, cenas e sons num clique"],
  estilos: ["Presets", "Cor, transição e barra de uma vez (a legenda fica)"],
  legendas: ["Legendas", "Clique num estilo para usar no vídeo"],
  efeitos: ["Efeitos", "Clique para pôr na agulha ou arraste para a linha do tempo"],
  motion: ["Motion", "Cenas animadas: clique para pôr na agulha ou arraste para a linha do tempo; troque os textos no painel ou com dois cliques no vídeo"],
  animacoes: ["Animações", "Animações prontas com a marca da H&S: clique para pôr na agulha; troque os textos no painel"],
  transicoes: ["Transições", "Passe o mouse para ver; a passagem acontece no corte entre dois trechos"],
  sons: ["Sons e músicas", "A música abaixa sozinha quando alguém fala"],
};

/** Tempo com quadros (04/10): mm:ss:qq — minutos, segundos e o quadro dentro do segundo. */
const fmt = (t: number, fps = 30) => {
  const q = Math.round(Math.max(0, t) * fps), s = Math.floor(q / fps);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}:${String(q % fps).padStart(2, "0")}`;
};

/** Contador da barra (06/12): tocando, escreve o tempo direto no texto a cada quadro, sem redesenhar a página. */
function Contador({ tempo, fps }: { tempo: number; fps: number }) {
  const el = useRef<HTMLSpanElement>(null);
  // o texto é só daqui (sem filho do React): o React não perde o nó que o relógio reescreve
  useLayoutEffect(() => { if (el.current) el.current.textContent = fmt(tempo, fps); }, [tempo, fps]);
  useEffect(() => relogioDaPrevia.ouvir((t) => { if (el.current) el.current.textContent = fmt(t, fps); }), [fps]);
  return <span ref={el} className="estudio-num" />;
}

const baixarArquivo = (f: File) => { const u = URL.createObjectURL(f), a = document.createElement("a"); a.href = u; a.download = f.name; a.click(); window.setTimeout(() => URL.revokeObjectURL(u), 10_000); };
const avisarSemGravar = (guardou: boolean) => { if (guardou) toast.warning("A máquina de vídeo não respondeu. Seus últimos ajustes ficaram neste navegador e voltam quando você abrir o vídeo de novo.", { duration: 12_000 }); else toast.error("A máquina de vídeo não respondeu e seus últimos ajustes não foram gravados."); };

export function EditorDeVideo({ inicial, base, autor, renovar, aoSair }: {
  inicial: Projeto; base: string; autor: string; renovar: () => Promise<LinkDeEdicao>; aoSair: () => void;
}) {
  const { user } = useAuthContext();
  const cora = useCoraNoVideo(inicial.id, user?.id);
  const motor = useProjetoNoMotor({ base, inicial, autor, quem: user?.id ?? "", renovar, aoMexerem: cora.mexeram, aoSairSemGravar: avisarSemGravar });
  const { ed, base: servico, estado, salvos, etapa: etapaViva, aviso, setAviso, salvar, pedir, acionar, receberVersao } = motor;
  const { projeto, linha, selecao, setSelecao, fazer, fazerVarias, erro, setErro } = ed;
  const [tempo, setTempo] = useState(0);
  const [tocando, setTocando] = useState(false);
  // 06/12 (auditoria): tocando, o `tempo` da página fica parado (só muda ao pausar); a agulha anda pelo relógio da
  // prévia. Corte (S, Q, W), efeito novo, b-roll e pedido ao mind perguntam o tempo da agulha na hora.
  const tempoAgora = () => relogioDaPrevia.agora(tempo);
  const player = useRef<{ destravar: () => void } | null>(null); // o clique de tocar destrava som e vídeo (Safari/app)
  const [aba, setAba] = useState<Aba>("legenda");
  const [pxPorSegundo, setPx] = useState(24);
  const [catalogo, setCatalogo] = useState<AbaDoCatalogo>("midia");
  // trocar de aba volta ao topo (auditoria 10/10: Transições abria 794 px para baixo, herdando a rolagem de Efeitos)
  const listaDoCatalogo = useRef<HTMLDivElement>(null);
  useEffect(() => { listaDoCatalogo.current?.scrollTo({ top: 0 }); }, [catalogo]);

  // seleção leva ao atalho certo do painel
  useEffect(() => {
    if (selecao.tipo === "legenda") setAba("legenda");
    else if (selecao.tipo === "pedaco") setAba("video");
    else if (selecao.tipo === "apoio" || selecao.tipo === "efeito") setAba("efeito");
    else if (selecao.tipo === "som" || selecao.tipo === "voz" || selecao.tipo === "musica") setAba("audio");
  }, [selecao]);

  // cursor na linha do tempo: o último item que um agente mexeu
  const ultimoDoAgente = useMemo(() => {
    const p = [...projeto.historico].reverse().find((h) => ehAgente(h.autor) && !h.desfeito);
    const chave = p && Object.keys(p.depois).find((k) => /^(apoios|pedacos|efeitos):/.test(k));
    return chave && p ? { id: chave.split(":")[1], autor: p.autor } : undefined;
  }, [projeto.historico]);

  // espaço com o foco num botão da linha do tempo (trecho, efeito, tesoura): o keydown já tocou; o keyup não pode
  // "clicar" no botão também (11/10)
  useEffect(() => {
    const solta = (e: KeyboardEvent) => { if (e.code === "Space" && (e.target as HTMLElement).closest?.(".estudio-tl")) e.preventDefault(); };
    window.addEventListener("keyup", solta);
    return () => window.removeEventListener("keyup", solta);
  }, []);
  // atalhos de teclado
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      // digitando em qualquer campo (inclusive o de texto formatado do chat na gaveta) os atalhos não valem:
      // espaço tocava o vídeo, "s" cortava e Backspace apagava a seleção (visto em 03/10)
      if (alvo.closest?.("input,textarea,select,[contenteditable]:not([contenteditable='false']),.estudio-gaveta") || alvo.isContentEditable) return;
      // listas, menus, sliders e chaves (Radix) usam as próprias teclas: com a lista de Fonte aberta, digitar "s" para
      // achar uma fonte cortava o vídeo (auditoria 10/10). Tecla que o controle já tratou também não vira atalho.
      if (e.defaultPrevented || alvo.closest?.("[role=listbox],[role=option],[role=menu],[role=menuitem],[role=slider],[role=switch],[role=combobox],[role=dialog],[data-radix-popper-content-wrapper]")) return;
      if (e.key === "Escape") window.getSelection()?.removeAllRanges(); // prévia/linha azul de seleção presa (10/10)
      if (e.code === "Space") { e.preventDefault(); if (!tocando) player.current?.destravar(); setTocando((x) => !x); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) ed.refazer(); else ed.desfazer(); }
      if (e.key.toLowerCase() === "s" && !e.metaKey && !e.ctrlKey) dividirNaAgulha();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") { e.preventDefault(); duplicarSelecao(); }
      if (e.key.toLowerCase() === "q" && !e.metaKey && !e.ctrlKey) apagarAntes();
      if (e.key.toLowerCase() === "w" && !e.metaKey && !e.ctrlKey) apagarDepois();
      // ← → anda um quadro; com shift, um segundo
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        const fps = projeto.saida.fps || 30, passo = (e.shiftKey ? fps : 1) * (e.key === "ArrowLeft" ? -1 : 1);
        setTocando(false);
        // sempre em cima de um quadro: arredondar para milésimos perdia um quadro a cada poucos segundos de seta
        setTempo((t) => Math.max(0, Math.min(linha.duracao, (Math.round(t * fps) + passo) / fps)));
      }
      if ((e.key === "Delete" || e.key === "Backspace") && podeApagar) { e.preventDefault(); apagarSelecao(); }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  /** Tesoura (S): corta só o que está selecionado (05/10). Trecho de vídeo (ou o som dele na faixa Voz) corta
      imagem, som e legenda juntos; efeito, tela de apoio e narração cortam só eles. Sem nada selecionado, o vídeo sob a agulha. */
  function dividirNaAgulha() {
    const tempo = tempoAgora();
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const dentro = (x: { inicio: number; fim: number }, folga = 0.05) => tempo > x.inicio + folga && tempo < x.fim - folga;
    const pedacoNaAgulha = linha.pedacos.find((x) => tempo >= x.inicio && tempo < x.fim) ?? linha.pedacos[linha.pedacos.length - 1];
    const naAgulha = () => ({ ancora: pedacoNaAgulha.id, deslocamento: r3(tempo - pedacoNaAgulha.inicio) });
    const avisar = (texto: string) => setAviso({ texto });
    // regra única de S, Q e W (auditoria 10/10): age no item selecionado se a agulha está nele; senão, no trecho de
    // vídeo sob a agulha. Antes o S recusava ("ponha a agulha dentro…") e o Q cortava outro trecho.
    const e0 = selecao.tipo === "efeito" ? linha.efeitos.find((x) => x.id === selecao.id) : undefined;
    if (e0 && dentro(e0, 0.1) && !RECEITAS[e0.receita]?.inteira) {
      const e = e0, orig = projeto.conteudo.efeitos.find((x) => x.id === e0.id);
      if (!orig) return;
      fazerVarias([{ tipo: "ajustar_efeito", id: e.id, duracao: r3(tempo - e.inicio) },
        { tipo: "efeito", ...naAgulha(), duracao: r3(e.fim - tempo), receita: e.receita, parametros: { ...(orig.parametros ?? {}) }, ...(orig.camada !== undefined ? { camada: orig.camada } : {}) }]);
      return;
    }
    const s0 = selecao.tipo === "som" ? linha.sons.find((x) => x.id === selecao.id) : undefined;
    if (s0 && dentro(s0, 0.1)) {
      const s = s0, so = projeto.conteudo.sons.find((x) => x.id === s0.id);
      if (!so) return;
      const corte = r3(so.de + (tempo - s.inicio));
      fazerVarias([{ tipo: "ajustar_som", id: so.id, ate: corte }, { tipo: "por_som", ...naAgulha(), midia: so.midia, de: corte, ate: so.ate, volume: so.volume }]);
      return;
    }
    const a0 = selecao.tipo === "apoio" ? linha.apoios.find((x) => x.id === selecao.id) : undefined;
    if (a0 && dentro(a0, 0.1)) {
      const a = a0, orig = projeto.conteudo.apoios.find((x) => x.id === a0.id);
      if (!orig) return;
      const corte = r3(a.de + (tempo - a.inicio));
      const mesmo = { midia: orig.midia, enquadramento: orig.enquadramento, modo: orig.modo, ...(orig.janela ? { janela: orig.janela } : {}), ...(orig.motivo ? { motivo: orig.motivo } : {}) };
      fazerVarias([{ tipo: "remover", id: orig.id },
        { tipo: "por_apoio", ancora: orig.ancora, deslocamento: orig.deslocamento, de: orig.de, ate: corte, ...mesmo },
        { tipo: "por_apoio", ...naAgulha(), de: corte, ate: orig.ate, ...mesmo }]);
      return;
    }
    // trecho de vídeo: o selecionado (ou o som dele, na faixa Voz) se a agulha está nele; senão, o que está sob a agulha
    const escolhido = selecao.tipo === "pedaco" || selecao.tipo === "voz" ? linha.pedacos.find((x) => x.id === selecao.id && dentro(x)) : undefined;
    const p = escolhido ?? linha.pedacos.find((x) => dentro(x));
    if (!p) return avisar("Ponha a agulha sobre um trecho do vídeo para cortar (longe da emenda).");
    fazer({ tipo: "dividir", pedaco: p.id, em: midiaEm(p, tempo) });
  }
  /** Apagar antes/depois da agulha (04/10, Q e W como no CapCut): no efeito selecionado ou no trecho de vídeo sob a agulha. */
  function apagarAntesOuDepois(lado: "antes" | "depois") {
    const tempo = tempoAgora();
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    // tela de apoio ou narração selecionada com a agulha nela: Q/W cortavam o vídeo de baixo sem a pessoa perceber
    const sob = selecao.tipo === "apoio" ? linha.apoios.find((x) => x.id === selecao.id) : selecao.tipo === "som" ? linha.sons.find((x) => x.id === selecao.id) : undefined;
    if (sob && tempo > sob.inicio + 0.1 && tempo < sob.fim - 0.1) {
      setAviso({ texto: `Q e W ainda não aparam ${selecao.tipo === "apoio" ? "tela de apoio" : "narração"}: use S para cortar na agulha e Delete na parte que sobra.` });
      return;
    }
    if (selecao.tipo === "efeito") {
      const e = linha.efeitos.find((x) => x.id === selecao.id);
      if (e && tempo > e.inicio + 0.1 && tempo < e.fim - 0.1) {
        if (lado === "depois") { fazer({ tipo: "ajustar_efeito", id: e.id, duracao: r3(tempo - e.inicio) }); return; }
        const p = linha.pedacos.find((x) => tempo >= x.inicio && tempo < x.fim) ?? linha.pedacos[0];
        fazerVarias([{ tipo: "mover", id: e.id, ancora: p.id, deslocamento: r3(tempo - p.inicio) }, { tipo: "ajustar_efeito", id: e.id, duracao: r3(e.fim - tempo) }]);
        return;
      }
    }
    const p = (selecao.tipo === "pedaco" ? linha.pedacos.find((x) => x.id === selecao.id && tempo > x.inicio + 0.05 && tempo < x.fim - 0.05) : undefined)
      ?? linha.pedacos.find((x) => tempo > x.inicio + 0.05 && tempo < x.fim - 0.05);
    if (!p) return;
    const em = r3(midiaEm(p, tempo));
    if (lado === "antes") { if (fazer({ tipo: "aparar", pedaco: p.id, de: em }) !== null) setTempo(p.inicio); }
    else fazer({ tipo: "aparar", pedaco: p.id, ate: em });
  }
  /** Duplicar (04/10): o selecionado ganha uma cópia logo depois dele, que já fica selecionada. */
  const podeDuplicar = selecao.tipo === "pedaco" || selecao.tipo === "apoio" || selecao.tipo === "som" || (selecao.tipo === "efeito" && !RECEITAS[linha.efeitos.find((x) => x.id === selecao.id)?.receita ?? ""]?.inteira);
  function duplicarSelecao() {
    if (!podeDuplicar || !("id" in selecao)) return;
    const novo = fazer({ tipo: "duplicar", id: selecao.id });
    if (novo) setSelecao({ tipo: selecao.tipo as "pedaco" | "apoio" | "efeito" | "som", id: novo });
  }
  // tirar o fundo pela barra (04/10): do vídeo do trecho ou da tela de apoio selecionados
  const midiaDoSelecionado = selecao.tipo === "pedaco" ? linha.pedacos.find((x) => x.id === selecao.id)?.midia
    : selecao.tipo === "apoio" ? linha.apoios.find((x) => x.id === selecao.id)?.midia : undefined;
  const midiaSel = projeto.midias.find((m) => m.id === midiaDoSelecionado && m.tipo === "video");
  const apagarAntes = () => apagarAntesOuDepois("antes");
  const apagarDepois = () => apagarAntesOuDepois("depois");
  // narração pelo microfone (04/10, como o CapCut): grava a partir da agulha com o vídeo tocando sem som;
  // ao parar (ou o vídeo acabar), o áudio sobe ao projeto e entra na faixa Narração no ponto onde começou
  const [gravando, setGravando] = useState<{ t0: number; inicio: number } | null>(null);
  const [, setTique] = useState(0);
  const gravador = useRef<MediaRecorder | null>(null), pedindoMicrofone = useRef(false);
  // a gravação só existe aqui até o motor recebê-la: não enviou, fica na tela para tentar de novo ou baixar
  const [narracaoParada, setNarracaoParada] = useState<{ arquivo: File; t: number } | null>(null);
  async function mandarNarracao(n: { arquivo: File; t: number }) {
    setNarracaoParada(n); setEnviandoMidia(true);
    try {
      const id = await enviarMidia(n.arquivo);
      if (id) { setSoltosPendentes((l) => [...l, { midia: id, t: n.t }]); setNarracaoParada((x) => (x === n ? null : x)); }
      else if (saiu.current) toast.error("A narração que você gravou não foi enviada.", { duration: 60_000, action: { label: "Baixar", onClick: () => baixarArquivo(n.arquivo) } });
    } finally { setEnviandoMidia(false); }
  }
  // saiu do editor gravando: para e solta o microfone (o que já gravou sobe para a Mídia do vídeo)
  const saiu = useRef(false);
  useEffect(() => { saiu.current = false; return () => { saiu.current = true; if (gravador.current?.state === "recording") gravador.current.stop(); }; }, []);
  const temNarracao = !!gravando || !!narracaoParada;
  useEffect(() => {
    if (!temNarracao) return;
    const perguntar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", perguntar);
    return () => window.removeEventListener("beforeunload", perguntar);
  }, [temNarracao]);
  useEffect(() => { if (!gravando) return; const id = window.setInterval(() => setTique((x) => x + 1), 250); return () => window.clearInterval(id); }, [gravando]);
  useEffect(() => { if (gravando && !tocando && gravador.current?.state === "recording") gravador.current.stop(); }, [gravando, tocando]);
  async function gravarNarracao() {
    if (gravando) { if (gravador.current?.state === "recording") gravador.current.stop(); return; }
    if (narracaoParada) { setErro("Envie, baixe ou descarte a narração anterior antes de gravar outra."); return; }
    if (pedindoMicrofone.current) return; // dois cliques antes da permissão abriam duas gravações
    pedindoMicrofone.current = true;
    let fluxo: MediaStream;
    try { fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch { setErro("O microfone não foi liberado. Permita o microfone para o HS.OS e tente de novo."); return; }
    finally { pedindoMicrofone.current = false; }
    if (saiu.current) { fluxo.getTracks().forEach((x) => x.stop()); return; }
    const tipo = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((x) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.(x)) ?? "";
    let rec: MediaRecorder;
    try { rec = new MediaRecorder(fluxo, tipo ? { mimeType: tipo } : undefined); }
    catch { fluxo.getTracks().forEach((x) => x.stop()); setErro("Este navegador não grava áudio. Tente no Chrome."); return; }
    const partes: Blob[] = [];
    const t0 = tempoAgora();
    rec.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
    rec.onstop = async () => {
      fluxo.getTracks().forEach((x) => x.stop());
      gravador.current = null;
      setGravando(null);
      setTocando(false);
      const blob = new Blob(partes, { type: rec.mimeType || "audio/webm" });
      if (blob.size < 2000) return; // nada gravado
      const ext = /mp4/.test(blob.type) ? "m4a" : "webm";
      const arquivo = new File([blob], `narracao-${new Date().toTimeString().slice(0, 8).replace(/:/g, "")}.${ext}`, { type: blob.type });
      void mandarNarracao({ arquivo, t: t0 });
    };
    gravador.current = rec;
    rec.start(500);
    setGravando({ t0, inicio: Date.now() });
    player.current?.destravar();
    setTocando(true);
  }

  // ímã da linha do tempo: liga/desliga, lembrado neste navegador
  const [ima, setIma] = useState(() => { try { return localStorage.getItem("estudio-ima") !== "0"; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem("estudio-ima", ima ? "1" : "0"); } catch { /* sem storage */ } }, [ima]);
  /** Caber tudo: o zoom que mostra o vídeo inteiro na largura da linha do tempo. */
  function caberTudo() {
    const w = document.querySelector<HTMLElement>(".estudio-tl__rolagem")?.clientWidth ?? 800;
    setPx(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(((w - 24) / Math.max(1, linha.duracao)) * 10) / 10)));
  }

  // bloco de legenda selecionado: as palavras dele (para apagar a fala)
  const blocoSelecionado = useMemo(() => {
    if (selecao.tipo !== "legenda") return null;
    const blocos = blocosDoProjeto(projeto, linha);
    return blocos.find((b) => b.palavras.some((w) => w.pedaco === selecao.pedaco && w.de_midia === selecao.de_midia)) ?? null;
  }, [selecao, linha, projeto.conteudo]);
  // todos os blocos selecionados (o principal + os do shift/⌘ + clique), para mudar de lugar juntos (11/10)
  const blocosSelecionados = useMemo(() => {
    if (selecao.tipo !== "legenda") return [];
    const blocos = blocosDoProjeto(projeto, linha);
    const chaves = [{ pedaco: selecao.pedaco, de_midia: selecao.de_midia }, ...(selecao.mais ?? [])];
    return blocos.filter((b) => chaves.some((k) => b.palavras.some((w) => w.pedaco === k.pedaco && w.de_midia === k.de_midia)));
  }, [selecao, linha, projeto.conteudo]);
  // arrastar a legenda na prévia com blocos selecionados: só eles (padrão) ou a legenda toda
  const [legendaToda, setLegendaToda] = useState(false);
  const podeApagar = "id" in selecao || selecao.tipo === "musica" || !!blocoSelecionado;

  function apagarSelecao() {
    // apagar na faixa Voz silencia o trecho (a imagem fica); na Música, tira a trilha
    if (selecao.tipo === "voz") { fazer({ tipo: "volume", alvo: selecao.id, volume: 0 }); return; }
    if (selecao.tipo === "musica") { if (fazer({ tipo: "musica", musica: null }) !== null) setSelecao({ tipo: "projeto" }); return; }
    if ("id" in selecao) {
      // trecho do vídeo: sai com o que está nele (efeitos, sons, apoios); o resto anda junto, sem perder o som (08/10)
      if (fazer({ tipo: "remover", id: selecao.id, ...(selecao.tipo === "pedaco" ? { levar: true } : {}) }) !== null) setSelecao({ tipo: "projeto" });
      return;
    }
    // legenda: some só o texto daquele bloco; a fala, o vídeo e o resto ficam no mesmo lugar (08/10).
    // Cortar a fala do vídeo continua no painel da palavra ("Cortar esta palavra do vídeo").
    if (blocoSelecionado) {
      if (fazer({ tipo: "texto_do_bloco", palavras: blocoSelecionado.palavras.map((w) => ({ midia: w.midia, de: w.de_midia, texto: "" })) }) !== null) setSelecao({ tipo: "projeto" });
    }
  }

  // som: a faixa de voz inteira ou o pedaço selecionado
  const vozMuda = linha.pedacos.length > 0 && linha.pedacos.every((x) => x.volume === 0);
  const pedacoSel = selecao.tipo === "pedaco" ? linha.pedacos.find((x) => x.id === selecao.id) : undefined;
  const silenciarVoz = () => fazer({ tipo: "volume", alvo: "voz", volume: vozMuda ? 1 : 0 });
  const silenciarMusica = () => projeto.conteudo.musica && fazer({ tipo: "volume", alvo: "musica", volume: projeto.conteudo.musica.volume === 0 ? 0.25 : 0 });
  const silenciarPedaco = () => pedacoSel && fazer({ tipo: "volume", alvo: pedacoSel.id, volume: pedacoSel.volume === 0 ? 1 : 0 });
  const [gerando, setGerando] = useState(false);

  // o endereço da chave de agora: ela troca quando a antiga vence
  const vivoRef = useRef(servico); vivoRef.current = servico;
  const urlDaMidia = useCallback((arquivo: string) => `${servico}/proxy/${encodeURIComponent(arquivo)}`, [servico]);
  const [enviandoMidia, setEnviandoMidia] = useState(false);
  const [progressoDoEnvio, setProgressoDoEnvio] = useState<number | null>(null);
  // avisos da análise (vídeo sem som, que não baixou…)
  const [avisosDaAnalise, setAvisosDaAnalise] = useState<string[]>([]);
  const [verAvisos, setVerAvisos] = useState(false);
  const chaveDosAvisos = `estudio-avisos-vistos:${inicial.id}`;
  useEffect(() => {
    void pedir("avisos.json").then((r) => r?.json()).then((j) => {
      let vistos = false; try { vistos = localStorage.getItem(chaveDosAvisos) === "1"; } catch { /* sem storage */ }
      if (j?.ok && Array.isArray(j.avisos) && !vistos) setAvisosDaAnalise(j.avisos);
    }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez ao abrir
  }, [servico]);
  const fecharAvisos = () => { setAvisosDaAnalise([]); try { localStorage.setItem(chaveDosAvisos, "1"); } catch { /* sem storage */ } };
  const [filtroMidia, setFiltroMidia] = useState<"todos" | "video" | "imagem">("todos");
  /** Canto (ou lateral) puxado na prévia: aumenta/diminui o que está selecionado (kx, ky = escala na largura e na altura). */
  function escalar(alvo: { tipo: "legenda" | "efeito" | "janela" | "video"; id: string }, kx: number, ky: number) {
    const ent = (v: number, a: number, b: number) => Math.round(Math.max(a, Math.min(b, v)) * 1000) / 1000;
    const k = Math.sqrt(kx * ky);
    if (alvo.tipo === "legenda") {
      const e = estiloDoPedaco(projeto, projeto.conteudo.pedacos[0]?.id ?? "");
      const atual = presetEfetivo(e.preset, e.propriedades).legenda.tamanho;
      fazer({ tipo: "aplicar_estilo", alcance: { tipo: "projeto" }, propriedades: { legenda: { tamanho: Math.round(ent(atual * k, 24, 400)) } } });
      return;
    }
    if (alvo.tipo === "video") {
      const x = projeto.conteudo.pedacos.find((p) => p.id === alvo.id) ?? projeto.conteudo.apoios.find((a) => a.id === alvo.id);
      if (!x) return;
      const z = x.enquadramento, novo = ent(z.zoom * k, 1, 4);
      // puxar para dentro já em 1×: não muda nada; antes gravava um passo vazio sem explicar (auditoria 10/10)
      if (novo === z.zoom && (z.zoom_fim === undefined || ent(z.zoom_fim * k, 1, 4) === z.zoom_fim)) {
        setAviso({ texto: z.zoom <= 1 ? "O vídeo já está no tamanho original (1×), que é o mínimo. Puxe o canto para fora para dar zoom." : "O zoom máximo é 4×." });
        return;
      }
      fazer({ tipo: "enquadrar", alvo: alvo.id, enquadramento: { zoom: novo, ...(z.zoom_fim !== undefined ? { zoom_fim: ent(z.zoom_fim * k, 1, 4) } : {}) } });
      return;
    }
    const e = projeto.conteudo.efeitos.find((x) => x.id === alvo.id);
    if (!e || !RECEITAS[e.receita]) return;
    const pe = parametrosEfetivos(e.receita, e.parametros);
    if (alvo.tipo === "janela") {
      fazer({ tipo: "ajustar_efeito", id: e.id, parametros: { largura: ent(Number(pe.largura ?? 0.5) * kx, 0.2, 1), altura: ent(Number(pe.altura ?? 0.5) * ky, 0.2, 1) } });
      return;
    }
    // qualquer efeito: escala livre na largura e na altura (vale igual no vídeo final)
    fazer({ tipo: "ajustar_efeito", id: e.id, parametros: {
      escala_x: ent((Number(pe.escala_x) || 1) * kx, 0.1, 10), escala_y: ent((Number(pe.escala_y) || 1) * ky, 0.1, 10) } });
  }
  /** Vídeo arrastado na prévia (com zoom): muda o enquadramento (que parte da imagem fica na tela). */
  function moverVideo(id: string, dx: number, dy: number) {
    const x = projeto.conteudo.pedacos.find((p) => p.id === id) ?? projeto.conteudo.apoios.find((a) => a.id === id);
    if (!x) return;
    const z = x.enquadramento.zoom;
    if (z <= 1.001) { setAviso({ texto: "Para mover a imagem, dê zoom antes: puxe um canto da caixa na prévia." }); return; }
    const ent = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
    fazer({ tipo: "enquadrar", alvo: id, enquadramento: { foco_x: ent(x.enquadramento.foco_x - dx / (z - 1)), foco_y: ent(x.enquadramento.foco_y - dy / (z - 1)) } });
  }

  /** Efeito arrastado na prévia: vai para onde foi solto (deslocamento livre, vale igual no vídeo final). */
  function moverEfeito(id: string, dx: number, dy: number) {
    const e = projeto.conteudo.efeitos.find((x) => x.id === id);
    if (!e || !RECEITAS[e.receita]) return;
    const pe = parametrosEfetivos(e.receita, e.parametros);
    const r3 = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 1000) / 1000;
    fazer({ tipo: "ajustar_efeito", id, parametros: { desloc_x: r3((Number(pe.desloc_x) || 0) + dx), desloc_y: r3((Number(pe.desloc_y) || 0) + dy) } });
  }

  /** Parte solta de um efeito arrastada na prévia (06/10: o logo da chamada final): soma em <parte>_x / <parte>_y. */
  function moverParte(id: string, parte: string, dx: number, dy: number) {
    const e = projeto.conteudo.efeitos.find((x) => x.id === id);
    // cena animada (07/10): cada parte guarda o deslocamento em partes_motion { nome: [x, y] }
    if (e?.receita === "motion" && /^[a-z0-9_-]{1,30}$/i.test(parte)) {
      const atual = partesDoEfeito(e.parametros);
      const [x0, y0] = atual[parte] ?? [0, 0];
      const r3m = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 1000) / 1000;
      fazer({ tipo: "ajustar_efeito", id, parametros: { partes_motion: { ...atual, [parte]: [r3m(x0 + dx), r3m(y0 + dy)] } } });
      return;
    }
    if (!e || !RECEITAS[e.receita] || !/^[a-z]+$/.test(parte)) return;
    const pe = parametrosEfetivos(e.receita, e.parametros);
    const r3 = (x: number) => Math.round(Math.max(-0.5, Math.min(0.5, x)) * 1000) / 1000;
    fazer({ tipo: "ajustar_efeito", id, parametros: { [`${parte}_x`]: r3((Number(pe[`${parte}_x`]) || 0) + dx), [`${parte}_y`]: r3((Number(pe[`${parte}_y`]) || 0) + dy) } });
  }

  /** Imagem ou vídeo para os efeitos: salva o que está pendente, envia ao serviço e recebe a versão com a mídia nova. */
  async function enviarMidia(f: File): Promise<string | null> {
    if (!(await salvar())) { setErro(`Não enviei ${f.name}: seus ajustes ainda não foram salvos.`); return null; }
    // vídeos brutos de vários GB vão em pedaços (lib/video/envio.ts); a porcentagem aparece no + da Mídia
    setProgressoDoEnvio(0);
    try {
      const j = await enviarArquivo(`${vivoRef.current}/midia?nome=${encodeURIComponent(f.name)}&autor=${encodeURIComponent(autor)}`, f, setProgressoDoEnvio);
      try { receberVersao(lerProjeto(j.projeto)); } catch { /* a próxima olhada traz */ }
      return (j.midia as { id?: string } | undefined)?.id ?? null;
    } catch (e) {
      setErro(`Não consegui enviar ${f.name}: ${e instanceof Error ? e.message : SEM_RESPOSTA}`);
      return null;
    } finally { setProgressoDoEnvio(null); }
  }

  /** Efeito sonoro (06/10): um na agulha ou os automáticos; o serviço liga os sons no projeto e devolve a versão nova. */
  async function efeitoSonoro(rota: "som" | "sons-automaticos", corpo: Record<string, unknown>) {
    const j = await acionar(rota, corpo);
    if (!j.ok) setErro(`Não pus o som: ${j.erro ?? SEM_RESPOSTA}`);
  }

  /** Aplica o estilo de edição (o motor liga os sons que ele pede); devolve os passos gravados no histórico, para o
      "Desfazer" do experimentar voltar todos; vazio se não aplicou. */
  async function estiloDeEdicao(estilo: string): Promise<string[]> {
    const antes = new Set(projeto.historico.map((h) => h.id));
    const j = await acionar("estilo-de-edicao", { estilo });
    if (!j.ok) { setErro(`Não apliquei o estilo: ${j.erro ?? SEM_RESPOSTA}`); return []; }
    try {
      return lerProjeto(j.projeto).historico.filter((h) => !antes.has(h.id) && h.autor === autor && !h.desfeito && h.operacao !== "desfazer").map((h) => h.id);
    } catch { return []; }
  }

  // Experimentar um estilo de edição aplica de
  // verdade, no vídeo; a barra em cima da prévia deixa manter ou desfazer. Outro estilo desfaz o anterior antes.
  const [experimento, setExperimento] = useState<{ estilo: string; passos: string[] } | null>(null);
  // do mais novo para o mais antigo: os sons refeitos saem antes do estilo que os pôs
  const voltar = (passos: string[]) => { for (const id of [...passos].reverse()) fazer({ tipo: "desfazer", passo: id }); };
  async function experimentarEstilo(estilo: string) {
    if (experimento) { voltar(experimento.passos); setExperimento(null); }
    const passos = await estiloDeEdicao(estilo);
    if (passos.length) setExperimento({ estilo, passos });
  }
  function desfazerExperimento() {
    if (experimento) voltar(experimento.passos);
    setExperimento(null);
  }

  /** Música da biblioteca no vídeo: o motor liga o arquivo no projeto e já põe como trilha. */
  async function usarMusica(m: MusicaDaBiblioteca) {
    const j = await acionar("biblioteca/usar", { musica: m.id });
    if (!j.ok) setErro(`Não pus a música: ${j.erro ?? SEM_RESPOSTA}`);
  }

  // a janela escolhe nome, qualidade e trecho; quem avisa que ficou pronto é o vigia, em qualquer tela
  const [exportarAberta, setExportarAberta] = useState(false);
  const [andamentoAberto, setAndamentoAberto] = useState(false);
  const exportacao = useExportacao(projeto.id);
  const exportandoAgora = !!exportacao && (exportacao.fase === "fila" || exportacao.fase === "gerando");
  // o acompanhamento fica guardado no navegador: vai com o link de leitura, nunca com a chave de escrita do editor
  async function acompanhar(e: Omit<Parameters<typeof registrarExportacao>[0], "servico">) {
    const r = await linkNovoDe(e.projeto);
    if ("base" in r) registrarExportacao({ ...e, servico: r.base });
    else setAviso({ texto: "O vídeo está sendo gerado, mas não consigo mostrar o andamento agora. O final aparece na lista de vídeos." });
  }
  // abriu o editor com um final já na máquina (pedido por outra pessoa, outra aba, ou antes de recarregar): acompanha
  useEffect(() => {
    if (exportacao) return;
    let cancelado = false;
    void pedir("andamento.json").then((r) => r?.json()).then((a) => {
      if (cancelado) return;
      const rodando = a?.trabalho?.tipo === "final";
      const esperando = Array.isArray(a?.na_fila) && a.na_fila.some((x: { tipo?: string }) => x?.tipo === "final");
      if (rodando || esperando) void acompanhar({ projeto: projeto.id, nome: projeto.nome, desde: rodando && a.trabalho.desde ? a.trabalho.desde : Date.now(), duracao: linha.duracao });
    }).catch(() => {});
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir o projeto
  }, [projeto.id]);
  // clique duplo faz um pedido só: a trava vale já no primeiro clique, antes do próximo desenho
  const pedindo = useRef(false);
  async function gerarFinal(opcoes: OpcoesDeExportar) {
    if (pedindo.current) return;
    pedindo.current = true; setGerando(true); setExportarAberta(false);
    try {
      if (!(await salvar())) { setErro("Não exportei: seus ajustes ainda não foram salvos."); return; }
      const r = await pedirExportacao(vivoRef.current, opcoes);
      if (r.tipo !== "aceito") { setAviso({ texto: r.texto }); return; }
      await acompanhar({ projeto: projeto.id, nome: opcoes.nome, desde: Date.now(), duracao: opcoes.trecho ? opcoes.trecho.ate - opcoes.trecho.de : linha.duracao });
      setAndamentoAberto(true);
    } finally { pedindo.current = false; setGerando(false); }
  }

  // looks de cor da equipe: sem resposta da API, o "salvar" some
  const [looksDaEquipe, setLooksDaEquipe] = useState<LookDaEquipe[]>([]);
  const [looksDisponiveis, setLooksDisponiveis] = useState(false);
  useEffect(() => {
    let vivo = true;
    api<{ looks: LookDaEquipe[] }>("/estudio/looks").then((r) => { if (vivo) { setLooksDaEquipe(r.looks); setLooksDisponiveis(true); } }).catch(() => { /* segue com os looks de fábrica */ });
    return () => { vivo = false; };
  }, []);
  async function salvarLook(nome: string, grade: Grade): Promise<boolean> {
    try {
      const look = await api<LookDaEquipe>("/estudio/looks", { method: "POST", body: JSON.stringify({ nome, grade }) });
      setLooksDaEquipe((l) => [...l, look]);
      fazer({ tipo: "aplicar_estilo", alcance: { tipo: "projeto" }, propriedades: { imagem: { look: `equipe:${look.id}`, ...grade } } });
      setAviso({ texto: `Look "${nome}" salvo para a equipe.` });
      return true;
    } catch (e) { setErro(`Não consegui salvar o look: ${e instanceof Error ? e.message : "sem resposta"}`); return false; }
  }

  // presets e modelos de cena salvos pela equipe: moram na máquina de vídeo e valem para todos os vídeos
  const [presetsDaEquipe, setPresetsDaEquipe] = useState<EstiloDeVideo[]>([]);
  const [modelosSalvos, setModelosSalvos] = useState<ModeloSalvo[]>([]);
  const carregarPresets = useCallback(async () => {
    const j = await pedir("presets.json").then((r) => r?.json()).catch(() => null);
    if (j?.ok && Array.isArray(j.presets)) setPresetsDaEquipe(j.presets);
  }, [pedir]);
  useEffect(() => {
    void carregarPresets();
    void pedir("modelos-motion.json").then((r) => r?.json()).then((j) => { if (j?.ok && Array.isArray(j.modelos)) setModelosSalvos(j.modelos); }).catch(() => { /* a aba fica só com os modelos de fábrica */ });
  }, [carregarPresets, pedir]);
  async function mexerNosPresets(corpo: Record<string, unknown>): Promise<string | null> {
    const j = await acionar("presets", corpo);
    if (!j.ok) return j.erro ?? SEM_RESPOSTA;
    await carregarPresets();
    return null;
  }
  async function salvarModeloMotion(efeitoId: string, nome: string, descricao: string): Promise<boolean> {
    const e = projeto.conteudo.efeitos.find((x) => x.id === efeitoId);
    if (!e) return false;
    const cena = cenaDoEfeito(e.parametros ?? {});
    const porCima = e.parametros?.por_cima === true || e.parametros?.por_cima === "sim" || (!e.parametros?.codigo && !!cena.modelo?.porCima);
    const j = await acionar("modelos-motion", { nome, descricao, duracao: e.duracao, por_cima: porCima, codigo: cena.codigo, campos: cena.campos });
    const modelo = (j as { modelo?: ModeloSalvo }).modelo;
    if (!j.ok || !modelo) { setErro(`Não consegui salvar o modelo: ${j.erro ?? SEM_RESPOSTA}`); return false; }
    setModelosSalvos((l) => [...l.filter((m) => m.id !== modelo.id), modelo]);
    setAviso({ texto: `Modelo "${nome}" salvo. Está em Motion → Modelos salvos, e a Cora já pode usar.` });
    return true;
  }
  // cenas que a Cora escreveu neste vídeo: aparecem na aba Motion para reaproveitar
  const cenasDaCora = useMemo(() => projeto.conteudo.efeitos
    .filter((e) => e.receita === "motion" && typeof e.parametros?.codigo === "string" && e.parametros.codigo.trim() && !e.parametros.nome_modelo)
    .map((e, i) => {
      const { partes_motion: _partes, ...p } = e.parametros as Record<string, unknown>;
      const texto = (Array.isArray(p.campos_motion) ? p.campos_motion as { tipo?: string; valor?: string }[] : []).find((c) => c.tipo === "texto" && c.valor)?.valor;
      return { id: e.id, nome: texto ? String(texto).replace(/[|/]/g, " ").slice(0, 28) : `Cena ${i + 1}`, parametros: p, duracao: e.duracao, porCima: p.por_cima === true || p.por_cima === "sim" };
    }), [projeto.conteudo.efeitos]);

  // efeito do catálogo: na agulha (clique) ou onde foi solto (arrasto)
  function adicionarEfeito(receita: string, t: number, parametros: Record<string, unknown> = {}, camada?: number) {
    const r = RECEITAS[receita];
    if (!r || !linha.pedacos.length) return;
    const ini = Math.max(0, Math.min(linha.duracao - 0.3, t));
    const p = linha.pedacos.find((x) => ini >= x.inicio && ini < x.fim) ?? linha.pedacos[0];
    // cena animada, modelo salvo e animação do catálogo entram com a duração deles
    const padrao = receita === "motion" ? MODELOS_DE_MOTION[String(parametros.modelo)]?.duracao ?? modelosSalvos.find((m) => m.nome === parametros.nome_modelo)?.duracao ?? r.duracao
      : receita === "cena-pronta" && ehDoCatalogo(parametros.cena) ? duracaoDaAnimacao(parametros.cena) : r.duracao;
    const duracao = r.inteira ? 1 : Math.max(0.3, Math.min(padrao, linha.duracao - ini));
    // preset "Título atrás de você": os efeitos dele já entram atrás da pessoa
    const estiloAtual = ESTILOS_DE_VIDEO[projeto.conteudo.estilo.video ?? ""];
    if (estiloAtual?.atrasDaPessoa && estiloAtual.efeitos.includes(receita) && podeIrAtras(receita) && parametros.atras_da_pessoa === undefined) parametros = { ...parametros, atras_da_pessoa: true };
    // colagem: entra com o fundo de papel atrás da pessoa (com o contorno branco), no mesmo trecho
    if (receita === "motion" && parametros.modelo === "colagem") {
      const onde = { tipo: "efeito" as const, ancora: p.id, deslocamento: Math.max(0, ini - p.inicio), duracao, receita };
      fazerVarias([{ ...onde, parametros: { modelo: "colagem_fundo", atras_da_pessoa: "sim", contorno_pessoa: "sim" } }, { ...onde, parametros, ...(camada !== undefined ? { camada } : {}) }]);
      setAba("efeito");
      return;
    }
    const id = fazer({ tipo: "efeito", ancora: p.id, deslocamento: Math.max(0, ini - p.inicio), duracao, receita, parametros, ...(camada !== undefined && !r.inteira ? { camada } : {}) });
    if (id) { setSelecao({ tipo: "efeito", id }); setAba("efeito"); }
  }

  // por o vídeo do catálogo como tela de apoio onde foi solto
  function soltarMidia(midiaId: string, t0: number, camada?: number, m = projeto.midias.find((x) => x.id === midiaId)) {
    if (!m) return;
    const t = Math.max(0, Math.min(linha.duracao - 0.5, t0));
    // imagem (03/10): vira uma camada de imagem livre por cima do vídeo (PNG transparente fica recortado), 3 s;
    // 04/10: na camada onde foi solta (ou numa nova, na faixa "solte aqui")
    if (m.tipo === "imagem") { adicionarEfeito("imagem", t, { midia: m.id }, camada); return; }
    // áudio (04/10): vira narração na faixa Narração, onde foi solto (música de fundo continua pela aba Trilhas)
    if (m.tipo === "audio") {
      if (!linha.pedacos.length) { setAviso({ texto: "Ponha primeiro um vídeo na linha do tempo." }); return; }
      const pa = linha.pedacos.find((x) => t >= x.inicio && t < x.fim) ?? linha.pedacos[0];
      const id = fazer({ tipo: "por_som", ancora: pa.id, deslocamento: Math.max(0, t - pa.inicio), midia: m.id, de: 0, ate: Math.max(0.2, m.duracao || 1) });
      if (id) setSelecao({ tipo: "som", id });
      return;
    }
    const p = linha.pedacos.find((x) => t >= x.inicio && t < x.fim) ?? linha.pedacos[0];
    // vídeo analisado e ainda sem montagem: não há onde apoiar; o primeiro vira o trecho
    if (!p) { const novo = fazer({ tipo: "inserir_trecho", midia: m.id, nova_cena: m.nome ?? "Trecho novo" }); if (novo) setSelecao({ tipo: "pedaco", id: novo }); return; }
    const dur = Math.min(3, m.duracao);
    const id = fazer({ tipo: "por_apoio", ancora: p.id, deslocamento: t - p.inicio, midia: m.id, de: 0, ate: dur, motivo: "posta à mão" });
    if (id) setSelecao({ tipo: "apoio", id });
  }

  // tirar o fundo (04/10): estado de cada vídeo no serviço; com o fundo tirado, a prévia usa a cópia com o molde embaixo
  const [recortes, setRecortes] = useState<Record<string, EstadoDoRecorte>>({});
  const carregarRecortes = useCallback(async () => {
    const j = await pedir("recortes.json").then((r) => r?.json()).catch(() => null);
    if (j?.ok) setRecortes((a) => (JSON.stringify(a) === JSON.stringify(j.recortes) ? a : j.recortes));
    setRecortesLidos(true);
  }, [pedir]);
  const [recortesLidos, setRecortesLidos] = useState(false);
  const recortando = Object.values(recortes).some((r) => r.estado === "rodando" || r.estado === "na_fila");
  useEffect(() => {
    void carregarRecortes();
    const id = window.setInterval(() => { if (!relogioDaPrevia.tocando) void carregarRecortes(); }, recortando ? 3000 : 30000); // tocando, espera
    return () => window.clearInterval(id);
  }, [carregarRecortes, recortando]);
  async function tirarFundo(midia: string) {
    const j = await acionar("recorte", { midia });
    // a mensagem do serviço é escrita para o agente: na tela, a versão para a pessoa
    if (!j.ok) { setErro(/nenhum efeito usa a pessoa recortada|nada para recortar/.test(String(j.erro ?? "")) ? "Tirar o fundo serve para pôr um efeito atrás da pessoa. Ponha um efeito neste trecho, ligue “Atrás da pessoa” na aba Efeito e tire o fundo por lá." : `Não deu para tirar o fundo: ${j.erro ?? SEM_RESPOSTA}`); return; }
    void carregarRecortes();
  }
  const fundoSel = midiaSel ? recortes[midiaSel.arquivo] : undefined;
  // efeitos atrás da pessoa sem o fundo tirado (15/10): aviso na prévia e selo na linha do tempo (só com o serviço, que recorta)
  const pendentes = useMemo(() => (recortesLidos ? fundosPendentes(projeto, linha, recortes) : []), [recortesLidos, projeto, linha, recortes]);
  const seloDoFundo = useMemo(() => Object.fromEntries(pendentes.map((p) => [p.efeito, { andando: p.recortando, pct: p.pct }])), [pendentes]);
  // tocando, o aviso segue a agulha pelo relógio e só redesenha quando entra ou sai de um trecho pendente
  const [pendenteTocando, setPendenteTocando] = useState(-1);
  useEffect(() => {
    if (!tocando || !pendentes.length) return;
    return relogioDaPrevia.ouvir((t) => setPendenteTocando(pendentes.findIndex((p) => t >= p.inicio && t < p.fim)));
  }, [tocando, pendentes]);
  const pendenteNaAgulha = tocando ? pendentes[pendenteTocando] : pendentes.find((p) => tempo >= p.inicio && tempo < p.fim);
  const empilhados = useMemo(() => new Set(Object.entries(recortes).filter(([, r]) => r.estado === "pronto").map(([a]) => a)), [recortes]);
  const urlDaVozLimpa = useCallback((arquivo: string, voz: { voz_clara: boolean; nivelar: boolean; velocidade?: number }) =>
    `${servico}/limpa/${encodeURIComponent(arquivo)}?vc=${voz.voz_clara ? 1 : 0}&nv=${voz.nivelar ? 1 : 0}${voz.velocidade && voz.velocidade !== 1 ? `&vel=${voz.velocidade.toFixed(2)}` : ""}`, [servico]);
  const urlDaPreviaNoServidor = useCallback((arquivo: string) => (empilhados.has(arquivo) ? `${servico}/proxy-recorte/${encodeURIComponent(arquivo)}` : urlDaMidia(arquivo)), [servico, empilhados, urlDaMidia]);
  // cópia local (11/10): a prévia toca o vídeo leve guardado no computador (salto da agulha de ~2 s para ~15 ms).
  // Sem ela, toca do servidor e baixa em segundo plano; a troca só acontece com o vídeo parado.
  const [copias, setCopias] = useState<Record<string, string>>({});
  const copiasProntas = useRef<Record<string, string>>({});
  const tocandoRef = useRef(tocando);
  tocandoRef.current = tocando;
  // só depois de saber quais vídeos têm o fundo tirado (senão baixava a cópia comum e depois a com o molde), e não a
  // de um vídeo que está tirando o fundo agora (a cópia dele vai mudar)
  // 11/10 (travava ao abrir pelo link do chat): baixava a cópia de TODOS os vídeos do projeto ao mesmo tempo,
  // disputando a internet com a própria prévia. Agora: só os que estão na linha do tempo, um por vez, e começando
  // alguns segundos depois de abrir (a prévia carrega primeiro, pelo servidor).
  const midiasEmUso = useMemo(() => {
    const c = projeto.conteudo, ids = new Set<string>([...c.pedacos.map((x) => x.midia), ...c.apoios.map((x) => x.midia)]);
    for (const e of c.efeitos) { const m = (e.parametros as Record<string, unknown> | undefined)?.midia; if (typeof m === "string") ids.add(m); }
    return ids;
  }, [projeto.conteudo]);
  const videosDoProjeto = useMemo(() => projeto.midias
    .filter((m) => m.tipo === "video" && midiasEmUso.has(m.id) && !["rodando", "na_fila"].includes(recortes[m.arquivo]?.estado ?? ""))
    .map((m) => urlDaPreviaNoServidor(m.arquivo)).filter((u): u is string => !!u && !!chaveDaCopia(u)).join("\n"), [projeto.midias, midiasEmUso, urlDaPreviaNoServidor, recortes]);
  const videosDaPreviaLista = useMemo(() => videosDoProjeto.split("\n").filter(Boolean), [videosDoProjeto]);
  const filaDasCopias = useRef(false);
  // 12/10: a cópia que já está guardada entra desde o começo. Antes o editor abria pelo servidor e trocava cada vídeo
  // pela cópia depois de 6 s, um por um, e cada troca travava a página (1 s no vídeo sem fundo, 0,2–0,4 s nos apoios).
  // Até conferir (no máximo 2,5 s), o player espera em vez de começar pelo servidor; a fila de 6 s fica só para baixar.
  const [conferidas, setConferidas] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setConferidas(true), 2500); return () => window.clearTimeout(id); }, []);
  useEffect(() => {
    if (conferidas) return;
    if (!recortesLidos) return;
    let vivo = true;
    const lista = videosDoProjeto.split("\n").filter(Boolean);
    void Promise.all(lista.map(async (u) => {
      if (copiasProntas.current[u]) return;
      try { const { agora } = await copiaLocal(u, { baixar: false }); if (agora) copiasProntas.current[u] = agora.url; } catch { /* segue pelo servidor */ }
    })).then(() => {
      if (!vivo) return;
      setCopias({ ...copiasProntas.current }); setConferidas(true);
    });
    return () => { vivo = false; };
  }, [conferidas, recortesLidos, videosDoProjeto]);
  useEffect(() => {
    if (!recortesLidos) return;
    let vivo = true;
    const lista = videosDoProjeto.split("\n").filter(Boolean);
    const id = window.setTimeout(async () => {
      if (filaDasCopias.current) return; // já há uma fila andando; a próxima mudança retoma
      filaDasCopias.current = true;
      try {
        for (const u of lista) {
          if (!vivo) break;
          if (copiasProntas.current[u]) continue;
          try {
            const { agora, pronta } = await copiaLocal(u);
            const c = agora ?? (pronta ? await pronta : null);
            if (!c) continue;
            copiasProntas.current[u] = c.url;
            if (!tocandoRef.current) setCopias({ ...copiasProntas.current });
          } catch { /* sem cópia local: segue pelo servidor */ }
        }
      } finally { filaDasCopias.current = false; }
    }, 6000);
    return () => { vivo = false; window.clearTimeout(id); };
  }, [videosDoProjeto, recortesLidos]);
  // a que ficou pronta durante o play entra quando parar
  useEffect(() => { if (!tocando && Object.keys(copiasProntas.current).length !== Object.keys(copias).length) setCopias({ ...copiasProntas.current }); }, [tocando, copias]);
  const urlDaPrevia = useCallback((arquivo: string) => {
    const u = urlDaPreviaNoServidor(arquivo);
    if (u && copias[u]) return copias[u];
    return !conferidas && u && chaveDaCopia(u) ? undefined : u; // ainda conferindo a cópia: não começa pelo servidor
  }, [urlDaPreviaNoServidor, copias, conferidas]);

  // transições (04/10, aba própria): onde o clique põe — o trecho selecionado (não o primeiro) ou o corte mais perto da agulha
  const corteAlvoEm = (t: number) => {
    const ps = linha.pedacos;
    if (ps.length < 2) return null;
    const sel = selecao.tipo === "pedaco" ? ps.findIndex((x) => x.id === selecao.id) : -1;
    if (sel > 0) return { id: ps[sel].id, inicio: ps[sel].inicio, selecionado: true };
    const perto = ps.slice(1).reduce((a, b) => (Math.abs(b.inicio - t) < Math.abs(a.inicio - t) ? b : a));
    return { id: perto.id, inicio: perto.inicio, selecionado: false };
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- corteAlvoEm só lê linha e seleção
  const corteAlvo = useMemo(() => corteAlvoEm(tempo), [linha.pedacos, selecao, tempo]);
  const transicoesEmUso = useMemo(() => {
    const n: Record<string, number> = {};
    linha.pedacos.slice(1).forEach((x) => { const t = x.transicao?.tipo ?? "corte"; n[t] = (n[t] ?? 0) + 1; });
    return n;
  }, [linha.pedacos]);
  function porTransicao(pedaco: string, tipo: string) {
    fazer({ tipo: "transicao", pedaco, transicao: tipo === "corte" ? null : { tipo, duracao: TRANSICOES[tipo].duracao } });
  }

  // mídias que já estão na linha do tempo (selo "Adicionado" na grade)
  const midiasNaLinha = useMemo(() => {
    const c = projeto.conteudo, ids = new Set<string>();
    c.pedacos.forEach((p) => ids.add(p.midia)); c.apoios.forEach((a) => ids.add(a.midia));
    c.efeitos.forEach((e) => { for (const v of Object.values(e.parametros ?? {})) if (typeof v === "string") ids.add(v); });
    if (c.musica) ids.add(c.musica.midia);
    return ids;
  }, [projeto.conteudo]);
  // capa da grade: o quadro de ~1 s da tira de quadros (a mesma da linha do tempo; sem <video> por cartão)
  const tiraDaCapa = useTiras(servico, useMemo(() => projeto.midias.filter((m) => m.tipo === "video").map((m) => m.arquivo), [projeto.midias]));
  const capaDe = (m: Projeto["midias"][number]): React.CSSProperties | null => {
    const t = m.tipo === "video" ? tiraDaCapa(m.arquivo) : undefined;
    if (!t) return null;
    const k = Math.min(t.quadros - 1, Math.floor(Math.min(1, m.duracao / 2) / t.passo));
    // o elemento tem a proporção do quadro e cobre o cartão quadrado (centro), como o CapCut
    const deitado = t.largura > t.altura;
    return { position: "absolute", aspectRatio: `${t.largura} / ${t.altura}`, ...(deitado ? { height: "100%", width: "auto", left: "50%", top: 0, transform: "translateX(-50%)" } : { width: "100%", height: "auto", top: "50%", left: 0, transform: "translateY(-50%)" }),
      backgroundImage: `url(${t.url})`, backgroundSize: `${t.quadros * 100}% 100%`, backgroundPosition: `${t.quadros > 1 ? (k / (t.quadros - 1)) * 100 : 0}% 0` };
  };
  const fmtCurto = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  const faixaDeVideo = (x: number, y: number) => document.elementsFromPoint(x, y).some((el) => (el as HTMLElement).closest?.('[data-faixa="video"]'));
  // arrastando algo para a linha do tempo (mostra a "camada nova") e arquivos do computador esperando a versão nova do projeto
  const [soltandoNaLinha, setSoltandoNaLinha] = useState(false);
  const [soltosPendentes, setSoltosPendentes] = useState<{ midia: string; t: number; camada?: number }[]>([]);
  useEffect(() => {
    if (!soltosPendentes.length) return;
    const prontos = soltosPendentes.filter((x) => projeto.midias.some((m) => m.id === x.midia));
    if (!prontos.length) return;
    setSoltosPendentes((l) => l.filter((x) => !prontos.includes(x)));
    for (const x of prontos) soltarMidia(x.midia, x.t, x.camada);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roda quando chega a versão com a mídia nova
  }, [projeto.midias, soltosPendentes]);

  // o player ocupa o espaço que o painel do meio tiver (a pessoa redimensiona os painéis)
  const palco = useRef<HTMLDivElement>(null);
  const [caixa, setCaixa] = useState({ w: 360, h: 400 });
  useEffect(() => {
    const el = palco.current;
    if (!el) return;
    const ob = new ResizeObserver(([e]) => setCaixa({ w: e.contentRect.width, h: e.contentRect.height }));
    ob.observe(el);
    return () => ob.disconnect();
  }, []);
  // fundo das amostras de legenda: o quadro que está no player agora (o vídeo vem com CORS, o canvas não fica "sujo")
  // tirado uma vez ao abrir o catálogo (não a cada quadro do vídeo)
  const [fundoDasAmostras, setFundoDasAmostras] = useState<string | null>(null);
  // a pessoa recortada do mesmo quadro (16/10), quando o vídeo tem o fundo tirado: a miniatura dos efeitos que vão atrás
  // da pessoa (órbita, paredes) desenha o efeito por baixo dela, como no vídeo
  const [pessoaDasAmostras, setPessoaDasAmostras] = useState<string | null>(null);
  useEffect(() => {
    if (catalogo === "midia" || catalogo === "sons") return;
    const id = window.setTimeout(() => {
      // o quadro direto do vídeo da fala (o canvas do player pode estar sendo redesenhado)
      try {
        // o vídeo que toca direto da pasta do app (0.8.16) não deixa ler a imagem: tenta o próximo
        for (const v of [...document.querySelectorAll<HTMLVideoElement>(".estudio-player video")].filter((x) => x.readyState >= 2 && x.videoWidth)) {
          // vídeo com o fundo tirado vem com o molde embaixo: a imagem é a metade de cima
          const alt = v.dataset.empilhado ? v.videoHeight / 2 : v.videoHeight;
          const c = document.createElement("canvas"); c.width = 270; c.height = Math.round(270 * alt / v.videoWidth);
          c.getContext("2d")?.drawImage(v, 0, 0, v.videoWidth, alt, 0, 0, c.width, c.height);
          try {
            setFundoDasAmostras(c.toDataURL("image/jpeg", 0.7));
            let pessoa: string | null = null;
            if (v.dataset.empilhado) {
              // molde na metade de baixo: branco = pessoa; vira a transparência da imagem
              const m = document.createElement("canvas"); m.width = c.width; m.height = c.height;
              const mx = m.getContext("2d"), cx = c.getContext("2d");
              if (mx && cx) {
                mx.drawImage(v, 0, alt, v.videoWidth, alt, 0, 0, m.width, m.height);
                const img = cx.getImageData(0, 0, c.width, c.height), molde = mx.getImageData(0, 0, m.width, m.height);
                for (let i = 0; i < img.data.length; i += 4) img.data[i + 3] = molde.data[i];
                cx.putImageData(img, 0, 0);
                pessoa = c.toDataURL("image/png");
              }
            }
            setPessoaDasAmostras(pessoa);
            return;
          } catch { /* imagem fechada: próximo */ }
        }
        setFundoDasAmostras(null); setPessoaDasAmostras(null);
      } catch { setFundoDasAmostras(null); setPessoaDasAmostras(null); }
    }, 300);
    return () => window.clearTimeout(id);
  }, [catalogo]);
  const proporcao = projeto.saida.largura / projeto.saida.altura;
  const largPlayer = Math.max(120, Math.floor(Math.min(caixa.w - 24, (caixa.h - 24) * proporcao)));
  const passos = [...projeto.historico].reverse();
  // a conversa ao lado: a Cora recebe o ponto e o que está marcado, e lê a versão que está na tela
  const [conversaAberta, setConversaAberta] = useState(() => localStorage.getItem(CONVERSA_ABERTA) === "1");
  const abrirConversa = (sim: boolean) => { setConversaAberta(sim); localStorage.setItem(CONVERSA_ABERTA, sim ? "1" : "0"); };
  const onde = useRef({ tempo, selecao, linha, projeto, blocoSelecionado }); onde.current = { tempo, selecao, linha, projeto, blocoSelecionado };
  const contextoDoEnvio = useCallback(async (): Promise<string | null> => {
    // o ponto é o de quando a pessoa enviou, não o de depois de salvar com o vídeo tocando
    const agulha = relogioDaPrevia.agora(onde.current.tempo);
    if (!(await salvar())) return null;
    // o que está marcado, só depois: ao juntar com a versão de outra pessoa, o item criado aqui pode ter mudado de id
    const { selecao: s, linha: l, projeto: p, blocoSelecionado: bloco } = onde.current;
    let selecionado: string | undefined;
    if (s.tipo === "pedaco") {
      const x = l.pedacos.find((q) => q.id === s.id), cena = p.conteudo.cenas.find((c) => c.id === x?.cena);
      selecionado = x ? `pedaço ${x.id}${cena ? ` da cena "${cena.nome}"` : ""} (${x.midia} ${x.de.toFixed(2)}–${x.ate.toFixed(2)}s)` : `pedaço ${s.id}`;
    } else if (s.tipo === "apoio") selecionado = `tela de apoio ${s.id}`;
    else if (s.tipo === "efeito") selecionado = `efeito ${s.id}`;
    else if (s.tipo === "nota") selecionado = `nota ${s.id}`;
    else if (s.tipo === "legenda" && bloco) selecionado = `legenda "${bloco.palavras.map((x) => x.texto).join(" ")}" (${bloco.palavras[0].midia} a partir de ${bloco.palavras[0].de_midia.toFixed(2)}s)`;
    return montarContextoDoEstudio({ projeto: p.id, nome: p.nome, agulha, selecionado });
  }, [salvar]);

  const sair = async () => { if (temNarracao && !(await confirmar({ titulo: "Sair e perder a narração?", texto: "A narração gravada ainda não foi enviada para a máquina de vídeo.", acao: "Sair assim mesmo", perigo: true }))) return; if (estado === "sem_acesso" || await salvar() || await confirmar({ titulo: "Sair sem salvar?", texto: "A máquina de vídeo não respondeu. Os últimos ajustes ficam neste navegador e voltam quando você abrir o vídeo de novo aqui.", acao: "Sair assim mesmo", perigo: true })) aoSair(); };


  return (
    <div className="dark estudio">
      <JanelaDeConfirmar />
      <header className="estudio-topo">
        <button type="button" className="estudio-link" title="Voltar ao Estúdio (salva antes)" aria-label="Voltar ao Estúdio" onClick={() => void sair()}><ArrowLeft size={15} /></button>
        <NomeDoVideo nome={projeto.nome} onTrocar={(nome) => fazer({ tipo: "renomear", nome })} />
        <ReguaDasEtapas etapa={etapaViva} />
        <span className="estudio-topo__quem">{new Set(projeto.historico.map((h) => h.autor)).size > 1 ? "editado por " + [...new Set(projeto.historico.map((h) => nomeDoAutor(h.autor)))].join(" e ") : ""}</span>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={ed.desfazer} disabled={!ed.podeDesfazer} title="Desfazer (Ctrl+Z). Até 10 passos; para voltar mais, veja o histórico no rodapé" aria-label="Desfazer"><Undo2 size={15} /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={ed.refazer} disabled={!ed.podeRefazer} title="Refazer (Ctrl+Shift+Z)" aria-label="Refazer"><Redo2 size={15} /></Button>
        {ed.avisoDoDesfazer && (
          <span className="estudio-topo__aviso" role="status">
            O próximo desfazer é de <b>{nomeDoAutor(ed.avisoDoDesfazer.autor)}</b>: {ed.avisoDoDesfazer.resumo}. Aperte de novo para desfazer.
            <button type="button" onClick={ed.esquecerAviso} aria-label="Fechar aviso">×</button>
          </span>
        )}
        {estado === "falhou"
          ? <Button variant="ghost" size="sm" className="h-8 text-destructive" onClick={() => void salvar()} title="A máquina de vídeo não respondeu. Seus ajustes continuam aqui.">Não salvou · tentar de novo</Button>
          : <span className={`estudio-topo__salvo ${estado === "sem_acesso" ? "text-destructive" : ""}`} aria-live="polite">{estado === "sem_acesso" ? "Sem acesso" : estado === "salvando" ? "Salvando…" : "Salvo"}</span>}
        <Button variant="ghost" size="sm" className={`h-8 gap-1.5 ${conversaAberta ? "text-primary" : ""}`} aria-pressed={conversaAberta} onClick={() => abrirConversa(!conversaAberta)} title="Pedir ajustes à Cora sem sair do vídeo"><MessageSquare size={14} /> Cora</Button>
        <SeloDeExportacao projeto={projeto.id} aoAbrir={() => setAndamentoAberto(true)} />
        <Button size="sm" className="h-8 gap-1.5" onClick={() => (exportandoAgora ? setAndamentoAberto(true) : setExportarAberta(true))} disabled={gerando || estado === "sem_acesso"}
          title="Escolha nome, qualidade e trecho; a máquina de vídeo gera o arquivo">
          <Download size={14} /> {gerando ? "Pedindo…" : exportandoAgora ? "Ver andamento" : "Exportar vídeo"}
        </Button>
        <JanelaDeAndamento projeto={projeto.id} aberta={andamentoAberto} aoFechar={() => setAndamentoAberto(false)} />
        {exportarAberta && (
          <JanelaDeExportar aberta aoFechar={() => setExportarAberta(false)} nomeInicial={projeto.nome || "video"} duracao={linha.duracao} agulha={tempo}
            largura={projeto.saida.largura} altura={projeto.saida.altura} aoExportar={(o) => void gerarFinal(o)} />
        )}
      </header>

      {erro && <div className="estudio-aviso" role="alert"><span>{erro}</span><button type="button" aria-label="Fechar" onClick={() => setErro(null)}>×</button></div>}
      {narracaoParada && !enviandoMidia && (
        <div className="estudio-aviso" role="alert">
          <span>A narração que você gravou ainda não foi enviada.</span>
          <Button size="sm" variant="secondary" className="h-7" onClick={() => void mandarNarracao(narracaoParada)}>Tentar de novo</Button>
          <Button size="sm" variant="ghost" className="h-7" onClick={() => baixarArquivo(narracaoParada.arquivo)}>Baixar</Button>
          <button type="button" aria-label="Descartar a narração" title="Descartar a narração" onClick={() => setNarracaoParada(null)}>×</button>
        </div>
      )}
      {estado === "sem_acesso" && <div className="estudio-aviso" role="alert"><span>Você não tem mais acesso a este vídeo, ou ele foi apagado. O que você mudou agora não será gravado.</span></div>}
      {avisosDaAnalise.length > 0 && (
        <div className="estudio-aviso estudio-aviso--info" role="status">
          <span>
            <b>Na análise:</b> {avisosDaAnalise.length === 1 ? avisosDaAnalise[0] : `${avisosDaAnalise.length} avisos: `}
            {avisosDaAnalise.length > 1 && (verAvisos
              ? <>{avisosDaAnalise.map((a, i) => <span key={i} style={{ display: "block" }}>· {a}</span>)}</>
              : <button className="estudio-link" style={{ textDecoration: "underline" }} onClick={() => setVerAvisos(true)}>ver quais</button>)}
          </span>
          <button onClick={fecharAvisos} aria-label="Fechar">×</button>
        </div>
      )}
      {aviso && (
        <div className="estudio-aviso estudio-aviso--info" role="status">
          <span>{aviso.texto}</span>
          <button onClick={() => setAviso(null)} aria-label="Fechar">×</button>
        </div>
      )}

      <div className="estudio-lado">
      <ResizablePanelGroup direction="vertical" autoSaveId="estudio-vertical" className="estudio-corpo">
        <ResizablePanel defaultSize={58} minSize={25}>
          <ResizablePanelGroup direction="horizontal" autoSaveId="estudio-horizontal">
            <ResizablePanel id="catalogo" order={1} defaultSize={20} minSize={12} maxSize={34} className="estudio-cat">
              <nav className="estudio-cat__ferr" aria-label="Catálogo">
                {ABAS.map(([k, n, Icone]) => (
                  <button key={k} className={catalogo === k ? "is-on" : ""} onClick={() => setCatalogo(k)} aria-pressed={catalogo === k}>
                    <Icone size={17} /><span>{n}</span>
                  </button>
                ))}
              </nav>
              <div className="estudio-cat__lista" ref={listaDoCatalogo}>
                <div className="estudio-cat__cab">
                  <b>{TITULOS[catalogo][0]}</b><small>{TITULOS[catalogo][1]}</small>
                  {catalogo === "midia" && (
                    <label className="estudio-cat__mais" title="Adicionar vídeo, imagem ou áudio ao projeto">
                      {enviandoMidia ? <span className="estudio-cat__girando" /> : <Plus size={15} />}
                      {progressoDoEnvio !== null && <span className="estudio-cat__envio" aria-live="polite">{Math.round(progressoDoEnvio * 100)}%</span>}
                      <input type="file" multiple className="sr-only" aria-label="Adicionar mídia" accept="video/mp4,video/quicktime,image/jpeg,image/png,image/webp,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav"
                        onChange={async (e) => {
                          const lista = e.target.files ? Array.from(e.target.files) : [];
                          const alvo = e.target;
                          setEnviandoMidia(true);
                          try { for (const f of lista) await enviarMidia(f); } finally { setEnviandoMidia(false); alvo.value = ""; }
                        }} />
                    </label>
                  )}
                </div>
                {catalogo === "midia" && (
                  <div className="estudio-biblio__filtros" role="group" aria-label="Filtrar mídias">
                    {(["todos", "video", "imagem"] as const).map((f) => (
                      <button key={f} className={filtroMidia === f ? "is-on" : ""} onClick={() => setFiltroMidia(f)}>{f === "todos" ? "Todos" : f === "video" ? "Vídeos" : "Imagens"}</button>
                    ))}
                  </div>
                )}
                {catalogo === "midia" && (
                  // grade lado a lado (04/10, como o CapCut): capa, duração no canto, ícone do tipo e "Adicionado" quando já está na linha do tempo
                  <div className="estudio-midias">
                    {projeto.midias.filter((m) => filtroMidia === "todos" || m.tipo === filtroMidia).map((m) => {
                      const url = urlDaMidia(m.arquivo);
                      const naLinha = midiasNaLinha.has(m.id);
                      const Tipo = m.tipo === "imagem" ? ImageIcon : m.tipo === "audio" ? Music : Film;
                      return (
                        <div key={m.id} className="estudio-midia" draggable onDragStart={(e) => e.dataTransfer.setData("text/midia", m.id)}
                          title={`${m.nome ?? m.arquivo} · ${m.tipo === "imagem" ? "clique para pôr na agulha ou arraste para a linha do tempo" : "arraste para a linha do tempo"}`}
                          onClick={(e) => { if (m.tipo === "imagem" || e.detail === 0) soltarMidia(m.id, tempoAgora()); else setAviso({ texto: `Para usar ${m.nome ?? m.arquivo}, arraste para a linha do tempo: na faixa Vídeo entra como trecho; nas de cima, como tela de apoio.` }); }}>
                          <span className="estudio-midia__quadro">
                            {capaDe(m)
                              ? <i className="estudio-midia__capa" style={capaDe(m)!} />
                              : url && m.tipo === "video"
                              ? <video className="estudio-midia__capa" src={`${url}#t=1`} crossOrigin="anonymous" muted preload="metadata" playsInline />
                              : url && m.tipo === "imagem" ? <img className="estudio-midia__capa estudio-midia__capa--img" src={url} alt="" />
                              : <i className={`estudio-midia__capa ${url ? "" : "is-falta"}`} />}
                            {naLinha && <em className="estudio-midia__usada">Adicionado</em>}
                            <span className="estudio-midia__tipo" aria-label={m.tipo === "imagem" ? "imagem" : m.tipo === "audio" ? "áudio" : "vídeo"}><Tipo size={11} /></span>
                            {m.tipo !== "imagem" && <span className="estudio-midia__dur">{fmtCurto(m.duracao)}</span>}
                            <button className="estudio-midia__tirar" title="Apagar da mídia do projeto" aria-label={`Apagar ${m.nome ?? m.arquivo}`}
                              onClick={async (e) => { e.stopPropagation(); if (await confirmar({ titulo: `Apagar ${m.nome ?? m.arquivo} da mídia do projeto?`, texto: "Se estiver na linha do tempo, sai de lá também. Dá para desfazer pelo histórico.", acao: "Apagar", perigo: true })) fazer({ tipo: "remover_midia", midia: m.id }); }}>
                              <Trash2 size={12} />
                            </button>
                          </span>
                          {/* o botão é a porta do teclado: Enter faz o que o mouse faz arrastando */}
                          <button type="button" className="estudio-midia__nome" title="Enter põe na agulha">{m.nome ?? m.arquivo}</button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {catalogo === "legendas" && (
                  <CatalogoDeLegendas emUso={projeto.conteudo.estilo.preset} fundo={fundoDasAmostras}
                    onEscolher={(id) => fazer({ tipo: "trocar_preset", preset: id })} />
                )}
                {catalogo === "edicao" && <CatalogoDeEdicao emUso={projeto.conteudo.estilo.edicao} fundo={fundoDasAmostras} onAplicar={async (id) => { setExperimento(null); await estiloDeEdicao(id); }}
                  onExperimentar={experimentarEstilo} experimentando={experimento?.estilo ?? null} />}
                {catalogo === "efeitos" && <CatalogoDeEfeitos fundo={fundoDasAmostras} pessoa={pessoaDasAmostras} onAdicionar={(r, params) => adicionarEfeito(r, tempoAgora(), params)}
                  sugeridos={ESTILOS_DE_EDICAO[projeto.conteudo.estilo.edicao ?? ""]?.efeitos ?? ESTILOS_DE_VIDEO[projeto.conteudo.estilo.video ?? ""]?.efeitos ?? presetsDaEquipe.find((p) => p.id === projeto.conteudo.estilo.video)?.efeitos} />}
                {catalogo === "estilos" && (
                  <CatalogoDeEstilos emUso={projeto.conteudo.estilo.video} fundo={fundoDasAmostras} legenda={projeto.conteudo.estilo.preset} projeto={projeto}
                    daEquipe={presetsDaEquipe} onSalvar={(p) => mexerNosPresets(p)} onTirar={(id) => mexerNosPresets({ remover: id })}
                    onEscolher={(id, pacote) => fazer({ tipo: "estilo_de_video", estilo: id, ...(pacote ? { pacote } : {}) })} />
                )}
                {catalogo === "motion" && <CatalogoDeEfeitos modo="motion" fundo={fundoDasAmostras} onAdicionar={(r, params) => adicionarEfeito(r, tempoAgora(), params)}
                  cenasDoProjeto={cenasDaCora} modelosSalvos={modelosSalvos} />}
                {catalogo === "animacoes" && <CatalogoDeEfeitos modo="animacoes" fundo={fundoDasAmostras} onAdicionar={(r, params) => adicionarEfeito(r, tempoAgora(), params)} />}
                {catalogo === "transicoes" && (
                  <CatalogoDeTransicoes fundo={fundoDasAmostras} emUso={transicoesEmUso} alvo={corteAlvo ? (corteAlvo.selecionado ? "no corte selecionado" : `no corte em ${fmt(corteAlvo.inicio, projeto.saida.fps)}`) : null}
                    onAplicar={(tipo) => { const alvo = corteAlvoEm(tempoAgora()); if (alvo) porTransicao(alvo.id, tipo); }}
                    onAplicarEmTodos={(tipo) => fazerVarias(linha.pedacos.slice(1).map((x) => ({ tipo: "transicao" as const, pedaco: x.id, transicao: tipo === "corte" ? null : { tipo, duracao: TRANSICOES[tipo].duracao } })))} />
                )}
                {catalogo === "sons" && (
                  <>
                    <EfeitosSonoros servico={servico} automaticos={projeto.conteudo.sons.filter((x) => x.auto).length}
                      onPor={(som) => efeitoSonoro("som", { som, tempo: tempoAgora() })} onAutomaticos={(tirar) => efeitoSonoro("sons-automaticos", { tirar })} />
                    <BibliotecaDeMusicas servico={servico} onUsar={usarMusica}
                      emUso={projeto.midias.find((m) => m.id === projeto.conteudo.musica?.midia)?.arquivo} />
                  </>
                )}
              </div>
            </ResizablePanel>
            <ResizableHandle />
            <ResizablePanel id="video" order={2} defaultSize={56} minSize={20}>
              <main ref={palco} className={`estudio-centro ${cora.acesa ? "is-cora" : ""}`}
                // clique no fundo preto em volta do vídeo tira a marcação (07/10)
                onPointerDown={(e) => { if (e.target === e.currentTarget && selecao.tipo !== "projeto") setSelecao({ tipo: "projeto" }); }}>
                <PlayerDoProjeto carregando={!conferidas} projeto={projeto} linha={linha} urlDaMidia={urlDaPrevia} urlNoServidor={urlDaPreviaNoServidor} urlDaVozLimpa={urlDaVozLimpa} empilhados={empilhados} silencio={!!gravando} salvo={projeto.historico.length === salvos} tempo={tempo} tocando={tocando}
                  onMoverJanela={(id, x, y) => fazer({ tipo: "ajustar_efeito", id, parametros: { x, y } })}
                  onMoverLegenda={(x, y, dx, dy) => {
                    // com blocos selecionados e o da agulha entre eles, anda só a seleção; senão, a legenda toda (como sempre)
                    const naTela = blocosSelecionados.some((b) => tempo >= b.inicio && tempo < b.fim);
                    if (!legendaToda && naTela) {
                      const e0 = estiloDoPedaco(projeto, linha.pedacos[0]?.id ?? ""), lg = presetEfetivo(e0.preset, e0.propriedades).legenda; // como a prévia
                      fazer({ tipo: "posicao_da_legenda", blocos: blocosMovidos(blocosSelecionados, { x: lg.posicao_x ?? 0.5, y: lg.posicao_y }, dx, dy) });
                    } else fazer({ tipo: "aplicar_estilo", alcance: { tipo: "projeto" }, propriedades: { legenda: { posicao_x: x, posicao_y: y } } });
                  }}
                  onMoverEfeito={moverEfeito} onMoverParte={moverParte}
                  selecionado={selecao.tipo === "pedaco" || selecao.tipo === "apoio" || selecao.tipo === "efeito" ? { tipo: selecao.tipo, id: selecao.id } : selecao.tipo === "legenda" ? { tipo: "legenda", id: "legenda" } : null}
                  onEscalar={escalar} onMoverVideo={moverVideo}
                  onSelecionarLegenda={(w) => { setSelecao({ tipo: "legenda", pedaco: w.pedaco, de_midia: w.de_midia }); setAba("legenda"); }}
                  onSelecionarEfeito={(id) => { setSelecao({ tipo: "efeito", id }); setAba("efeito"); }}
                  onEditarLegenda={(midia, de, texto) => fazer({ tipo: "corrigir_legenda", midia, de, texto })}
                  onEditarBloco={(palavras) => fazer({ tipo: "texto_do_bloco", palavras })}
                  onEditarTextoDoEfeito={(id, chave, valor) => {
                    const ef = projeto.conteudo.efeitos.find((x) => x.id === id);
                    if (!ef) return;
                    // cena animada: os campos vivem em campos_motion (todos vão juntos, como no painel)
                    if (ef.receita === "motion") {
                      const cena = cenaDoEfeito(ef.parametros ?? {});
                      fazer({ tipo: "ajustar_efeito", id, parametros: { campos_motion: cena.campos.map((c) => ({ chave: c.chave, rotulo: c.rotulo, tipo: c.tipo, valor: c.chave === chave ? String(valor) : c.valor })) } });
                    } else fazer({ tipo: "ajustar_efeito", id, parametros: { [chave]: valor } });
                  }}
                  onTempo={setTempo} onParar={() => setTocando(false)} onAlternar={() => setTocando((x) => !x)} largura={largPlayer} controle={player} />
                {cora.acesa && <div className="estudio-cora" role="status">Cora está mexendo no vídeo</div>}
                {experimento && (
                  <div className="estudio-experimento" role="status">
                    <span>Experimentando <b>{ESTILOS_DE_EDICAO[experimento.estilo]?.nome ?? experimento.estilo}</b>. Dê play para ver. Gostou?</span>
                    <button type="button" className="is-pri" onClick={() => setExperimento(null)}>Manter</button>
                    <button type="button" onClick={desfazerExperimento}>Desfazer</button>
                    <small>ou experimente outro na aba Edição</small>
                  </div>
                )}
                {pendenteNaAgulha && (
                  <div className="estudio-player-aviso" role="status">
                    <span>{pendenteNaAgulha.recortando ? `Recortando você do fundo… ${Math.round(pendenteNaAgulha.pct ?? 0)}%` : pendenteNaAgulha.erro ? "Não deu para tirar o fundo deste trecho" : "Falta tirar o fundo para o efeito ir para trás"}</span>
                    {!pendenteNaAgulha.recortando && <button type="button" onClick={() => void tirarFundo(pendenteNaAgulha.midia)}>{pendenteNaAgulha.erro ? "Tentar de novo" : "Tirar o fundo"}</button>}
                  </div>
                )}
              </main>
            </ResizablePanel>
            <ResizableHandle />
            <ResizablePanel id="ajustes" order={3} defaultSize={24} minSize={14} maxSize={40} className="estudio-dir">
              <PainelDeAjustes projeto={projeto} linha={linha} selecao={selecao} aba={aba} onAba={setAba} fazer={fazer} fazerVarias={fazerVarias} onEnviarMidia={enviarMidia} urlDaMidia={urlDaMidia}
                recortes={recortes} onTirarFundo={(m) => void tirarFundo(m)}
                tempo={tempo} onIrPara={(t) => { setTocando(false); setTempo(t); }}
                onTrocarSom={(id, som) => void efeitoSonoro("som", { som, trocar: id })}
                blocosSelecionados={blocosSelecionados} legendaToda={legendaToda} onLegendaToda={setLegendaToda} videosDaPrevia={videosDaPreviaLista}
                onVerEstilos={() => setCatalogo("legendas")} looksDaEquipe={looksDaEquipe} onSalvarLook={looksDisponiveis ? salvarLook : undefined} onSalvarModelo={salvarModeloMotion} />
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel defaultSize={42} minSize={22} className="estudio-baixo">
          <div className="estudio-barra">
            <div className="estudio-barra__grupo">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={dividirNaAgulha} title="Dividir na agulha (S)" aria-label="Dividir na agulha"><Scissors size={15} /></Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={apagarAntes} title="Apagar o que vem antes da agulha neste trecho (Q)" aria-label="Apagar antes da agulha"><ArrowLeftToLine size={15} /></Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={apagarDepois} title="Apagar o que vem depois da agulha neste trecho (W)" aria-label="Apagar depois da agulha"><ArrowRightToLine size={15} /></Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={apagarSelecao} disabled={!podeApagar}
                title={selecao.tipo === "legenda" ? "Apagar esta legenda (Delete) — a fala e o vídeo ficam" : selecao.tipo === "pedaco" ? "Apagar este trecho do vídeo e o que está nele (Delete)" : "Apagar o selecionado (Delete)"} aria-label="Apagar"><Trash2 size={15} /></Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={duplicarSelecao} disabled={!podeDuplicar} title="Duplicar o selecionado (Ctrl+D)" aria-label="Duplicar"><Copy size={15} /></Button>
              <Button variant="ghost" size="icon" className={`h-8 w-8 ${fundoSel?.estado === "pronto" ? "text-primary" : ""}`} disabled={!midiaSel || fundoSel?.estado === "pronto" || fundoSel?.estado === "rodando" || fundoSel?.estado === "na_fila"}
                onClick={() => midiaSel && void tirarFundo(midiaSel.id)} aria-label="Tirar o fundo"
                title={!midiaSel ? "Selecione um trecho de vídeo para tirar o fundo" : fundoSel?.estado === "pronto" ? "Fundo já tirado deste vídeo" : fundoSel?.estado === "rodando" || fundoSel?.estado === "na_fila" ? `Tirando o fundo… ${fundoSel.pct ?? 0}%` : `Tirar o fundo de ${midiaSel.nome ?? midiaSel.arquivo}`}>
                {fundoSel?.estado === "rodando" || fundoSel?.estado === "na_fila" ? <span className="estudio-cat__girando" /> : <Eraser size={15} />}
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={silenciarPedaco} disabled={!pedacoSel}
                title={pedacoSel?.volume === 0 ? "Devolver o som deste pedaço" : "Silenciar este pedaço"} aria-label="Silenciar o pedaço">
                {pedacoSel?.volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </Button>
            </div>
            <div className="estudio-barra__tocar">
              <Contador tempo={tempo} fps={projeto.saida.fps} />
              <button className="estudio-tocar" onClick={() => { if (!tocando) player.current?.destravar(); setTocando(!tocando); }} aria-label={tocando ? "Pausar" : "Tocar"} title="Tocar / pausar (espaço)">
                {tocando ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
              </button>
              <span className="estudio-num estudio-num--fraco">{fmt(linha.duracao, projeto.saida.fps)}</span>
              <button className={`estudio-gravar ${gravando ? "is-on" : ""}`} onClick={() => void gravarNarracao()}
                title={gravando ? "Parar a gravação" : "Gravar narração pelo microfone (a partir da agulha, com o vídeo tocando sem som)"}
                aria-label={gravando ? "Parar a gravação" : "Gravar narração"} aria-pressed={!!gravando}>
                {gravando ? <><i className="estudio-gravar__ponto" />{Math.floor((Date.now() - gravando.inicio) / 1000)} s</> : <Mic size={15} />}
              </button>
            </div>
            <div className="estudio-barra__grupo estudio-barra__grupo--dir">
              {/* velocidade da fala (05/10): vale para a fala inteira; a voz não afina (até 2×) */}
              {(() => {
                const vs = [...new Set(projeto.conteudo.pedacos.map((x) => x.velocidade ?? 1))];
                const atual = vs.length === 1 ? String(vs[0]) : "misto";
                const opcoes = [1, 1.1, 1.2, 1.25, 1.3, 1.5, 1.75, 2];
                const nome = (v: number) => `${String(v).replace(".", ",")}×`;
                return (
                  <Select value={atual} onValueChange={(v) => fazer({ tipo: "velocidade", alvo: "voz", velocidade: Number(v) })}>
                    <SelectTrigger className="estudio-pill h-7 w-[78px] text-xs" aria-label="Velocidade da fala" title="Velocidade da fala (o vídeo inteiro; a voz não fica fina)"><SelectValue /></SelectTrigger>
                    <SelectContent className={ESCURO}>
                      {opcoes.map((v) => <SelectItem key={v} value={String(v)}>{nome(v)}</SelectItem>)}
                      {atual === "misto" && <SelectItem value="misto" disabled>Misto</SelectItem>}
                      {atual !== "misto" && !opcoes.includes(Number(atual)) && <SelectItem value={atual}>{nome(Number(atual))}</SelectItem>}
                    </SelectContent>
                  </Select>
                );
              })()}
              {/* proporção (04/10): reenquadra o vídeo inteiro; desfaz como qualquer passo */}
              <Select value={`${projeto.saida.largura}x${projeto.saida.altura}`} onValueChange={(v) => { const [w, h] = v.split("x").map(Number); fazer({ tipo: "formato", largura: w, altura: h }); }}>
                <SelectTrigger className="estudio-pill h-7 w-[72px] text-xs" aria-label="Proporção do vídeo" title="Proporção do vídeo (Reels, feed, YouTube)"><SelectValue /></SelectTrigger>
                <SelectContent className={ESCURO}>
                  {[["1080x1920", "9:16"], ["1080x1350", "4:5"], ["1080x1080", "1:1"], ["1920x1080", "16:9"]].map(([v, n]) => <SelectItem key={v} value={v}>{n}</SelectItem>)}
                  {!["1080x1920", "1080x1350", "1080x1080", "1920x1080"].includes(`${projeto.saida.largura}x${projeto.saida.altura}`) && <SelectItem value={`${projeto.saida.largura}x${projeto.saida.altura}`}>{projeto.saida.largura}×{projeto.saida.altura}</SelectItem>}
                </SelectContent>
              </Select>
              <Button variant="ghost" size="icon" className="h-8 w-8" title="Prévia em tela cheia (Esc sai)" aria-label="Prévia em tela cheia"
                onClick={() => { const el = palco.current; if (!el) return; if (document.fullscreenElement) void document.exitFullscreen(); else void el.requestFullscreen?.().catch(() => setErro("Este navegador não deixou abrir em tela cheia.")); }}>
                <Expand size={14} />
              </Button>
              <Button variant="ghost" size="icon" className={`h-8 w-8 ${ima ? "text-primary" : ""}`} onClick={() => setIma((v) => !v)} aria-pressed={ima}
                title={ima ? "Ímã ligado: os blocos grudam na agulha e nos cortes (clique para desligar)" : "Ímã desligado (clique para ligar)"} aria-label="Ímã"><Magnet size={15} /></Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={caberTudo} title="Caber o vídeo inteiro na linha do tempo" aria-label="Caber tudo"><Maximize2 size={14} /></Button>
              <label className="estudio-zoom" title="Zoom da linha do tempo (ou Ctrl + rolagem)">− <Slider className="w-24" min={0} max={100} step={1} value={[zoomNoControle(pxPorSegundo)]} onValueChange={([x]) => setPx(zoomDoControle(x))} aria-label="Zoom da linha do tempo" /> +</label>
            </div>
          </div>

          <div className={`estudio-tl-area ${soltandoNaLinha ? "is-soltando" : ""}`} title="Duplo clique na faixa Notas deixa uma nota · arraste as pontas de um trecho para aparar"
            onDragEnter={(e) => { e.preventDefault(); setSoltandoNaLinha(true); }}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSoltandoNaLinha(false); }}
            onDrop={(e) => {
              e.preventDefault();
              setSoltandoNaLinha(false);
              const id = e.dataTransfer.getData("text/midia");
              const receita = e.dataTransfer.getData("text/efeito");
              const transicao = e.dataTransfer.getData("text/transicao");
              const pista = (e.currentTarget.querySelector(".estudio-tl__pistas") as HTMLElement)?.getBoundingClientRect();
              if (!pista) return;
              const t = (e.clientX - pista.left) / pxPorSegundo;
              // camada: a faixa de efeitos sob o mouse (ou a "camada nova" que aparece durante o arrasto)
              const faixa = document.elementsFromPoint(e.clientX, e.clientY).map((el) => (el as HTMLElement).closest?.("[data-camada]") as HTMLElement | null).find(Boolean);
              const camada = faixa ? Number(faixa.dataset.camada) : undefined;
              if (transicao) {
                // na entrada do trecho onde caiu (no primeiro trecho, vai para o corte seguinte)
                const i = Math.max(1, linha.pedacos.findIndex((x) => t >= x.inicio && t < x.fim));
                if (linha.pedacos[i]) porTransicao(linha.pedacos[i].id, transicao);
              } else if (receita) {
                adicionarEfeito(receita, t, {}, camada);
              }
              else if (id && faixaDeVideo(e.clientX, e.clientY) && projeto.midias.find((m) => m.id === id)?.tipo !== "audio") {
                // na faixa Vídeo (04/10, como o CapCut): vira um trecho do vídeo, depois do trecho onde caiu
                const p = linha.pedacos.find((x) => t >= x.inicio && t < x.fim) ?? linha.pedacos[linha.pedacos.length - 1];
                const antes = p && t < (p.inicio + p.fim) / 2 ? linha.pedacos[linha.pedacos.indexOf(p) - 1] : p;
                const novo = fazer({ tipo: "inserir_trecho", midia: id, ...(antes ? { depois_de: antes.id } : { nova_cena: projeto.midias.find((m) => m.id === id)?.nome ?? "Trecho novo" }) });
                if (novo) setSelecao({ tipo: "pedaco", id: novo });
              } else if (id) soltarMidia(id, t, camada);
              else if (e.dataTransfer.files.length) {
                // arquivo do computador direto na linha do tempo: sobe ao projeto e entra onde foi solto
                const arquivos = Array.from(e.dataTransfer.files).filter((f) => /^(video|image|audio)\//.test(f.type));
                if (!arquivos.length) { setErro("Solte um vídeo, uma imagem ou um áudio."); return; }
                void (async () => {
                  setEnviandoMidia(true);
                  try {
                    for (const [i, f] of arquivos.entries()) {
                      const novo = await enviarMidia(f);
                      if (novo) setSoltosPendentes((l) => [...l, { midia: novo, t: t + i * 3, camada: camada !== undefined ? camada + i : undefined }]);
                    }
                  } finally { setEnviandoMidia(false); }
                })();
              }
            }}>
            <LinhaDoTempoDoProjeto projeto={projeto} linha={linha} tempo={tempo} tocando={tocando} onTempo={(t) => { setTocando(false); setTempo(t); }}
              selecao={selecao} onSelecionar={setSelecao} fazer={fazer} fazerVarias={fazerVarias} pxPorSegundo={pxPorSegundo} autor={autor} ultimoDoAgente={ultimoDoAgente}
              vozMuda={vozMuda} onSilenciarVoz={silenciarVoz} onSilenciarMusica={silenciarMusica}
              urlDaMidia={urlDaPrevia} servico={servico} soltando={soltandoNaLinha} ima={ima} onPx={setPx} fundoPendente={seloDoFundo} />
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
      {conversaAberta && <ConversaAoLado contexto={contextoDoEnvio} aoFechar={() => abrirConversa(false)} />}
      </div>

      <footer className="estudio-hist">
        <span className="estudio-hist__t">Histórico</span>
        {passos.slice(0, 4).map((h) => (
          <span key={h.id} className={`estudio-hist__passo ${h.desfeito ? "is-desfeito" : ""}`} title={h.quando}>
            <ChipDoAutor autor={h.autor} ehAgente={ehAgente(h.autor)} />{h.resumo}
            {!h.desfeito && h.operacao !== "desfazer" && (
              <button onClick={() => fazer({ tipo: "desfazer", passo: h.id })} title="Desfazer este passo">desfazer</button>
            )}
          </span>
        ))}
        {/* 16/10 (revisão de UI/UX): o Desfazer manda vir aqui, mas só cabiam 4 passos; agora a lista inteira, com desfazer em cada um */}
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="estudio-hist__total estudio-hist__todos">{projeto.historico.length > 4 ? `Ver todos os ${projeto.historico.length} passos` : `${projeto.historico.length} ${projeto.historico.length === 1 ? "passo" : "passos"}`}</button>
          </PopoverTrigger>
          <PopoverContent side="top" align="end" className={`${ESCURO} estudio-hist__lista w-[420px] max-w-[92vw] p-0`}>
            <div className="estudio-hist__lista-cab">Histórico do vídeo · {projeto.historico.length} {projeto.historico.length === 1 ? "passo" : "passos"}</div>
            <ol>
              {passos.map((h) => (
                <li key={h.id} className={h.desfeito ? "is-desfeito" : ""}>
                  <ChipDoAutor autor={h.autor} ehAgente={ehAgente(h.autor)} />
                  <span className="estudio-hist__lista-txt">{h.resumo}</span>
                  <small>{new Date(h.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small>
                  {!h.desfeito && h.operacao !== "desfazer" && <button type="button" onClick={() => fazer({ tipo: "desfazer", passo: h.id })}>desfazer</button>}
                </li>
              ))}
            </ol>
          </PopoverContent>
        </Popover>
      </footer>
    </div>
  );
}

/** Nome do vídeo no topo (10/10): clicar edita ali mesmo; Enter ou clicar fora grava (um passo, com desfazer), Esc desiste. */
function NomeDoVideo({ nome, onTrocar }: { nome: string; onTrocar: (nome: string) => void }) {
  const [editando, setEditando] = useState(false);
  if (!editando) return (
    <button type="button" className="estudio-topo__nome estudio-topo__nome--botao" title="Clique para trocar o nome do vídeo" onClick={() => setEditando(true)}>{nome}</button>
  );
  return (
    <input className="estudio-topo__nome estudio-topo__nome--campo" autoFocus defaultValue={nome} maxLength={60} aria-label="Nome do vídeo (Enter grava, Esc desiste)"
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === "Escape") { e.preventDefault(); e.currentTarget.dataset.desistiu = "1"; e.currentTarget.blur(); }
      }}
      onBlur={(e) => {
        const t = e.currentTarget.value.replace(/\s+/g, " ").trim(), desistiu = e.currentTarget.dataset.desistiu === "1";
        setEditando(false);
        if (!desistiu && t && t !== nome) onTrocar(t);
      }} />
  );
}

/* Zoom da linha do tempo (11/10): 2 a 400 px por segundo (400 = cada quadro com ~13 px), e o controle anda em escala
   exponencial, como no CapCut: cada passo aproxima a mesma proporção (linear, 25 passos só aproximavam 12 px). */
const ZOOM_MIN = 2, ZOOM_MAX = 400;
const zoomNoControle = (px: number) => Math.round((Math.log(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, px)) / ZOOM_MIN) / Math.log(ZOOM_MAX / ZOOM_MIN)) * 100);
const zoomDoControle = (v: number) => Math.round(ZOOM_MIN * Math.pow(ZOOM_MAX / ZOOM_MIN, v / 100) * 10) / 10;
