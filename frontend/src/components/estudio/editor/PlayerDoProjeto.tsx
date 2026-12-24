/* Prévia do projeto no navegador (02/10): toca a receita sem renderizar.
   Um <video> por mídia para a fala (imagem + som) e outro, mudo, para a tela de
   apoio; o relógio é o próprio vídeo que está tocando (assim som e imagem não
   se separam), e na troca de pedaço o vídeo pula para o trecho seguinte.

   A imagem é pintada num <canvas>, não mostrada pelo <video>: com vídeo HEVC
   (iPhone) o navegador deixa a tela preta quando o vídeo está parado depois de
   um pulo, mesmo com o quadro decodificado (visto em 02/10). O canvas também
   faz o zoom e o foco com a mesma conta do motor (cobrir o quadro, escalar,
   recortar a partir do ponto de foco).

   O som passa por um filtro no navegador (aproximação do que o motor faz):
   "tirar ruído" corta graves e chiado e segura picos; o volume final vira ganho.
   A legenda é o mesmo desenho que o motor grava (lib/video/legenda.ts).

   Os vídeos vêm do motor de vídeo (outro endereço): sem crossOrigin, o
   navegador entrega silêncio ao filtro de som e a prévia fica muda (visto em
   02/10). O serviço responde com access-control-allow-origin, então o pedido
   anônimo funciona e ainda deixa o canvas limpo. */
import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LinhaDoTempo } from "@/lib/video/linha-do-tempo";
import type { Projeto } from "@/lib/video/projeto";
import { relogioDaPrevia } from "@/lib/video/relogio";
import { criarCamadaDeLegenda, distribuirTextoNoBloco, montarBlocos } from "@/lib/video/legenda";
import { alinharNasGuias } from "@/lib/video/guias";
import { comRostos } from "@/lib/video/rosto";
import { cameraEm } from "@/lib/video/camera-de-produto";
import { pontoDaTrilha, trilhaDoRosto } from "@/lib/video/rosto";
import { criarCamadaDeEfeitos, dividirPorCamada, deslizeDaOutraMetade, efeitoFixo, escondeLegenda, janelaDoVideo, parametrosEfetivos, RECEITAS, vaiAtras, videosDaOutraMetade, videosPorCima, zoomDosEfeitos, centroDoZoom, type MidiasDosEfeitos } from "@/lib/video/efeitos";
import { comporGrade, filtroCss, gradeDoEstilo, vinhetaCss } from "@/lib/video/cor";
import { cenaDoEfeito } from "@/lib/video/motion";
import { campoDaParteDaCena, campoDoTextoClicado, normalizarTexto, type CampoDeTexto } from "@/lib/video/texto-do-efeito";
import { fontesDoGoogle, presetEfetivo } from "@/lib/video/presets";
import { estiloDoPedaco, midiaEm, tempoEm, velocidadeDe } from "@/lib/video/linha-do-tempo";
import { coberturaDaVoz, SomDaPrevia, vozCobre } from "@/lib/video/som-da-previa";
import { marcar, usePassoAoDesenhar } from "@/lib/video/abertura";
import { corsPara, ehEnderecoDoApp } from "@/lib/video/copia-local";
import { comporPassagem } from "@/lib/video/transicoes";

interface Props {
  /** a prévia ainda está conferindo a cópia leve no computador (16/10): mostra o carregando da marca, não o "abra o vídeo" */
  carregando?: boolean;
  projeto: Projeto;
  linha: LinhaDoTempo;
  urlDaMidia: (arquivo: string) => string | undefined;
  /** voz limpa pela IA (DeepFilterNet) no serviço, já com o tratamento do motor (voz clara, volume igual):
      com "Tirar ruído" ligado, a fala da prévia toca dali, sem os filtros do navegador */
  urlDaVozLimpa?: (arquivo: string, voz: { voz_clara: boolean; nivelar: boolean; velocidade?: number }) => string | undefined;
  /** endereço no serviço (o som da fala é baixado daqui quando a prévia toca a cópia direto da pasta do app) */
  urlNoServidor?: (arquivo: string) => string | undefined;
  /** arquivos cuja url é a cópia leve com o molde embaixo (fundo tirado): a imagem é a metade de cima */
  empilhados?: Set<string>;
  /** gravando narração: a prévia toca sem som (para o microfone não pegar o vídeo) */
  silencio?: boolean;
  /** o serviço já tem tudo o que está na tela (nada esperando para salvar) */
  salvo?: boolean;
  tempo: number;
  tocando: boolean;
  onTempo: (t: number) => void;
  onParar: () => void;
  onAlternar: () => void; // clique no vídeo: toca / pausa
  largura: number; // px do player na tela
  /** Quem tem o botão de tocar chama destravar() no próprio clique (ver abaixo). */
  controle?: React.MutableRefObject<{ destravar: () => void } | null>;
  /** Moldura: a pessoa arrastou a janela do vídeo na prévia (novo centro, em frações do quadro). */
  onMoverJanela?: (efeito: string, x: number, y: number) => void;
  /** Arrastar na prévia (parado): a legenda sobe/desce (nova altura 0–1); um efeito com posição muda de lugar (deslocamento 0–1). */
  /** x, y = novo lugar da legenda toda; dx, dy = quanto andou (para mover só os blocos selecionados, 11/10) */
  onMoverLegenda?: (x: number, y: number, dx: number, dy: number) => void;
  onMoverEfeito?: (efeito: string, dx: number, dy: number) => void;
  /** parte solta de um efeito (o logo da chamada final): quanto andou, em frações do quadro */
  onMoverParte?: (efeito: string, parte: string, dx: number, dy: number) => void;
  /** Diagnóstico da prévia (03/10): ao parar de tocar, entrega o registro do que os vídeos fizeram (pulos, esperas, cortes). */
  onDiagnostico?: (registro: { navegador: string; eventos: unknown[] }) => void;
  /** Alças na prévia (03/10): o que está selecionado ganha uma caixa; arrastar dentro move, puxar um canto aumenta/diminui. */
  selecionado?: { tipo: "pedaco" | "apoio" | "efeito" | "legenda"; id: string } | null;
  onEscalar?: (alvo: { tipo: "legenda" | "efeito" | "janela" | "video"; id: string }, kx: number, ky: number) => void;
  onMoverVideo?: (id: string, dx: number, dy: number) => void;
  /** Legenda na prévia (07/10): um clique seleciona o bloco, dois cliques editam o texto ali mesmo. */
  onSelecionarLegenda?: (w: { pedaco: string; de_midia: number }) => void;
  /** Clique duplo na legenda (10/10): o bloco inteiro é reescrito de uma vez; vêm só as posições que mudaram. */
  onEditarBloco?: (palavras: { midia: string; de: number; texto: string }[]) => void;
  /** Clique num efeito da prévia (parado) seleciona o efeito em vez de tocar (auditoria 10/10). */
  onSelecionarEfeito?: (id: string) => void;
  onEditarLegenda?: (midia: string, de: number, texto: string) => void;
  /** Dois cliques no texto de um efeito (10/10): edita ali mesmo, com Enter quebrando a linha. valor = lista nos campos de lista. */
  onEditarTextoDoEfeito?: (id: string, chave: string, valor: string | string[]) => void;
}

type EdicaoDeEfeito = { id: string; chave: string; lista: boolean; texto: string; j: { x: number; y: number; w: number; h: number } };

const GOOGLE_FONTS = fontesDoGoogle();

/** Velocidade da fala na prévia: o vídeo toca mais rápido sem afinar a voz. */
function acelerar(v: HTMLVideoElement, vel: number) {
  if (v.playbackRate !== vel) v.playbackRate = vel;
  if (!v.preservesPitch) v.preservesPitch = true;
}

/** Telas da prévia: 1,5× nas telas de retina, 1× nas comuns. Fixa, para não realocar no play/pause. */
const ESCALA_DA_TELA = typeof window === "undefined" ? 1.5 : Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));

/** Parado, o ponto cai bem na divisa entre dois quadros e o navegador às vezes mostrava o anterior; o final mostra o que começa ali. */
const NO_QUADRO = 0.004;

export function PlayerDoProjeto({ carregando, projeto, linha, urlDaMidia, urlDaVozLimpa, urlNoServidor, empilhados, silencio, salvo = true, tempo: tempoDoPai, tocando, onTempo, onParar, onAlternar, largura, controle, onMoverJanela, onMoverLegenda, onMoverEfeito, onMoverParte, onDiagnostico, selecionado, onEscalar, onMoverVideo, onSelecionarLegenda, onSelecionarEfeito, onEditarLegenda, onEditarBloco, onEditarTextoDoEfeito }: Props) {
  const altura = Math.round(largura * projeto.saida.altura / projeto.saida.largura);
  const fala = useRef<Record<string, HTMLVideoElement | null>>({});
  // Dois vídeos da fala por mídia (03/10): enquanto um toca, o outro espera parado no começo do próximo
  // trecho; no corte só troca qual aparece. Pular o mesmo vídeo a cada corte travava no app do Mac
  // (WebKit leva um instante em cada pulo; vários cortes curtos seguidos viravam travada).
  const falaB = useRef<Record<string, HTMLVideoElement | null>>({});
  const vez = useRef<Record<string, 0 | 1>>({});
  // registro da reprodução (só enquanto toca; vai para o serviço ao parar) — para achar a travada do app do Mac
  const registro = useRef<unknown[]>([]);
  const ultimoPulo = useRef(new WeakMap<HTMLVideoElement, number>()).current; // quando cada vídeo foi pulado pela última vez
  // diagnóstico (11/10): onde vai o tempo de cada quadro tocando (no app do Mac a página rodava a ~12 quadros/s)
  const perfil = useRef<{ quadros: number; passo: number; pintar: number; legenda: number; efeitos: number; desde: number } | null>(null);
  const inicioDoRegistro = useRef(0);
  const reg = (tipo: string, dados: Record<string, unknown> = {}) => {
    if (registro.current.length > 1500) return;
    registro.current.push({ ms: Math.round(performance.now() - inicioDoRegistro.current), tipo, ...dados });
  };
  const nomeDoVideo = (v: HTMLVideoElement) => {
    for (const [id, x] of Object.entries(fala.current)) if (x === v) return `${id}A`;
    for (const [id, x] of Object.entries(falaB.current)) if (x === v) return `${id}B`;
    for (const [id, x] of Object.entries(apoio.current)) if (x === v) return `${id}apoio`;
    return "?";
  };
  const falaDe = (id: string) => (vez.current[id] ? falaB.current[id] : fala.current[id]);
  const outraDe = (id: string) => (vez.current[id] ? fala.current[id] : falaB.current[id]);
  const apoio = useRef<Record<string, HTMLVideoElement | null>>({});
  const camadaEl = useRef<HTMLDivElement>(null);
  const efeitosEl = useRef<HTMLDivElement>(null);
  const fundoEl = useRef<HTMLDivElement>(null); // fundo das molduras: por baixo da legenda
  const metade = useRef<Record<string, HTMLVideoElement | null>>({}); // tela dividida: vídeo da outra metade
  const porCimaV = useRef<Record<string, HTMLVideoElement | null>>({}); // efeito "Vídeo por cima"
  const efeitosAtrasEl = useRef<HTMLDivElement>(null); // efeitos atrás da pessoa (por baixo do recorte)
  const acimaTela = useRef<HTMLCanvasElement>(null); // a janela do apresentador, acima das camadas (29/11)
  const pessoaTela = useRef<HTMLCanvasElement>(null); // a pessoa recortada, por cima desses efeitos
  const efeitosAtras = useRef<ReturnType<typeof criarCamadaDeEfeitos> | null>(null);
  const trilha = useRef<HTMLAudioElement | null>(null); // música de fundo (biblioteca)
  const musica = projeto.conteudo.musica;
  const arquivoDaMusica = musica ? projeto.midias.find((m) => m.id === musica.midia)?.arquivo : undefined;
  const urlDaMusica = arquivoDaMusica ? urlDaMidia(arquivoDaMusica) : undefined;
  const efeitos = useRef<ReturnType<typeof criarCamadaDeEfeitos> | null>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const quadroPedido = useRef<(() => void) | null>(null); // o repintar pedido ao vídeo parado (cancela o anterior)
  useEffect(() => () => quadroPedido.current?.(), []);
  // zoom = o do trecho; ez = o dos efeitos, em volta do ponto (ex, ey) — o rosto (16/10), como o corte do motor
  const atual = useRef<{ v: HTMLVideoElement; zoom: number; fx: number; fy: number; ez: number; ex: number; ey: number } | null>(null);
  // tocando, o tempo vive aqui (a cada quadro) e a página só recebe de tempos em tempos (lib/video/relogio.ts)
  usePassoAoDesenhar("player");
  const [tVivo, setTVivo] = useState(tempoDoPai);
  if (!tocando && tVivo !== tempoDoPai) setTVivo(tempoDoPai); // parado, segue a página (o play começa do ponto certo)
  const tempo = tocando ? tVivo : tempoDoPai;
  // 06/12 (auditoria, prévia firme): a escala não muda mais entre tocar e parar. Trocar o tamanho das 3 telas no play
  // e no pause apagava e realocava cada uma bem no 1º quadro (piscada e tranco). Fica 1,5× (o que o play já usava).
  const escalaDaTela = ESCALA_DA_TELA;
  const paiRef = useRef(tempoDoPai);
  paiRef.current = tempoDoPai;
  // o tempo da página no último desenho já feito: ao pausar, se a página mudou o tempo NESTE desenho (clique na linha
  // do tempo, Q), vale o dela; senão o player devolve onde parou. 06/12: antes comparava com o último tempo enviado,
  // que deixou de andar quando a página parou de receber o tempo tocando (cortar com S tocando e pausar voltava a agulha).
  const paiVisto = useRef(tempoDoPai);
  const tRef = useRef(tempo);
  // 03/12 (pedido: "o vídeo fica picando"): tocando, quem põe o tempo aqui é o laço, a cada quadro (em mostrar).
  // Antes só o redesenho punha, 4×/s: a câmera da tela de produto, o recorte que segue o rosto, a tela dividida, a
  // moldura e a cor andavam a 4 quadros por segundo por cima de um vídeo liso.
  if (!tocando) tRef.current = tempo;
  const midias = useMemo(() => projeto.midias.filter((m) => m.tipo === "video"), [projeto.midias]);
  // 06/12 (auditoria, prévia firme): antes eram 3 <video> carregando (preload) para CADA vídeo do projeto, até os que
  // não estão na linha do tempo — com 10 tomadas, 30 vídeos disputando a internet e o decodificador com a prévia.
  // Agora: fala e reserva só para o que está na linha do tempo; o vídeo de apoio só para o que é tela de apoio.
  const chaveDaLinha = `${linha.pedacos.map((p) => p.midia).join(",")}|${linha.apoios.map((a) => a.midia).join(",")}`;
  const naLinha = useMemo(() => {
    const apoio = new Set(linha.apoios.map((a) => a.midia));
    return { fala: new Set([...linha.pedacos.map((p) => p.midia), ...apoio]), apoio };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave diz quando mudou
  }, [chaveDaLinha]);
  // imagens e vídeos que os efeitos mostram (imagem por cima, foto do agente, tela dividida)
  const chaveDasUrls = projeto.midias.map((m) => `${m.id}=${urlDaMidia(m.arquivo) ?? ""}`).join("|");
  const midiasDosEfeitos = useMemo<MidiasDosEfeitos>(() => Object.fromEntries(projeto.midias.flatMap((m) => {
    const url = urlDaMidia(m.arquivo); return url ? [[m.id, { url, tipo: m.tipo, ...(m.largura && m.altura ? { aspecto: m.largura / m.altura } : {}) }]] : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave das urls já diz quando mudou
  })), [chaveDasUrls]);
  const metades = useMemo(() => videosDaOutraMetade(linha.efeitos, midiasDosEfeitos), [linha.efeitos, midiasDosEfeitos]);
  const porCima = useMemo(() => videosPorCima(linha.efeitos, midiasDosEfeitos, projeto.saida.largura / projeto.saida.altura), [linha.efeitos, midiasDosEfeitos, projeto.saida]);
  const temAtras = useMemo(() => linha.efeitos.some(vaiAtras), [linha.efeitos]);
  /** Tamanho da imagem de um vídeo (a cópia com o molde embaixo tem o dobro da altura). */
  const tamanhoDe = (v: HTMLVideoElement) => ({ w: v.videoWidth, h: v.dataset.empilhado ? v.videoHeight / 2 : v.videoHeight, empilhado: !!v.dataset.empilhado });

  // fontes dos presets (o motor usa os arquivos; aqui, o Google Fonts)
  useEffect(() => {
    if (document.querySelector(`link[href="${GOOGLE_FONTS}"]`)) return;
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = GOOGLE_FONTS; document.head.appendChild(l);
  }, []);

  const geral = useMemo(() => {
    const e = estiloDoPedaco(projeto, linha.pedacos[0]?.id ?? "");
    return presetEfetivo(e.preset, e.propriedades);
  }, [projeto, linha]);

  const blocos = useMemo(() => {
    const cena = new Map(projeto.conteudo.pedacos.map((x) => [x.id, x.cena]));
    // rosto (15/10): cada bloco leva onde está o rosto; a legenda desvia sozinha, igual ao vídeo final
    return comRostos(montarBlocos(linha.legenda, geral.legenda, (id) => cena.get(id) ?? id), projeto, linha);
  }, [linha, geral.legenda, projeto]);
  /** O bloco de legenda na tela agora (parado). */
  const [editandoEfeito, setEditandoEfeito] = useState<EdicaoDeEfeito | null>(null);
  const [editandoBloco, setEditandoBloco] = useState<{ posicoes: { midia: string; de: number; texto: string }[]; texto: string; j: { x: number; y: number; w: number; h: number } } | null>(null);
  const blocoNaAgulha = () => { const t = tRef.current; return blocos.find((b) => t >= b.inicio && t < b.fim) ?? null; };
  /** Edita a palavra ali mesmo, na legenda (com a fonte e o tamanho de verdade): Enter salva, Esc desiste. */
  function editarNaLegenda(el: HTMLElement) {
    const midia = el.dataset.midia, de = Number(el.dataset.de);
    if (!midia || !Number.isFinite(de) || !onEditarLegenda) return;
    const textoDe = () => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
    const original = textoDe();
    const camadaDaLegenda = camadaEl.current;
    if (camadaDaLegenda) camadaDaLegenda.style.pointerEvents = "auto";
    el.contentEditable = "plaintext-only";
    if (el.contentEditable !== "plaintext-only") el.contentEditable = "true";
    el.spellcheck = false;
    el.classList.add("estudio-legenda__editando");
    el.focus();
    const sel = el.ownerDocument.getSelection(), faixa = el.ownerDocument.createRange();
    const texto = [...el.childNodes].find((n) => n.nodeType === 3);
    if (texto) faixa.selectNodeContents(texto); else faixa.selectNodeContents(el);
    sel?.removeAllRanges(); sel?.addRange(faixa);
    let feito = false;
    const fim = (salvar: boolean) => {
      if (feito) return; feito = true;
      const novo = textoDe();
      el.removeEventListener("keydown", tecla); el.removeEventListener("blur", sair);
      el.contentEditable = "false"; el.classList.remove("estudio-legenda__editando");
      if (camadaDaLegenda) camadaDaLegenda.style.pointerEvents = "";
      if (salvar && novo !== original) onEditarLegenda(midia, de, novo);
      else if (texto) texto.textContent = original;
    };
    const tecla = (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); fim(true); } else if (e.key === "Escape") { e.preventDefault(); fim(false); } };
    const sair = () => fim(true);
    el.addEventListener("keydown", tecla); el.addEventListener("blur", sair);
  }
  /** A palavra da legenda sob o ponteiro (a camada não recebe clique: procura pela caixa de cada palavra). */
  function palavraSob(x: number, y: number): HTMLElement | null {
    const spans = [...(camadaEl.current?.querySelectorAll<HTMLElement>("span[data-de]") ?? [])];
    return spans.find((sp) => { const b = sp.getBoundingClientRect(); return b.width > 1 && x >= b.left - 4 && x <= b.right + 4 && y >= b.top - 4 && y <= b.bottom + 4; }) ?? null;
  }
  // camada de legenda: refeita quando muda o texto, o preset ou o tamanho do player
  const camada = useRef<ReturnType<typeof criarCamadaDeLegenda> | null>(null);
  useEffect(() => {
    const el = camadaEl.current;
    if (!el) return;
    el.textContent = "";
    camada.current = criarCamadaDeLegenda(el, blocos, geral.legenda, largura / 1080);
    camada.current.desenhar(tRef.current);
  }, [blocos, geral, largura]);

  // efeitos de motion (o mesmo desenho que o motor grava): refeitos quando a linha do tempo muda
  useEffect(() => {
    const el = efeitosEl.current;
    if (!el) return;
    efeitos.current?.destruir();
    const ctx = { duracaoVideo: linha.duracao, inicioJanela: 0, midias: midiasDosEfeitos, proporcao: projeto.saida.altura / projeto.saida.largura };
    // trás e frente (15/10): a órbita vai nas duas, cada uma com a sua metade
    const camadas = dividirPorCamada(linha.efeitos, true);
    efeitos.current = criarCamadaDeEfeitos(el, camadas.frente, largura / 1080, ctx, fundoEl.current ?? undefined);
    efeitos.current.desenhar(tRef.current);
    // atrás da pessoa (04/10): numa camada própria, por baixo do recorte
    efeitosAtras.current?.destruir();
    efeitosAtras.current = efeitosAtrasEl.current ? criarCamadaDeEfeitos(efeitosAtrasEl.current, camadas.atras, largura / 1080, ctx) : null;
    efeitosAtras.current?.desenhar(tRef.current);
    return () => { efeitos.current?.destruir(); efeitos.current = null; efeitosAtras.current?.destruir(); efeitosAtras.current = null; };
  }, [linha, largura, midiasDosEfeitos]);


  // Som da prévia por trechos (03/10, lib/video/som-da-previa.ts): o áudio de cada mídia é carregado uma vez e
  // os pedaços são agendados no relógio do som; os vídeos ficam mudos e só desenham. Se o áudio não carregar
  // (navegador sem suporte), cai no jeito antigo: o som sai dos próprios vídeos (abaixo).
  const som = useRef<{ motor: SomDaPrevia; grave: BiquadFilterNode; agudo: BiquadFilterNode; comp: DynamicsCompressorNode; ganho: GainNode } | null>(null);
  const porBuffer = useRef(false);
  function somDaPrevia() {
    if (som.current) return som.current;
    try {
      const motor = new SomDaPrevia(), ctx = motor.ctx;
      const grave = ctx.createBiquadFilter(); grave.type = "highpass";
      const agudo = ctx.createBiquadFilter(); agudo.type = "lowpass";
      const comp = ctx.createDynamicsCompressor();
      const ganho = ctx.createGain();
      motor.entrada.connect(grave).connect(agudo).connect(comp).connect(ganho).connect(ctx.destination);
      som.current = { motor, grave, agudo, comp, ganho };
    } catch { /* sem Web Audio */ }
    return som.current;
  }
  // "Tirar ruído" ligado (09/10): a fala vem da voz limpa do serviço, a mesma que o render usa, já tratada como no
  // motor (antes a prévia imitava com filtros e soava bem diferente do vídeo final). Os sons soltos seguem do arquivo deles.
  const vozLimpa = geral.audio.reduzir_ruido && !!urlDaVozLimpa;
  const vozClara = !!geral.audio.voz_clara, nivelar = !!geral.audio.nivelar;
  const midiasDaFala = useMemo(() => new Set(linha.pedacos.map((x) => x.midia)), [linha.pedacos]);
  // fala acelerada (10/10): a voz limpa vem já acelerada do serviço, uma por velocidade, sem afinar a voz
  // o endereço da pasta do app (0.8.16) toca no <video>, mas não deixa ler o áudio: o som vem do serviço
  const somDe = (arquivo: string) => { const u = urlDaMidia(arquivo); return u && ehEnderecoDoApp(u) ? urlNoServidor?.(arquivo) ?? u : u; };
  // corte esticado (30/10, pedido: "aumentei o vídeo e o áudio do que estava cortado ficou mudo"): a voz limpa só cobre
  // o que a montagem usava quando foi pedida (o serviço limpa com 1 s de folga e deixa o resto em silêncio), e o player
  // guardava aquela voz para sempre. Esticar além do coberto pede a voz de novo, já salvo e com outro endereço: o serviço
  // limpa o que falta e, enquanto isso, manda o som original (a troca pela limpa já é automática, logo abaixo).
  const [rodadaDaVoz, setRodadaDaVoz] = useState<Record<string, number>>({});
  const coberturas = useRef(new Map<string, [number, number][]>()); // "<mídia>#<rodada>" → trechos da mídia que essa voz cobre
  const trechosDaMidia = (midia: string) => [...linha.pedacos, ...(linha.sons ?? [])].filter((x) => x.midia === midia)
    .map((x) => [midiaEm(x, x.inicio), midiaEm(x, x.fim)] as [number, number]);
  const urlDoSom = (midia: string, velocidade = 1) => {
    const m = projeto.midias.find((x) => x.id === midia);
    if (!m) return undefined;
    const rodada = rodadaDaVoz[midia] ?? 0, limpa = vozLimpa && midiasDaFala.has(midia) ? urlDaVozLimpa?.(m.arquivo, { voz_clara: vozClara, nivelar, velocidade }) : undefined;
    return (limpa && rodada ? `${limpa}${limpa.includes("?") ? "&" : "?"}c=${rodada}` : limpa) ?? somDe(m.arquivo);
  };
  // a fala e os sons soltos (narração, 04/10) tocam pelo mesmo relógio
  const urlsDaFala = useMemo(() => [...new Set([...linha.pedacos.map((x) => urlDoSom(x.midia, velocidadeDe(x))), ...(linha.sons ?? []).map((x) => urlDoSom(x.midia))])].filter(Boolean) as string[],
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave das urls já diz quando mudou
  [linha.pedacos, linha.sons, chaveDasUrls, vozLimpa, vozClara, nivelar, rodadaDaVoz]);
  // já carrega o áudio ao abrir (o primeiro "tocar" não espera)
  const [versaoDoSom, setVersaoDoSom] = useState(0);
  useEffect(() => { const s = urlsDaFala.length ? somDaPrevia() : null; if (s) {
    // o que cada voz pedida agora vai cobrir (os trechos de hoje com a folga do serviço)
    if (vozLimpa) for (const midia of midiasDaFala) {
      const k = `${midia}#${rodadaDaVoz[midia] ?? 0}`;
      if (!coberturas.current.has(k)) coberturas.current.set(k, coberturaDaVoz(trechosDaMidia(midia)));
    }
    // voz que ainda não estava pronta (ex.: velocidade nova, 16/10): quando chega, o player reagenda e troca o som
    // original do vídeo pela voz limpa sem precisar pausar
    const faltava = urlsDaFala.some((u) => !s.motor.tem(u));
    void Promise.all(urlsDaFala.map((u) => s.motor.carregar(u))).then(() => { marcar("som_pronto"); if (faltava) setVersaoDoSom((v) => v + 1); }, () => marcar("som_falhou"));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a lista de urls já muda com o corte e a rodada da voz
  } }, [urlsDaFala]);
  // vídeo recém-chegado (09/10): a voz limpa ainda não existia e veio o som original; quando o serviço termina,
  // troca sozinho, sem reabrir o editor (tocando, recomeça o som do ponto onde está)
  useEffect(() => {
    if (!urlsDaFala.length) return;
    const id = window.setInterval(() => {
      const s = som.current, pendentes = s ? urlsDaFala.filter((u) => s.motor.provisorio(u)) : [];
      if (!s || !pendentes.length) return;
      void Promise.all(pendentes.map((u) => s.motor.conferir(u))).then((r) => { if (r.some(Boolean)) setVersaoDoSom((v) => v + 1); });
    }, 8000);
    return () => window.clearInterval(id);
  }, [urlsDaFala]);
  // corte esticado além do que a voz limpa cobre: quando o serviço já tem o corte novo, pede a voz de novo
  useEffect(() => {
    if (!vozLimpa || !salvo) return;
    const fora = [...midiasDaFala].filter((midia) => {
      const cobertura = coberturas.current.get(`${midia}#${rodadaDaVoz[midia] ?? 0}`);
      return !!cobertura && !vozCobre(cobertura, trechosDaMidia(midia));
    });
    if (fora.length) setRodadaDaVoz((r) => ({ ...r, ...Object.fromEntries(fora.map((m) => [m, (r[m] ?? 0) + 1])) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- confere a cada mudança do corte, depois de salvo
  }, [linha.pedacos, linha.sons, vozLimpa, salvo]);

  // som da prévia (jeito antigo): cada vídeo da fala passa por filtro + ganho (criado no primeiro "tocar", que é um clique)
  const audio = useRef<{ ctx: AudioContext; nos: Map<HTMLVideoElement, { grave: BiquadFilterNode; agudo: BiquadFilterNode; comp: DynamicsCompressorNode; ganho: GainNode; mudo: GainNode }> } | null>(null);
  /** Cala ou solta um vídeo da fala. Com o filtro de som ligado, pelo volume do filtro: no Safari, ligar o som do
      PRÓPRIO vídeo (muted) enquanto ele toca volta o tempo dele ~0,2 s e forçava um pulo a cada corte (registro de 03/10). */
  function calar(v: HTMLVideoElement, sim: boolean, vol = 1) {
    const n = audio.current?.ctx.state === "running" ? audio.current.nos.get(v) : undefined;
    if (n) { if (v.muted) v.muted = false; if (v.volume !== 1) v.volume = 1; n.mudo.gain.value = sim ? 0 : vol; return; }
    v.muted = sim || vol === 0;
    if (!sim) v.volume = Math.min(1, vol);
  }
  function ajustarSom() {
    const limpo = geral.audio.reduzir_ruido;
    const a = audio.current;
    const nosDoSom = som.current ? [som.current] : [];
    for (const n of [...(a ? a.nos.values() : []), ...nosDoSom]) {
      // voz tratada no serviço tocando: já vem limpa, com voz clara, volume igual e em -14 LUFS; aqui só o volume final
      const jaLimpa = vozLimpa && n === som.current && porBuffer.current;
      if (jaLimpa) {
        n.grave.frequency.value = 10; n.agudo.frequency.value = 20000; n.comp.threshold.value = 0; n.comp.ratio.value = 1;
        n.ganho.gain.value = silencio ? 0 : Math.pow(10, (geral.audio.volume_alvo + 14) / 20);
        continue;
      }
      n.grave.frequency.value = limpo ? 110 : geral.audio.voz_clara ? 90 : 10;      // tira ronco e vento (voz clara: o grave embolado)
      n.agudo.frequency.value = limpo ? 7500 : 20000;  // tira chiado
      // segura picos e deixa a voz mais igual; "volume igual" aperta mais (os trechos baixos sobem)
      n.comp.threshold.value = geral.audio.nivelar ? -38 : limpo ? -30 : 0;
      n.comp.ratio.value = geral.audio.nivelar ? 5 : limpo ? 3 : 1;
      // -14 LUFS é a referência do preset; cada dB a menos baixa o volume
      n.ganho.gain.value = silencio ? 0 : Math.pow(10, (geral.audio.volume_alvo + 14) / 20) * (limpo ? 1.25 : 1);
    }
  }
  // Só liga o filtro com o mixer rodando: no Safari e no app (WebKit) um mixer criado fora do clique
  // nasce travado, e o vídeo ligado a ele não anda (visto em 02/10). Travado = som original, sem filtro.
  function conectarFontes() {
    const a = audio.current;
    if (!a || a.ctx.state !== "running") return;
    for (const v of [...Object.values(fala.current), ...Object.values(falaB.current)]) {
      if (!v || a.nos.has(v)) continue;
      try {
        const fonte = a.ctx.createMediaElementSource(v);
        const grave = a.ctx.createBiquadFilter(); grave.type = "highpass";
        const agudo = a.ctx.createBiquadFilter(); agudo.type = "lowpass";
        const comp = a.ctx.createDynamicsCompressor();
        const ganho = a.ctx.createGain();
        const mudo = a.ctx.createGain(); // calar sem mexer no "muted" do vídeo (ver calar)
        fonte.connect(grave).connect(agudo).connect(comp).connect(ganho).connect(mudo).connect(a.ctx.destination);
        a.nos.set(v, { grave, agudo, comp, ganho, mudo });
      } catch { /* já ligado ou sem Web Audio: segue com o som original */ }
    }
    ajustarSom();
  }
  function ligarSom() { if (!porBuffer.current) conectarFontes(); ajustarSom(); }

  /** No clique de tocar (gesto da pessoa): cria e destrava o mixer e já põe o vídeo da vez para tocar.
      Safari/WebKit só deixam tocar com som e destravar o áudio dentro do gesto. */
  function destravar() {
    const s = somDaPrevia();
    if (s && s.motor.ctx.state !== "running") void s.motor.ctx.resume().catch(() => {});
    // com o som por trechos pronto, os vídeos nem passam pelo filtro: ficam mudos (o jeito mais estável no Safari)
    const prontoPorTrechos = !!s && urlsDaFala.length > 0 && urlsDaFala.every((u) => s.motor.tem(u));
    if (!prontoPorTrechos) {
      if (!audio.current) { try { audio.current = { ctx: new AudioContext(), nos: new Map() }; } catch { /* sem Web Audio */ } }
      const a = audio.current;
      if (a && a.ctx.state !== "running") void a.ctx.resume().then(conectarFontes).catch(() => {});
    }
    const t = tRef.current >= linha.duracao - 0.05 ? 0 : tRef.current;
    const p = linha.pedacos.find((x) => t >= x.inicio && t < x.fim) ?? linha.pedacos[0];
    if (trilha.current && musica && musica.volume > 0) void trilha.current.play().catch(() => {}); // Safari: só toca se começar no clique
    for (const m of midias) {
      const w = outraDe(m.id);
      // a reserva também fica liberada para tocar COM som (no Safari, liberar mudo não vale para depois)
      if (w) { w.muted = prontoPorTrechos; const vol = w.volume; w.volume = 0; void w.play().then(() => { w.pause(); w.volume = vol; }).catch(() => { w.volume = vol; }); }
      const v = falaDe(m.id);
      if (!v) continue;
      if (prontoPorTrechos) v.muted = true; // o som vem dos trechos: o vídeo nunca toca com som
      if (p && m.id === p.midia) {
        const alvo = midiaEm(p, t);
        if (Math.abs(v.currentTime - alvo) > 0.3) v.currentTime = alvo;
        void v.play().catch(() => {});
      } else {
        // as outras mídias também ficam liberadas para tocar depois, na troca de trecho
        void v.play().then(() => v.pause()).catch(() => {});
      }
    }
  }
  if (controle) controle.current = { destravar };
  useEffect(() => { ajustarSom(); });

  // pinta o vídeo da vez no canvas: cobre o quadro, escala pelo zoom e recorta a partir do foco
  // transição na prévia (M3): na troca de trecho tocando, guarda o último quadro do trecho que sai e
  // mistura com o que entra, imitando o xfade do motor (que centra a passagem no corte)
  const congelado = useRef<HTMLCanvasElement | null>(null);
  // cor de cada trecho (a Cora pode dar um look a um só): a prévia usava a do primeiro no vídeo inteiro, e o final não
  const cores = useMemo(() => new Map(linha.pedacos.map((x) => {
    const e = estiloDoPedaco(projeto, x.id), grade = gradeDoEstilo(presetEfetivo(e.preset, e.propriedades).imagem as Record<string, unknown>);
    return [x.id, { grade, filtro: filtroCss(grade), vinheta: vinhetaCss(grade) }] as const;
  })), [projeto, linha]);
  const coresRef = useRef(cores); coresRef.current = cores;
  const corAgora = () => coresRef.current.get(pedacoNaTela.current ?? "") ?? { grade: gradeDoEstilo({}), filtro: "none", vinheta: "none" };
  const vinhetaEl = useRef<HTMLDivElement>(null);
  const quadro = useRef<HTMLCanvasElement | null>(null);
  const passagem = useRef<{ tipo: string; p: number } | null>(null);
  const pedacoNaTela = useRef<string | null>(null);
  const tela2d = (w: number, h: number, ref: React.MutableRefObject<HTMLCanvasElement | null>) => {
    if (!ref.current) ref.current = document.createElement("canvas");
    if (ref.current.width !== w || ref.current.height !== h) { ref.current.width = w; ref.current.height = h; }
    return ref.current;
  };
  const cheio = useRef<HTMLCanvasElement | null>(null);
  const zoomDeEfeito = (t: number) => { const c = centroDoZoom(linha.efeitos, t); return { ez: zoomDosEfeitos(linha.efeitos, t), ex: c.x, ey: c.y }; };
  /** a janela do apresentador, no canvas de cima (limpo a cada quadro) */
  function pintarAcima() {
    const c = acimaTela.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    if (porCima.some((o) => o.acima)) pintarPorCima(ctx, c.width, c.height, () => true, true);
  }
  function pintar() {
    pintarAcima();
    const c = tela.current, q = atual.current;
    if (!c || !q || q.v.readyState < 2 || !q.v.videoWidth) return;
    marcar("primeiro_quadro");
    const cor = corAgora();
    if (vinhetaEl.current) vinhetaEl.current.style.background = cor.vinheta;
    const telaCtx = c.getContext("2d");
    if (!telaCtx) return;
    const W = c.width, H = c.height, { w, h } = tamanhoDe(q.v);
    // moldura / tela dividida: o quadro inteiro é desenhado à parte e vai, encolhido, para a janela
    const jv = janelaDoVideo(linha.efeitos, tRef.current);
    const ctx = jv ? tela2d(W, H, cheio).getContext("2d")! : telaCtx;
    const s = Math.max(W / w, H / h) * q.zoom * q.ez;
    const dw = w * s, dh = h * s;
    const x0 = q.ex * W + ((W - dw / q.ez) * q.fx - q.ex * W) * q.ez, y0 = q.ey * H + ((H - dh / q.ez) * q.fy - q.ey * H) * q.ez;
    const tr = passagem.current;
    if (!tr || !congelado.current) {
      ctx.filter = cor.filtro;
      ctx.drawImage(q.v, 0, 0, w, h, x0, y0, dw, dh);
      comporGrade(ctx, cor.grade, W, H, tRef.current);
    } else {
      const cur = tela2d(W, H, quadro), cx = cur.getContext("2d")!;
      cx.filter = cor.filtro;
      cx.drawImage(q.v, 0, 0, w, h, x0, y0, dw, dh);
      comporGrade(cx, cor.grade, W, H, tRef.current);
      comporPassagem(ctx, tr.tipo, tr.p, congelado.current, cur, W, H);
    }
    // a pessoa recortada, por cima dos efeitos "atrás da pessoa" (sem moldura nem passagem acontecendo)
    // vídeo por cima: os "atrás da pessoa" no quadro (por baixo dela); com a pessoa recortada na tela, os outros
    // vão na camada dela, por cima (06/10)
    if (!jv) pintarPorCima(telaCtx, W, H, (o) => !!o.atras);
    const comPessoa = pintarPessoa(q, W, H, dw, dh, x0, y0, !jv && !(tr && congelado.current));
    if (!jv) {
      const pctx = pessoaTela.current?.getContext("2d");
      if (comPessoa && pctx) pintarPorCima(pctx, W, H, (o) => !o.atras); else pintarPorCima(telaCtx, W, H, (o) => !o.atras);
      return;
    }
    telaCtx.save();
    telaCtx.filter = "none"; telaCtx.globalAlpha = 1; telaCtx.globalCompositeOperation = "source-over";
    telaCtx.fillStyle = "#000"; telaCtx.fillRect(0, 0, W, H);
    telaCtx.drawImage(cheio.current!, jv.x * W, jv.y * H, jv.s * W, jv.s * H);
    // vídeo da outra metade (tela dividida): cobre a metade, entrando junto com a janela
    for (const o of metades) {
      const v = metade.current[o.midia];
      if (!v || v.readyState < 2 || !v.videoWidth || tRef.current < o.inicio || tRef.current >= o.fim) continue;
      const d = deslizeDaOutraMetade(o, tRef.current), ow = o.janela.w * W, oh = o.janela.h * H;
      const tv = tamanhoDe(v), k = Math.max(ow / tv.w, oh / tv.h), sw = ow / k, sh = oh / k;
      telaCtx.drawImage(v, (tv.w - sw) / 2, (tv.h - sh) / 2, sw, sh, d.x * W, d.y * H, ow, oh);
    }
    telaCtx.restore();
    pintarPorCima(telaCtx, W, H);
  }

  // ---------- tirar o fundo (04/10): a imagem vem da metade de cima e o molde da de baixo do mesmo vídeo
  const corDaPessoa = useRef<HTMLCanvasElement | null>(null);
  const moldeDaPessoa = useRef<HTMLCanvasElement | null>(null);
  /** Desenha em `destino` o pedaço (sx, sy, sw, sh) da imagem do vídeo empilhado em (dx, dy, dw, dh), só onde o molde é pessoa. */
  function desenharRecortado(destino: CanvasRenderingContext2D, v: HTMLVideoElement, src: [number, number, number, number], dst: [number, number, number, number], antes?: (c: CanvasRenderingContext2D, w: number, h: number) => void, contorno = 0) {
    const { h } = tamanhoDe(v);
    const [sx, sy, sw, sh] = src, [dx, dy, dw, dh] = dst;
    const W = Math.max(2, Math.round(dw)), H = Math.max(2, Math.round(dh));
    const cor = tela2d(W, H, corDaPessoa), cc = cor.getContext("2d")!;
    cc.clearRect(0, 0, W, H);
    antes?.(cc, W, H);
    cc.drawImage(v, sx, sy, sw, sh, 0, 0, W, H);
    // molde em meia resolução: cinza → transparência (branco = pessoa)
    const mw = Math.max(2, Math.round(W / 2)), mh = Math.max(2, Math.round(H / 2));
    const m = tela2d(mw, mh, moldeDaPessoa), mc = m.getContext("2d", { willReadFrequently: true })!;
    mc.clearRect(0, 0, mw, mh);
    mc.drawImage(v, sx, sy + h, sw, sh, 0, 0, mw, mh);
    const img = mc.getImageData(0, 0, mw, mh), d = img.data;
    for (let i = 0; i < d.length; i += 4) d[i + 3] = d[i];
    mc.putImageData(img, 0, 0);
    cc.save(); cc.filter = "none"; cc.globalCompositeOperation = "destination-in"; cc.drawImage(m, 0, 0, W, H); cc.restore();
    // contorno branco (07/10, colagem): a silhueta pintada de branco, em volta, antes da pessoa
    if (contorno > 0) {
      destino.save(); destino.filter = "brightness(0) invert(1)";
      for (let a = 0; a < 16; a++) destino.drawImage(cor, dx + Math.cos(a * Math.PI / 8) * contorno, dy + Math.sin(a * Math.PI / 8) * contorno);
      destino.restore();
    }
    destino.drawImage(cor, dx, dy);
  }
  function pintarPessoa(q: { v: HTMLVideoElement }, W: number, H: number, dw: number, dh: number, x0: number, y0: number, pode: boolean): boolean {
    const pc = pessoaTela.current, pctx = pc?.getContext("2d");
    if (!pc || !pctx) return false;
    pctx.clearRect(0, 0, pc.width, pc.height);
    const t = tRef.current;
    // atrás da pessoa: efeito de texto/imagem ou vídeo por cima com a opção (06/10)
    const algoAtras = linha.efeitos.some((x) => vaiAtras(x) && t >= x.inicio && t < x.fim) || porCima.some((o) => o.atras && t >= o.inicio && t < o.fim);
    if (!pode || !(temAtras || porCima.some((o) => o.atras)) || !tamanhoDe(q.v).empilhado || !algoAtras) return false;
    const { w, h } = tamanhoDe(q.v);
    // o vídeo inteiro (como no quadro principal) e, por cima, só a pessoa
    // recorta só o que aparece na tela (a parte do vídeo que cabe no quadro)
    const k = dw / w, sx = Math.max(0, -x0 / k), sy = Math.max(0, -y0 / k), sw = Math.min(w - sx, W / k), sh = Math.min(h - sy, H / k);
    const comContorno = linha.efeitos.some((x) => vaiAtras(x) && ["sim", "true", true].includes((x.parametros as Record<string, unknown>)?.contorno_pessoa as string) && t >= x.inicio && t < x.fim);
    desenharRecortado(pctx, q.v, [sx, sy, sw, sh], [Math.max(0, x0), Math.max(0, y0), sw * k, sh * k], (c) => { c.filter = corAgora().filtro; }, comContorno ? Math.max(2, W * 0.009) : 0);
    comporGradeNaPessoa(pctx, W, H);
    pintarClones(pctx, W, H, t);
    return true;
  }
  /** Clone (15/10): cópias da pessoa recortada, deslocadas para os lados, por trás dela (igual ao motor). */
  const cloneTela = useRef<HTMLCanvasElement | null>(null);
  function pintarClones(pctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
    const clones = linha.efeitos.filter((x) => x.receita === "clone" && t >= x.inicio && t < x.fim);
    if (!clones.length) return;
    const c = tela2d(W, H, cloneTela), cc = c.getContext("2d")!;
    cc.clearRect(0, 0, W, H); cc.drawImage(pctx.canvas, 0, 0);
    const lados = [-0.3, 0.3, -0.58, 0.58];
    pctx.save(); pctx.globalCompositeOperation = "destination-over";
    for (const x of clones) {
      const n = Math.max(1, Math.min(4, Math.round(Number((x.parametros as Record<string, unknown>)?.copias) || 2)));
      for (let j = 0; j < n; j++) {
        const a = x.inicio + j * 0.2, fora = Math.max(a + 0.1, x.fim - 0.25);
        const alfa = Math.min(Math.max(0, Math.min(1, (t - a) / 0.2)), 1 - Math.max(0, Math.min(1, (t - fora) / 0.25)));
        if (alfa <= 0) continue;
        pctx.globalAlpha = alfa; pctx.drawImage(c, lados[j % 4] * W, 0);
      }
    }
    pctx.restore();
  }
  /** O look de cor também na pessoa (só onde ela está). */
  function comporGradeNaPessoa(pctx: CanvasRenderingContext2D, W: number, H: number) {
    const g = tela2d(W, H, gradeDaPessoa), gc = g.getContext("2d")!;
    gc.clearRect(0, 0, W, H); gc.drawImage(pctx.canvas, 0, 0);
    comporGrade(gc, corAgora().grade, W, H, tRef.current);
    gc.globalCompositeOperation = "destination-in"; gc.drawImage(pctx.canvas, 0, 0); gc.globalCompositeOperation = "source-over";
    pctx.clearRect(0, 0, W, H); pctx.drawImage(g, 0, 0);
  }
  const gradeDaPessoa = useRef<HTMLCanvasElement | null>(null);
  /** Efeito "Vídeo por cima": cada vídeo na caixa dele, inteiro ou só a pessoa. */
  function pintarPorCima(ctx: CanvasRenderingContext2D, W: number, H: number, quais: (o: (typeof porCima)[number]) => boolean = () => true, soAcima = false) {
    const t = tRef.current;
    for (const o of porCima) {
      // janela do apresentador (29/11): só no canvas de cima, acima das camadas desenhadas
      if (!!o.acima !== soAcima) continue;
      if (!quais(o)) continue;
      const v = porCimaV.current[o.midia];
      if (!v || v.readyState < 2 || !v.videoWidth || t < o.inicio || t >= o.fim) continue;
      const { w, h, empilhado } = tamanhoDe(v);
      const bw = o.w * W, bh = o.h * H, bx = (o.cx - o.w / 2) * W, by = (o.cy - o.h / 2) * H;
      // cobre a caixa (corta o que sobra no centro)
      let k = Math.max(bw / w, bh / h) * (o.zoom || 1), sw = bw / k, sh = bh / k, sx = (w - sw) / 2;
      let sy = Math.max(0, Math.min(h - sh, (o.foco ?? 0.5) * h - sh / 2)); // aproxima no rosto (foco = altura dele)
      // janela do apresentador (29/11): o recorte segue o rosto (a mesma trilha do motor)
      if (o.seguirRosto) {
        const m = projeto.midias.find((x) => x.id === o.midia);
        const tr = m ? trilhaDoRosto(m, o.inicio_midia, o.inicio_midia + (o.fim - o.inicio) * (o.velocidade || 1)) : null;
        if (tr) { const c = pontoDaTrilha(tr, o.inicio_midia + (t - o.inicio)); sx = Math.max(0, Math.min(w - sw, c.x * w - sw / 2)); sy = Math.max(0, Math.min(h - sh, c.y * h - sh * 0.42)); }
      }
      // tela de produto (28/11): a câmera mostra a área da vez, a mesma conta do motor
      if (o.camera) {
        const c = cameraEm(o.camera.areas, t - o.inicio + (o.camera.desde || 0), o.camera.aspectoCaixa, o.camera.aspectoMidia);
        sh = c.h * h; sw = sh * o.camera.aspectoCaixa; k = bh / sh;
        sx = Math.max(0, Math.min(w - sw, c.cx * w - sw / 2)); sy = Math.max(0, Math.min(h - sh, c.cy * h - sh / 2));
      }
      ctx.save(); ctx.filter = "none"; ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      // bolinha (06/10): só o círculo da caixa
      if (o.circulo) { ctx.beginPath(); ctx.arc(bx + bw / 2, by + bh / 2, Math.min(bw, bh) / 2, 0, Math.PI * 2); ctx.clip(); }
      else if (o.raio) { ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, Math.min(bw, bh) * Math.min(0.5, o.raio)); ctx.clip(); }
      if (o.semFundo && empilhado) desenharRecortado(ctx, v, [sx, sy, sw, sh], [bx, by, bw, bh]);
      else ctx.drawImage(v, sx, sy, sw, sh, bx, by, bw, bh);
      ctx.restore();
    }
  }

  // desenha um instante: qual vídeo aparece, em que ponto, com que zoom
  function mostrar(t: number, tocar: boolean) {
    const p = linha.pedacos.find((x) => t >= x.inicio && t < x.fim) ?? linha.pedacos[linha.pedacos.length - 1];
    if (!p) return;
    if (tocar) tRef.current = t; // o tempo deste quadro, para tudo o que é pintado nele
    // troca de trecho tocando: o quadro que estava na tela vira o "que sai" da passagem
    if (tocar && pedacoNaTela.current && pedacoNaTela.current !== p.id && p.transicao && tela.current) {
      const c = tela2d(tela.current.width, tela.current.height, congelado);
      c.getContext("2d")!.drawImage(tela.current, 0, 0);
    }
    // trocou de trecho tocando: pula SEMPRE para o começo do novo (com a folga de 0,3 s, um corte curto
    // não pulava — o vídeo seguia pelo pedaço cortado e o relógio voltava; visto em 03/10)
    const trocou = pedacoNaTela.current !== p.id;
    const anterior = linha.pedacos.find((x) => x.id === pedacoNaTela.current);
    pedacoNaTela.current = p.id;
    // corte tocando dentro da mesma mídia: se a reserva já está no começo deste trecho, ela vira a da vez
    let virou = false;
    if (tocar && trocou && anterior?.midia === p.midia) {
      const w = outraDe(p.midia);
      if (w && w.readyState >= 2 && !w.seeking && Math.abs(w.currentTime - midiaEm(p, t)) < 0.45) { vez.current[p.midia] = vez.current[p.midia] ? 0 : 1; virou = true; }
      reg("corte", { t: +t.toFixed(3), de: anterior.id, para: p.id, alvo: +midiaEm(p, t).toFixed(3), virou,
        reserva: w ? { ct: +w.currentTime.toFixed(3), rs: w.readyState, parado: w.paused, pulando: w.seeking } : null });
    } else if (tocar && trocou) reg("corte", { t: +t.toFixed(3), de: anterior?.id ?? null, para: p.id, outraMidia: true });
    const proximo = linha.pedacos[linha.pedacos.findIndex((x) => x.id === p.id) + 1];
    passagem.current = tocar && p.transicao && t - p.inicio < p.transicao.duracao
      ? { tipo: p.transicao.tipo, p: Math.max(0, Math.min(1, (t - p.inicio) / p.transicao.duracao)) } : null;
    const a = linha.apoios.find((x) => t >= x.inicio && t < x.fim);
    for (const m of midias) {
      const v = falaDe(m.id);
      if (!v) continue;
      const ativo = m.id === p.midia;
      // Reserva do próximo trecho (03/10): fica parada um pouco antes do começo dele e, a meio segundo do
      // corte, já começa a tocar muda e escondida — chega ao corte em movimento. No Safari/WebKit dar play
      // num vídeo parado também demora; só deixar parado no ponto ainda travava no app do Mac.
      const w = outraDe(m.id);
      const reserva = tocar && proximo?.midia === m.id ? (ativo ? w : v) : null;
      for (const x of [w, ativo ? null : v]) {
        if (!x || x === reserva) continue;
        if (!x.paused) x.pause();
        calar(x, true);
      }
      if (reserva) {
        // 1 s antes: no Safari o vídeo leva até ~1 s para começar a andar depois do play (registro de 03/10)
        const ANTES = 1, faltam = p.fim - t, vProx = velocidadeDe(proximo!);
        calar(reserva, true);
        acelerar(reserva, vProx);
        if (faltam <= ANTES) {
          const pos = Math.max(0, proximo!.de - faltam * vProx);
          if (!reserva.seeking && Math.abs(reserva.currentTime - pos) > 0.35) reserva.currentTime = pos;
          if (reserva.paused) void reserva.play().catch(() => {});
        } else {
          if (!reserva.paused) reserva.pause();
          // posiciona só perto do corte: logo depois de um corte, dois pulos ao mesmo tempo disputam o Safari
          const pos = Math.max(0, proximo!.de - ANTES * vProx);
          if (faltam < 3 && !reserva.seeking && Math.abs(reserva.currentTime - pos) > 0.05) reserva.currentTime = pos;
        }
      }
      if (ativo) {
        const alvo = midiaEm(p, t);
        // 11/10 (diagnóstico no app do Mac): com o som como relógio, o vídeo que arranca devagar ficava atrás e era
        // pulado a cada 0,35 s — 10 pulos seguidos no começo, cada um travando a imagem ("picando no início").
        // Agora, dentro do mesmo trecho, o vídeo (que está mudo nesse modo) alcança o som acelerando ou freando de leve;
        // só pula se passar de 1 s.
        const suave = tocar && porBuffer.current && !trocou && !v.paused && !v.seeking;
        const atraso = alvo - v.currentTime; // + = vídeo atrás do som
        if (suave && Math.abs(atraso) <= 1) {
          const vel = velocidadeDe(p), k = Math.abs(atraso) < 0.06 ? 1 : 1 + Math.max(-0.15, Math.min(0.25, atraso * 0.6));
          if (Math.abs(v.playbackRate - vel * k) > 0.01) v.playbackRate = vel * k;
          if (!v.preservesPitch) v.preservesPitch = true;
        } else acelerar(v, velocidadeDe(p));
        // no corte, vídeo que já chega tocando (a reserva) segue: corrigir 0,05 s com um pulo travava no Safari;
        // só pula quem estava parado ou longe do ponto
        // (o MESMO vídeo seguindo depois de um corte sem reserva pronta pula sempre: senão o corte curto some)
        const chegouEmMovimento = !v.paused && (virou || anterior?.midia !== p.midia);
        // tocando, cada pulo custa caro no Safari: só corrige diferença grande
        // 11/10 (diagnóstico): depois de um pulo, o vídeo do app leva um tempo para voltar a tocar; pular de novo a cada
        // 0,35 s nesse meio-tempo (7 pulos em 2 s) fazia ele nunca voltar — imagem picando e fala atrasada
        const acabouDePular = tocar && performance.now() - (ultimoPulo.get(v) ?? 0) < 1000;
        const folga = !tocar ? 0.02 : trocou ? (chegouEmMovimento ? 0.5 : 0.04) : suave ? 1 : acabouDePular ? 1.5 : porBuffer.current ? 0.35 : 0.5;
        if (Math.abs(v.currentTime - alvo) > folga) {
          if (tocar) ultimoPulo.set(v, performance.now()); if (tocar) reg("pulo", { video: nomeDoVideo(v), de: +v.currentTime.toFixed(3), para: +alvo.toFixed(3), t: +t.toFixed(3) }); v.currentTime = tocar ? alvo : alvo + NO_QUADRO; }
        const vol = p.volume ?? 1; // pedaço ou faixa de voz silenciados
        calar(v, tocar && porBuffer.current, Math.min(1, vol)); // som por trechos: o vídeo só desenha
        // AbortError = uma pausa ou troca de endereço daqui mesmo interrompeu o pedido (vídeo ainda carregando); o próximo
        // quadro pede de novo. Só para quando o navegador recusa tocar.
        if (tocar && v.paused) void v.play().catch((e: unknown) => { if ((e as DOMException)?.name !== "AbortError") onParar(); });
        if (!tocar && !v.paused) v.pause();
        const dur = p.fim - p.inicio;
        const z = p.enquadramento.zoom + ((p.enquadramento.zoom_fim ?? p.enquadramento.zoom) - p.enquadramento.zoom) * Math.min(1, (t - p.inicio) / dur);
        if (!a) atual.current = { v, zoom: z, fx: p.enquadramento.foco_x, fy: p.enquadramento.foco_y, ...zoomDeEfeito(t) };
      }
      const va = apoio.current[m.id];
      if (va) {
        if (a && a.midia === m.id) {
          const alvo = a.de + (t - a.inicio);
          if (Math.abs(va.currentTime - alvo) > (tocar ? (trocou ? 0.04 : 0.3) : 0.02)) va.currentTime = alvo;
          if (tocar && va.paused) void va.play().catch(() => {});
          if (!tocar && !va.paused) va.pause();
          const dur = a.fim - a.inicio;
          const z = a.enquadramento.zoom + ((a.enquadramento.zoom_fim ?? a.enquadramento.zoom) - a.enquadramento.zoom) * Math.min(1, (t - a.inicio) / dur);
          atual.current = { v: va, zoom: z, fx: a.enquadramento.foco_x, fy: a.enquadramento.foco_y, ...zoomDeEfeito(t) };
        } else if (!va.paused) va.pause();
      }
    }
    // música: segue o relógio do vídeo, repete se acabar; "abaixa sob a voz" vira um volume menor na prévia
    const tr = trilha.current;
    if (tr && musica) {
      const dur = tr.duration || Infinity;
      const alvo = (musica.de + t) % dur;
      if (Math.abs(tr.currentTime - alvo) > (tocar ? 0.35 : 0.05)) tr.currentTime = alvo;
      tr.volume = silencio ? 0 : Math.max(0, Math.min(1, musica.volume * (musica.abaixa_na_voz ? 0.6 : 1)));
      if (tocar && tr.paused && musica.volume > 0) void tr.play().catch(() => {});
      if ((!tocar || musica.volume === 0) && !tr.paused) tr.pause();
    }
    for (const o of metades) {
      const v = metade.current[o.midia];
      if (!v) continue;
      if (t >= o.inicio && t < o.fim) {
        const alvo = o.inicio_midia + (t - o.inicio);
        if (Math.abs(v.currentTime - alvo) > (tocar ? 0.3 : 0.02)) v.currentTime = alvo;
        if (tocar && v.paused) void v.play().catch(() => {});
        if (!tocar && !v.paused) v.pause();
      } else if (!v.paused) v.pause();
    }
    // trechos (28/11): várias caixas usam a mesma gravação; a que não está na vez não pausa a que está
    const ativasPorCima = new Set(porCima.filter((o) => t >= o.inicio && t < o.fim).map((o) => o.midia));
    for (const o of porCima) {
      const v = porCimaV.current[o.midia];
      if (!v) continue;
      if (!(t >= o.inicio && t < o.fim) && ativasPorCima.has(o.midia)) continue;
      if (t >= o.inicio && t < o.fim) {
        // tela de produto (28/11): a gravação pode andar acelerada
        const vel = o.velocidade || 1;
        if (v.playbackRate !== vel) v.playbackRate = vel;
        const alvo = o.inicio_midia + (t - o.inicio) * vel;
        if (Math.abs(v.currentTime - alvo) > (tocar ? 0.3 : 0.02)) v.currentTime = alvo;
        if (tocar && v.paused) void v.play().catch(() => {});
        if (!tocar && !v.paused) v.pause();
      } else if (!v.paused) v.pause();
    }
    const medir = perfil.current;
    let c0 = medir ? performance.now() : 0;
    pintar();
    if (medir) { const c1 = performance.now(); medir.pintar += c1 - c0; c0 = c1; }
    // parado: repinta quando o quadro pedido chegar (o "seeked" às vezes vem antes do quadro)
    // 06/12: um pedido por vez. Antes cada redesenho parado pedia mais um, e todos chegavam juntos no 1º quadro do play.
    quadroPedido.current?.();
    quadroPedido.current = null;
    const vq = atual.current?.v as (HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (id: number) => void }) | undefined;
    if (!tocar && vq?.requestVideoFrameCallback) {
      const id = vq.requestVideoFrameCallback(() => { quadroPedido.current = null; pintar(); });
      quadroPedido.current = () => vq.cancelVideoFrameCallback?.(id);
    }
    camada.current?.desenhar(t);
    if (camadaEl.current) camadaEl.current.style.visibility = escondeLegenda(linha.efeitos, t) ? "hidden" : ""; // colagem: a frase no papel é a legenda
    if (medir) { const c1 = performance.now(); medir.legenda += c1 - c0; c0 = c1; }
    efeitos.current?.desenhar(t);
    efeitosAtras.current?.desenhar(t);
    if (medir) medir.efeitos += performance.now() - c0;
  }

  // parado: o quadro chega depois do pulo — pinta quando ele chegar
  useEffect(() => {
    const vs = [...Object.values(fala.current), ...Object.values(falaB.current), ...Object.values(apoio.current), ...Object.values(metade.current), ...Object.values(porCimaV.current)].filter(Boolean) as HTMLVideoElement[];
    const repinta = () => pintar();
    vs.forEach((v) => { v.addEventListener("seeked", repinta); v.addEventListener("loadeddata", repinta); });
    return () => vs.forEach((v) => { v.removeEventListener("seeked", repinta); v.removeEventListener("loadeddata", repinta); });
  });

  // parado: mostra o instante pedido
  useEffect(() => { if (!tocando) mostrar(tempo, false); });

  // tocando: o relógio é o vídeo da fala; no fim do pedaço, pula para o próximo
  useEffect(() => {
    if (!tocando) return;
    ligarSom();
    let t = tRef.current >= linha.duracao - 0.05 ? 0 : tRef.current;
    let ultimo = performance.now();
    setTVivo(t);
    relogioDaPrevia.avisar(t); relogioDaPrevia.tocar(true);
    let id = 0, espera = 0, ultimoDoVideo = -1, ultimaAmostra = 0;
    registro.current = []; inicioDoRegistro.current = performance.now();
    // som por trechos, se o áudio de todas as mídias já carregou
    const sd = som.current;
    const urlDe = urlDoSom;
    // fala acelerada: o som por trechos (Web Audio) afinaria a voz do arquivo original; o vídeo toca o som com a voz no
    // tom (preservesPitch). Com a voz limpa do serviço, ela já vem acelerada sem afinar (10/10) e segue por trechos.
    const acelerada = linha.pedacos.some((x) => velocidadeDe(x) !== 1);
    porBuffer.current = (!acelerada || vozLimpa) && !!sd && sd.motor.tocar([...linha.pedacos.map((x) => ({ midia: x.midia, de: x.de, inicio: x.inicio, fim: x.fim, volume: x.volume, velocidade: velocidadeDe(x) })),
      ...(linha.sons ?? []).map((x) => ({ midia: x.midia, de: x.de, inicio: x.inicio, fim: x.fim, volume: x.volume }))], t, urlDe);
    if (porBuffer.current) { ajustarSom(); [...Object.values(fala.current), ...Object.values(falaB.current)].forEach((v) => v && calar(v, true)); }
    // fala acelerada: a voz sai do vídeo, mas os sons soltos (efeitos sonoros, narração) ainda vêm daqui — antes ficavam
    // calados (07/10: "os sons não estão saindo" num vídeo a 1,1×)
    else if (sd && linha.sons?.length) sd.motor.tocar(linha.sons.map((x) => ({ midia: x.midia, de: x.de, inicio: x.inicio, fim: x.fim, volume: x.volume })), t, urlDe);
    reg("tocar", { t: +t.toFixed(3), porBuffer: porBuffer.current, ctx: sd?.motor.ctx.state ?? null });
    // eventos de mídia dos vídeos da fala (o que o navegador faz de verdade a cada corte)
    const vids = [...Object.values(fala.current), ...Object.values(falaB.current)].filter(Boolean) as HTMLVideoElement[];
    const tipos = ["seeking", "seeked", "waiting", "playing", "pause", "stalled", "play"];
    const ouvinte = (ev: Event) => { const v = ev.target as HTMLVideoElement; reg(ev.type, { video: nomeDoVideo(v), ct: +v.currentTime.toFixed(3), rs: v.readyState, mudo: v.muted, ganho: audio.current?.nos.get(v)?.mudo.gain.value ?? null }); };
    vids.forEach((v) => tipos.forEach((tp) => v.addEventListener(tp, ouvinte)));
    let quadroAnterior = 0, ultimoEstado = 0;
    perfil.current = onDiagnostico ? { quadros: 0, passo: 0, pintar: 0, legenda: 0, efeitos: 0, desde: performance.now() } : null;
    const passo = (agora: number) => {
      const inicioDoPasso = performance.now();
      const pf = perfil.current;
      if (pf && agora - pf.desde > 1000) {
        const n = Math.max(1, pf.quadros), ms = agora - pf.desde, r = (x: number) => Math.round((x / n) * 10) / 10;
        reg("perfil", { t: Math.round(t * 10) / 10, qps: Math.round((pf.quadros / ms) * 1000), quadro_ms: r(ms), passo_ms: r(pf.passo), pintar_ms: r(pf.pintar), legenda_ms: r(pf.legenda), efeitos_ms: r(pf.efeitos), resto_ms: r(ms - pf.passo) });
        Object.assign(pf, { quadros: 0, passo: 0, pintar: 0, legenda: 0, efeitos: 0, desde: agora });
      }
      // diagnóstico (11/10): quadro da prévia que demorou (a imagem "picando" no app do Mac)
      if (onDiagnostico && quadroAnterior && agora - quadroAnterior > 50) reg("quadro_lento", { ms: Math.round(agora - quadroAnterior), t: Math.round(t * 100) / 100, visivel: document.visibilityState });
      quadroAnterior = agora;
      if (porBuffer.current && sd) {
        // relógio = o som (estável, nunca volta); os vídeos só seguem
        const tSom = sd.motor.agora();
        if (tSom > t) t = tSom;
      }
      const p = linha.pedacos.find((x) => t >= x.inicio && t < x.fim);
      if (!p) { onTempo(linha.duracao); onParar(); return; }
      const v = falaDe(p.midia);
      // o 1º quadro pode ter hora anterior ao play: no ponto zero o tempo ficava negativo, fora de todo trecho, e o play morria
      const dt = Math.max(0, agora - ultimo) / 1000;
      // o vídeo só dita o relógio quando está dentro do trecho (logo depois do pulo ele ainda pode estar fora)
      const dentroDoTrecho = v && !v.paused && !v.seeking && v.currentTime >= p.de - 0.05 && v.currentTime <= p.ate + 0.05;
      // vídeo ainda arrancando (começo do play, pulo): o relógio ESPERA em vez de correr na frente e depois
      // voltar — era o "agarra" no começo (até 1,5 s; depois disso segue sozinho para não travar a prévia)
      const esperando = v && (v.seeking || v.readyState < 3 || (!v.paused && v.currentTime - ultimoDoVideo < dt * 0.3));
      if (porBuffer.current) { /* relógio já veio do som */ }
      else if (dentroDoTrecho && !esperando) {
        const tv = tempoEm(p, v.currentTime);
        // o relógio NUNCA volta: vídeo um pouco atrás segura o relógio até alcançar (no Safari o tempo do
        // vídeo às vezes recua; seguir o recuo voltava para o trecho anterior e repetia o corte)
        if (Math.abs(tv - t) < 0.5) { if (tv > t) t = tv; } else t += dt;
        espera = 0;
      } else if (esperando && espera < 1.5) espera += dt;
      else t += dt;
      if (esperando && espera > 0 && espera - dt <= 0) reg("relogio_espera", { t: +t.toFixed(3), video: v ? nomeDoVideo(v) : null, rs: v?.readyState, pulando: v?.seeking });
      if (agora - ultimaAmostra > 250) { ultimaAmostra = agora; reg("amostra", { t: +t.toFixed(3), video: v ? nomeDoVideo(v) : null, ct: v ? +v.currentTime.toFixed(3) : null, rs: v?.readyState }); }
      ultimoDoVideo = v?.currentTime ?? -1;
      ultimo = agora;
      if (!porBuffer.current && t >= p.fim - 0.01) t = p.fim + 0.001;
      if (t >= linha.duracao) { mostrar(linha.duracao - 0.01, false); onTempo(linha.duracao); onParar(); return; }
      mostrar(t, true);
      // 11/10: o estado do player a cada quadro redesenhava o componente inteiro (no app do Mac, ~85 ms por quadro);
      // tocando, nada visível depende dele (a agulha segue o relogioDaPrevia), então vai 4×/s
      if (agora - ultimoEstado > 250) { ultimoEstado = agora; setTVivo(t); }
      relogioDaPrevia.avisar(t); // a página não recebe o tempo tocando (só ao pausar): ver lib/video/relogio.ts
      if (pf) { pf.quadros++; pf.passo += performance.now() - inicioDoPasso; }
      id = requestAnimationFrame(passo);
    };
    id = requestAnimationFrame(passo);
    return () => {
      cancelAnimationFrame(id);
      relogioDaPrevia.tocar(false);
      // pausou: a página fica com o ponto exato (se ela mesma não pôs a agulha em outro lugar, como num clique)
      if (paiRef.current === paiVisto.current && t < linha.duracao) onTempo(t);
      vids.forEach((v) => tipos.forEach((tp) => v.removeEventListener(tp, ouvinte)));
      sd?.motor.parar(); porBuffer.current = false;
      reg("parar", {});
      if (onDiagnostico && registro.current.length > 3) onDiagnostico({ navegador: navigator.userAgent, eventos: registro.current });
      Object.values(fala.current).forEach((v) => v?.pause());
      Object.values(falaB.current).forEach((v) => v?.pause());
      Object.values(apoio.current).forEach((v) => v?.pause());
      Object.values(metade.current).forEach((v) => v?.pause());
      trilha.current?.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tocando, linha, versaoDoSom]);
  // depois do laço (as limpezas rodam antes de todos os efeitos novos): na limpeza acima, paiVisto ainda é o anterior
  useEffect(() => { paiVisto.current = tempoDoPai; });


  // arrastar na prévia (parado): a janela da moldura, um efeito com posição ou a legenda
  type Caixa = { x: number; y: number; w: number; h: number };
  type Arrasto = { tipo: "janela" | "efeito" | "legenda" | "video" | "parte"; id: string; parte?: string; dx: number; dy: number; j: { x: number; y: number; w: number; h: number }; el?: HTMLElement;
    /** guias (07/10): as caixas dos outros elementos na tela, para alinhar como no Canva */
    alvos?: Caixa[];
    escala?: { kx: number; ky: number; d0: number; d0x: number; d0y: number; cx: number; cy: number; eixo: "xy" | "x" | "y" } };
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const [guias, setGuias] = useState<{ v: number[]; h: number[] } | null>(null);
  /** Caixas dos outros elementos visíveis (efeitos, partes de cena, legenda), sem o que está sendo arrastado. */
  function alvosDoArrasto(a: { tipo: string; id: string; el?: HTMLElement }, r: DOMRect): Caixa[] {
    const out: Caixa[] = [];
    const propria = (b: DOMRect): Caixa => ({ x: (b.left - r.left) / r.width, y: (b.top - r.top) / r.height, w: b.width / r.width, h: b.height / r.height });
    for (const { id, el } of [...(efeitosAtras.current?.visiveis() ?? []), ...(efeitos.current?.visiveis() ?? [])]) {
      if (!(a.tipo === "efeito" && a.id === id)) { const j = caixaDe(el, r); if (j && j.w < 0.98) out.push(j); }
      el.querySelectorAll<HTMLElement>("[data-parte]").forEach((pt) => { if (pt !== a.el) { const b = pt.getBoundingClientRect(); if (b.width > 2) out.push(propria(b)); } });
    }
    if (a.tipo !== "legenda" && camadaEl.current) { const j = caixaDe(camadaEl.current, r); if (j) out.push(j); }
    return out;
  }

  const engoleClique = useRef(false);
  const inicioDoArrasto = useRef<{ px: number; py: number } | null>(null);
  /** Caixa (em frações do player) do que está desenhado dentro de el, sem contar camadas do quadro inteiro. */
  function caixaDe(el: HTMLElement, r: DOMRect) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    el.querySelectorAll<HTMLElement | SVGElement>("*").forEach((n) => {
      const b = n.getBoundingClientRect();
      if (b.width < 2 || b.height < 2 || (b.width > r.width * 0.95 && b.height > r.height * 0.95)) return;
      x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom);
    });
    if (!Number.isFinite(x0)) return null;
    return { x: (x0 - r.left) / r.width, y: (y0 - r.top) / r.height, w: (x1 - x0) / r.width, h: (y1 - y0) / r.height };
  }
  /** Todas as camadas à mostra de um efeito (a órbita desenha uma metade atrás e outra na frente da pessoa, 16/10). */
  function camadasDoEfeito(id: string) {
    return [...(efeitosAtras.current?.visiveis() ?? []), ...(efeitos.current?.visiveis() ?? [])].filter((x) => x.id === id).map((x) => x.el);
  }
  /** Caixa do efeito somando as camadas: arrastar ou puxar o canto mexe nas duas metades juntas. */
  function caixaDoEfeito(id: string, r: DOMRect) {
    const js = camadasDoEfeito(id).map((el) => caixaDe(el, r)).filter((j): j is NonNullable<typeof j> => !!j);
    if (!js.length) return null;
    const x0 = Math.min(...js.map((j) => j.x)), y0 = Math.min(...js.map((j) => j.y));
    return { x: x0, y: y0, w: Math.max(...js.map((j) => j.x + j.w)) - x0, h: Math.max(...js.map((j) => j.y + j.h)) - y0 };
  }
  /** Muda o estilo do que está sendo arrastado e, num efeito, também da outra metade dele. */
  function noArrastado(a: { tipo: string; id: string; el?: HTMLElement }, mudar: (el: HTMLElement) => void) {
    const els = a.tipo === "efeito" ? camadasDoEfeito(a.id) : [];
    for (const el of new Set([...(a.el ? [a.el] : []), ...els])) mudar(el);
  }
  const dentro = (px: number, py: number, j: { x: number; y: number; w: number; h: number }, folga = 0) =>
    px >= j.x - folga && px <= j.x + j.w + folga && py >= j.y - folga && py <= j.y + j.h + folga;
  /** O texto de efeito sob o ponto (parado): qual efeito, qual campo e onde fica. Vale também para efeito de tela
      inteira (que não se arrasta). Cena animada: pela parte clicada (o iframe não deixa ler o texto). */
  function textoDoEfeitoSob(cx: number, cy: number): EdicaoDeEfeito | null {
    const r = raizRef.current?.getBoundingClientRect();
    if (tocando || !r) return null;
    const naCaixa = (b: DOMRect, folga = 4) => b.width > 1 && cx >= b.left - folga && cx <= b.right + folga && cy >= b.top - folga && cy <= b.bottom + folga;
    const fracao = (b: DOMRect) => ({ x: (b.left - r.left) / r.width, y: (b.top - r.top) / r.height, w: b.width / r.width, h: b.height / r.height });
    for (const { id, el } of [...(efeitosAtras.current?.visiveis() ?? []), ...(efeitos.current?.visiveis() ?? [])].reverse()) {
      const f = linha.efeitos.find((x) => x.id === id);
      if (!f) continue;
      if (f.receita === "motion") {
        const caixa = caixaDe(el, r);
        if (!caixa || !dentro((cx - r.left) / r.width, (cy - r.top) / r.height, caixa, 0.005)) continue;
        const alca = [...el.querySelectorAll<HTMLElement>(":scope > [data-parte]")].find((a) => naCaixa(a.getBoundingClientRect(), 0));
        const cena = cenaDoEfeito(f.parametros ?? {});
        const chave = campoDaParteDaCena(cena.campos, alca?.dataset.parte ?? null);
        const campo = chave ? cena.campos.find((c) => c.chave === chave) : null;
        if (campo) return { id, chave: campo.chave, lista: false, texto: campo.valor, j: alca ? fracao(alca.getBoundingClientRect()) : caixa };
        continue;
      }
      const pe = parametrosEfetivos(f.receita, f.parametros as Record<string, unknown>);
      const campos: CampoDeTexto[] = (RECEITAS[f.receita]?.campos ?? []).filter((c) => c.tipo === "texto" || c.tipo === "lista")
        .map((c) => ({ chave: c.chave, tipo: c.tipo as "texto" | "lista", valor: c.tipo === "lista" ? (Array.isArray(pe[c.chave]) ? (pe[c.chave] as string[]) : []) : String(pe[c.chave] ?? "") }));
      if (!campos.length) continue;
      // o menor elemento com texto próprio debaixo do ponto (letra, palavra, linha)
      let alvo: HTMLElement | null = null, area = Infinity;
      el.querySelectorAll<HTMLElement>("*").forEach((n) => {
        if (![...n.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim())) return;
        const b = n.getBoundingClientRect();
        if (naCaixa(b) && b.width * b.height < area) { alvo = n; area = b.width * b.height; }
      });
      if (!alvo) continue;
      const cadeia: HTMLElement[] = [];
      for (let n: HTMLElement | null = alvo; n && n !== el; n = n.parentElement) cadeia.push(n);
      const chave = campoDoTextoClicado(campos, cadeia.map((n) => n.textContent ?? ""));
      const campo = chave ? campos.find((c) => c.chave === chave)! : null;
      if (!campo) continue;
      // a caixa de edição fica sobre o elemento que tem o texto inteiro do campo (ou o efeito todo)
      const alvoN = Array.isArray(campo.valor) ? "" : normalizarTexto(campo.valor);
      const inteiro = cadeia.find((n) => alvoN && normalizarTexto(n.textContent ?? "") === alvoN);
      const j = inteiro ? fracao(inteiro.getBoundingClientRect()) : caixaDe(el, r) ?? fracao((alvo as HTMLElement).getBoundingClientRect());
      return { id, chave: campo.chave, lista: campo.tipo === "lista", texto: Array.isArray(campo.valor) ? campo.valor.join("\n") : campo.valor, j };
    }
    return null;
  }
  function oQueEstaSob(e: React.PointerEvent): (Arrasto & { px: number; py: number }) | null {
    if (tocando) return null;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    // 0) parte solta de um efeito (06/10: o logo da chamada final), mesmo em efeito de tela inteira
    if (onMoverParte) {
      for (const { id, el } of [...(efeitos.current?.visiveis() ?? [])].reverse()) {
        for (const parte of el.querySelectorAll<HTMLElement>("[data-parte]")) {
          const b = parte.getBoundingClientRect(); // a própria caixa (o logo é uma imagem, sem filhos)
          const j = b.width > 2 ? { x: (b.left - r.left) / r.width, y: (b.top - r.top) / r.height, w: b.width / r.width, h: b.height / r.height } : null;
          if (j && dentro(px, py, j, 0.005)) return { tipo: "parte", id, parte: parte.dataset.parte, dx: 0, dy: 0, j, el: parte, px, py };
        }
      }
    }
    // 1) efeito com posição (por cima de tudo)
    if (onMoverEfeito) {
      for (const { id, el } of [...(efeitosAtras.current?.visiveis() ?? []), ...(efeitos.current?.visiveis() ?? [])].reverse()) {
        const f = linha.efeitos.find((x) => x.id === id);
        const campos = f ? RECEITAS[f.receita]?.campos ?? [] : [];
        void campos;
        if (!f || RECEITAS[f.receita]?.janela || efeitoFixo(f.receita, f.parametros)) continue; // todo efeito que não ocupa a tela inteira se move
        const j = caixaDoEfeito(id, r);
        if (j && dentro(px, py, j, 0.01)) return { tipo: "efeito", id, dx: 0, dy: 0, j, el, px, py };
      }
    }
    // 2) legenda (alvo pequeno: vem antes da janela da moldura, que é grande)
    if (onMoverLegenda && camadaEl.current) {
      const j = caixaDe(camadaEl.current, r);
      if (j && dentro(px, py, j, 0.015)) return { tipo: "legenda", id: "legenda", dx: 0, dy: 0, j, el: camadaEl.current, px, py };
    }
    // 3) vídeo do trecho selecionado (com zoom): arrastar muda o enquadramento — só com a agulha nele (o que se vê)
    if (onMoverVideo && selecionado && (selecionado.tipo === "pedaco" || selecionado.tipo === "apoio") && videoSelecionadoNaAgulha())
      return { tipo: "video", id: selecionado.id, dx: 0, dy: 0, j: { x: 0, y: 0, w: 1, h: 1 }, px, py };
    // 4) janela da moldura
    if (onMoverJanela) {
      const f = linha.efeitos.find((x) => tempo >= x.inicio && tempo < x.fim && RECEITAS[x.receita]?.alca);
      if (f) {
        const j = RECEITAS[f.receita].alca!(parametrosEfetivos(f.receita, f.parametros));
        if (dentro(px, py, j)) return { tipo: "janela", id: f.id, dx: 0, dy: 0, j, px, py };
      }
    }
    return null;
  }

  // caixa com alças em volta do que está selecionado (parado): efeito com tamanho, janela da moldura, legenda, vídeo
  /** O trecho (ou tela de apoio) selecionado é o que está na prévia agora? (auditoria 10/10) Com a agulha em outro
      trecho, as alças apareciam e o zoom ia para um trecho fora da tela: parecia que nada acontecia. */
  function videoSelecionadoNaAgulha() {
    if (!selecionado || (selecionado.tipo !== "pedaco" && selecionado.tipo !== "apoio")) return false;
    const x = (selecionado.tipo === "pedaco" ? linha.pedacos : linha.apoios).find((y) => y.id === selecionado.id);
    return !!x && tempo >= x.inicio && tempo < x.fim;
  }
  const [caixaSel, setCaixaSel] = useState<{ tipo: "legenda" | "efeito" | "janela" | "video"; id: string; j: { x: number; y: number; w: number; h: number }; el?: HTMLElement } | null>(null);
  const raizRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tocando || !selecionado || !onEscalar || !raizRef.current) { setCaixaSel(null); return; }
    const r = raizRef.current.getBoundingClientRect();
    let c: typeof caixaSel = null;
    if (selecionado.tipo === "legenda" && camadaEl.current) { const j = caixaDe(camadaEl.current, r); if (j) c = { tipo: "legenda", id: "legenda", j, el: camadaEl.current }; }
    else if ((selecionado.tipo === "pedaco" || selecionado.tipo === "apoio") && videoSelecionadoNaAgulha()) c = { tipo: "video", id: selecionado.id, j: { x: 0.02, y: 0.02, w: 0.96, h: 0.96 } };
    else if (selecionado.tipo === "efeito") {
      const f = linha.efeitos.find((x) => x.id === selecionado.id);
      const rec = f && RECEITAS[f.receita];
      if (f && rec && tempo >= f.inicio && tempo < f.fim) {
        if (rec.alca) c = { tipo: "janela", id: f.id, j: rec.alca(parametrosEfetivos(f.receita, f.parametros)) };
        else if (!efeitoFixo(f.receita, f.parametros)) {
          const v = [...(efeitos.current?.visiveis() ?? []), ...(efeitosAtras.current?.visiveis() ?? [])].find((x) => x.id === f.id);
          const j = v && caixaDoEfeito(f.id, r);
          if (j) c = { tipo: "efeito", id: f.id, j, el: v!.el };
        }
      }
    }
    setCaixaSel((ant) => (JSON.stringify(ant?.j) === JSON.stringify(c?.j) && ant?.id === c?.id ? ant : c));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- recalcula a cada desenho parado
  });
  function puxarCanto(e: React.PointerEvent, eixo: "xy" | "x" | "y") {
    if (!caixaSel || !raizRef.current) return;
    e.stopPropagation();
    raizRef.current.setPointerCapture(e.pointerId);
    const r = raizRef.current.getBoundingClientRect();
    const cx = caixaSel.j.x + caixaSel.j.w / 2, cy = caixaSel.j.y + caixaSel.j.h / 2;
    const px = e.clientX - r.left - cx * r.width, py = e.clientY - r.top - cy * r.height;
    const d0 = Math.max(4, Math.hypot(px, py)), d0x = Math.max(4, Math.abs(px)), d0y = Math.max(4, Math.abs(py));
    inicioDoArrasto.current = { px: 0, py: 0 };
    setArrasto({ tipo: caixaSel.tipo, id: caixaSel.id, dx: 0, dy: 0, j: caixaSel.j, el: caixaSel.el, escala: { kx: 1, ky: 1, d0, d0x, d0y, cx, cy, eixo } });
  }

  return (
    <div ref={raizRef} className="estudio-player" style={{ width: largura, height: altura, cursor: arrasto ? "grabbing" : undefined }}
      onPointerDownCapture={() => {
        // seleção que ficou de antes (texto do painel, vídeo selecionado no WebKit): o clique na prévia limpa
        const s = window.getSelection();
        if (s && s.type === "Range" && !s.anchorNode?.parentElement?.closest("[contenteditable='true']")) s.removeAllRanges();
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).isContentEditable) return; // editando a palavra: o clique é do texto
        const a = oQueEstaSob(e);
        if (!a) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        inicioDoArrasto.current = { px: a.px, py: a.py };
        setArrasto({ tipo: a.tipo, id: a.id, parte: a.parte, dx: 0, dy: 0, j: a.j, el: a.el,
          alvos: a.tipo === "video" ? undefined : alvosDoArrasto(a, (e.currentTarget as HTMLElement).getBoundingClientRect()) });
      }}
      onPointerMove={(e) => {
        if (!arrasto || !inicioDoArrasto.current) {
          // mostra a mãozinha sobre o que dá para arrastar
          if (!tocando) (e.currentTarget as HTMLElement).style.cursor = oQueEstaSob(e) ? "grab" : "";
          return;
        }
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        if (arrasto.escala) {
          // canto puxado: a escala é a distância até o centro da caixa, comparada com a do começo
          const { cx, cy, d0, d0x, d0y, eixo } = arrasto.escala;
          const px = e.clientX - r.left - cx * r.width, py = e.clientY - r.top - cy * r.height;
          const lim = (k: number) => Math.max(0.1, Math.min(8, k));
          // canto: por igual; lateral: só a largura; topo/base: só a altura
          const kxy = lim(Math.hypot(px, py) / d0);
          const kx = eixo === "xy" ? kxy : eixo === "x" ? lim(Math.abs(px) / d0x) : 1;
          const ky = eixo === "xy" ? kxy : eixo === "y" ? lim(Math.abs(py) / d0y) : 1;
          noArrastado(arrasto, (el) => { el.style.transformOrigin = `${(cx * 100).toFixed(1)}% ${(cy * 100).toFixed(1)}%`; el.style.transform = `scale(${kx.toFixed(3)},${ky.toFixed(3)})`; });
          setArrasto({ ...arrasto, escala: { ...arrasto.escala, kx, ky } });
          return;
        }
        let dx = (e.clientX - r.left) / r.width - inicioDoArrasto.current.px, dy = (e.clientY - r.top) / r.height - inicioDoArrasto.current.py;
        dx = Math.max(-arrasto.j.x, Math.min(1 - arrasto.j.x - arrasto.j.w, dx));
        dy = Math.max(-arrasto.j.y, Math.min(1 - arrasto.j.y - arrasto.j.h, dy));
        // guias (07/10): gruda no centro da tela e nas bordas/centros dos outros; ⌥ arrasta livre
        if (arrasto.alvos && !e.altKey) { const g = alinharNasGuias(arrasto.j, dx, dy, arrasto.alvos); dx = g.dx; dy = g.dy; setGuias(g.v.length || g.h.length ? { v: g.v, h: g.h } : null); }
        else setGuias(null);
        // parte de cena animada (07/10): quem se move é o elemento dentro da cena, ao vivo
        const aoVivo = (arrasto.el as (HTMLElement & { __arrastar?: (dx: number, dy: number) => void }) | undefined)?.__arrastar;
        if (aoVivo) aoVivo(dx, dy);
        else noArrastado(arrasto, (el) => { el.style.transform = `translate(${(dx * r.width).toFixed(1)}px,${(dy * r.height).toFixed(1)}px)`; });
        setArrasto({ ...arrasto, dx, dy });
      }}
      onPointerUp={() => {
        setGuias(null);
        if (!arrasto) return;
        noArrastado(arrasto, (el) => { el.style.transform = ""; });
        if (arrasto.escala) {
          engoleClique.current = true;
          const { kx, ky } = arrasto.escala;
        if (arrasto.tipo !== "parte" && (Math.abs(kx - 1) > 0.02 || Math.abs(ky - 1) > 0.02)) onEscalar?.({ tipo: arrasto.tipo, id: arrasto.id }, Math.round(kx * 1000) / 1000, Math.round(ky * 1000) / 1000);
          setArrasto(null); inicioDoArrasto.current = null;
          return;
        }
        const moveu = Math.abs(arrasto.dx) + Math.abs(arrasto.dy) > 0.005;
        if (moveu) {
          engoleClique.current = true;
          const r3 = (x: number) => Math.round(x * 1000) / 1000;
          if (arrasto.tipo === "janela") onMoverJanela?.(arrasto.id, r3(arrasto.j.x + arrasto.dx + arrasto.j.w / 2), r3(arrasto.j.y + arrasto.dy + arrasto.j.h / 2));
          else if (arrasto.tipo === "efeito") onMoverEfeito?.(arrasto.id, r3(arrasto.dx), r3(arrasto.dy));
          else if (arrasto.tipo === "parte") onMoverParte?.(arrasto.id, arrasto.parte ?? "", r3(arrasto.dx), r3(arrasto.dy));
          else if (arrasto.tipo === "video") onMoverVideo?.(arrasto.id, r3(arrasto.dx), r3(arrasto.dy));
          else onMoverLegenda?.(r3(Math.max(0.1, Math.min(0.9, (geral.legenda.posicao_x ?? 0.5) + arrasto.dx))), r3(Math.max(0.08, Math.min(0.92, geral.legenda.posicao_y + arrasto.dy))), r3(arrasto.dx), r3(arrasto.dy));
        }
        setArrasto(null); inicioDoArrasto.current = null;
      }}
      onClick={(e) => {
        if ((e.target as HTMLElement).isContentEditable) return;
        if (engoleClique.current) { engoleClique.current = false; return; }
        // parado, clique na legenda seleciona o bloco (não toca); dois cliques editam (07/10)
        const sob = !tocando ? oQueEstaSob(e as unknown as React.PointerEvent) : null;
        if (sob?.tipo === "legenda" && onSelecionarLegenda) {
          const b = blocoNaAgulha(); if (b) onSelecionarLegenda(b.palavras[0]); return;
        }
        // efeito (ou parte de uma cena, ou a janela da moldura) sob o clique: seleciona; fora deles o clique toca
        if (sob && (sob.tipo === "efeito" || sob.tipo === "parte" || sob.tipo === "janela") && onSelecionarEfeito) { onSelecionarEfeito(sob.id); return; }
        // texto de efeito de tela inteira (não se arrasta): o clique também seleciona, para os dois cliques editarem
        const txt = !tocando && onSelecionarEfeito && onEditarTextoDoEfeito ? textoDoEfeitoSob(e.clientX, e.clientY) : null;
        if (txt) { onSelecionarEfeito?.(txt.id); return; }
        if (!tocando) destravar(); onAlternar();
      }}
      onDoubleClick={(e) => {
        if (tocando) return;
        const txt = onEditarTextoDoEfeito ? textoDoEfeitoSob(e.clientX, e.clientY) : null;
        if (txt) { e.stopPropagation(); setEditandoEfeito(txt); return; }
        if (!onEditarLegenda) return;
        const el = palavraSob(e.clientX, e.clientY);
        if (!el) return;
        e.stopPropagation();
        // a frase inteira do bloco numa caixa sobre a legenda; sem bloco na agulha, a palavra como antes
        const b = blocoNaAgulha(), r = raizRef.current?.getBoundingClientRect(), j = r && camadaEl.current ? caixaDe(camadaEl.current, r) : null;
        if (b && onEditarBloco && j) {
          const posicoes = b.palavras.map((w) => ({ midia: w.midia, de: w.de_midia, texto: w.texto }));
          setEditandoBloco({ posicoes, texto: posicoes.map((w) => w.texto).filter(Boolean).join(" "), j });
        } else editarNaLegenda(el);
      }}
      role="button" tabIndex={-1} aria-label={tocando ? "Pausar" : "Tocar"} title={tocando ? "Clique para pausar" : "Clique para tocar"}>
      {midias.filter((m) => naLinha.fala.has(m.id)).map((m) => {
        const url = urlDaMidia(m.arquivo);
        return url ? (
          <div key={m.id} className="estudio-player__fontes" aria-hidden>
            <video ref={(el) => { fala.current[m.id] = el; }} crossOrigin={corsPara(url)} src={url} preload="auto" playsInline data-empilhado={empilhados?.has(m.arquivo) ? "1" : undefined} />
            <video ref={(el) => { falaB.current[m.id] = el; }} crossOrigin={corsPara(url)} src={url} preload="auto" playsInline muted data-empilhado={empilhados?.has(m.arquivo) ? "1" : undefined} />
            {naLinha.apoio.has(m.id) && <video ref={(el) => { apoio.current[m.id] = el; }} crossOrigin={corsPara(url)} src={url} preload="auto" playsInline muted data-empilhado={empilhados?.has(m.arquivo) ? "1" : undefined} />}
          </div>
        ) : null;
      })}
      {[...new Set(metades.map((o) => o.midia))].map((id) => {
        const m = projeto.midias.find((x) => x.id === id), url = m && urlDaMidia(m.arquivo);
        return url ? <div key={`metade-${id}`} className="estudio-player__fontes" aria-hidden><video ref={(el) => { metade.current[id] = el; }} crossOrigin={corsPara(url)} src={url} preload="auto" playsInline muted data-empilhado={empilhados?.has(m!.arquivo) ? "1" : undefined} /></div> : null;
      })}
      {[...new Set(porCima.map((o) => o.midia))].map((id) => {
        const m = projeto.midias.find((x) => x.id === id), url = m && urlDaMidia(m.arquivo);
        return url ? <div key={`porcima-${id}`} className="estudio-player__fontes" aria-hidden><video ref={(el) => { porCimaV.current[id] = el; }} crossOrigin={corsPara(url)} src={url} preload="auto" playsInline muted data-empilhado={empilhados?.has(m!.arquivo) ? "1" : undefined} /></div> : null;
      })}
      {urlDaMusica && <audio ref={trilha} src={urlDaMusica} preload="auto" crossOrigin="anonymous" loop hidden />}
      {/* 11/10: tocando, 1,5× (menos pixels por quadro: no app do Mac pintar levava até 22 ms); parado, 2× nítido */}
      <canvas ref={tela} width={Math.round(largura * escalaDaTela)} height={Math.round(altura * escalaDaTela)} className="estudio-player__tela" />
      <div ref={efeitosAtrasEl} className="estudio-player__legenda" />
      <canvas ref={pessoaTela} width={Math.round(largura * escalaDaTela)} height={Math.round(altura * escalaDaTela)} className="estudio-player__tela" />
      <div ref={vinhetaEl} className="estudio-player__vinheta" />
      <div ref={fundoEl} className="estudio-player__legenda" />
      <div ref={camadaEl} className="estudio-player__legenda" />
      <div ref={efeitosEl} className="estudio-player__legenda" />
      <canvas ref={acimaTela} width={Math.round(largura * escalaDaTela)} height={Math.round(altura * escalaDaTela)} className="estudio-player__tela" style={{ pointerEvents: "none" }} aria-hidden />
      {guias && (
        <div className="estudio-guias" aria-hidden>
          {guias.v.map((x) => <i key={`v${x}`} className="estudio-guia estudio-guia--v" style={{ left: `${(x * 100).toFixed(2)}%` }} />)}
          {guias.h.map((y) => <i key={`h${y}`} className="estudio-guia estudio-guia--h" style={{ top: `${(y * 100).toFixed(2)}%` }} />)}
        </div>
      )}
      {editandoEfeito && !tocando && (
        <textarea className="estudio-texto-efeito" autoFocus defaultValue={editandoEfeito.texto} spellCheck={false}
          rows={Math.max(1, editandoEfeito.texto.split("\n").length)}
          aria-label="Texto do efeito (Enter quebra a linha, Ctrl+Enter grava, Esc desiste)" title="Enter quebra a linha · Ctrl+Enter ou clicar fora grava · Esc desiste"
          style={{ left: `${Math.max(2, Math.min(70, editandoEfeito.j.x * 100 - 2))}%`, width: `${Math.max(26, Math.min(96, editandoEfeito.j.w * 100 + 4))}%`, top: `${Math.max(1, Math.min(85, editandoEfeito.j.y * 100))}%` }}
          onFocus={(e) => e.currentTarget.select()}
          onInput={(e) => { e.currentTarget.rows = Math.max(1, e.currentTarget.value.split("\n").length); }}
          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") { e.preventDefault(); e.currentTarget.dataset.desistiu = "1"; e.currentTarget.blur(); }
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.currentTarget.blur(); }
          }}
          onBlur={(e) => {
            const ed = editandoEfeito, t = e.currentTarget.value, desistiu = e.currentTarget.dataset.desistiu === "1";
            setEditandoEfeito(null);
            if (desistiu || t === ed.texto) return;
            if (ed.lista) onEditarTextoDoEfeito?.(ed.id, ed.chave, t.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 5));
            else onEditarTextoDoEfeito?.(ed.id, ed.chave, t.replace(/^\s+|\s+$/g, ""));
          }} />
      )}
      {editandoBloco && !tocando && (
        <input className="estudio-legenda-bloco" autoFocus defaultValue={editandoBloco.texto} aria-label="Texto da legenda (Enter grava, Esc desiste)"
          style={{ left: `${Math.max(2, editandoBloco.j.x * 100 - 2)}%`, width: `${Math.min(96, editandoBloco.j.w * 100 + 4)}%`, top: `${(editandoBloco.j.y + editandoBloco.j.h / 2) * 100}%` }}
          onFocus={(e) => e.currentTarget.select()}
          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") { e.preventDefault(); setEditandoBloco(null); }
            if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
          }}
          onBlur={(e) => {
            const novas = distribuirTextoNoBloco(editandoBloco.posicoes, e.currentTarget.value);
            setEditandoBloco(null);
            if (novas.length) onEditarBloco?.(novas);
          }} />
      )}
      {caixaSel && !tocando && (() => {
        const es = arrasto?.escala && arrasto.id === caixaSel.id ? arrasto.escala : null;
        const kx = es?.kx ?? 1, ky = es?.ky ?? 1;
        const { x, y, w, h } = caixaSel.j, cx = x + w / 2, cy = y + h / 2;
        const box = { left: `${(cx - (w * kx) / 2) * 100}%`, top: `${(cy - (h * ky) / 2) * 100}%`, width: `${w * kx * 100}%`, height: `${h * ky * 100}%` };
        // laterais (largura/altura separadas) só onde faz sentido: efeito e janela da moldura
        const lados = caixaSel.tipo === "efeito" || caixaSel.tipo === "janela";
        return (
          <div className="estudio-caixa" style={box}>
            {(["nw", "ne", "sw", "se"] as const).map((c) => (
              <i key={c} className={`estudio-caixa__canto estudio-caixa__canto--${c}`} onPointerDown={(e) => puxarCanto(e, "xy")}
                title={caixaSel.tipo === "video" ? "Puxe para dar zoom" : "Puxe para aumentar ou diminuir"} />
            ))}
            {lados && (["e", "w"] as const).map((c) => <i key={c} className={`estudio-caixa__lado estudio-caixa__lado--${c}`} onPointerDown={(e) => puxarCanto(e, "x")} title="Puxe para mudar a largura" />)}
            {lados && (["n", "s"] as const).map((c) => <i key={c} className={`estudio-caixa__lado estudio-caixa__lado--${c}`} onPointerDown={(e) => puxarCanto(e, "y")} title="Puxe para mudar a altura" />)}
            {es && <span className="estudio-caixa__rotulo">{caixaSel.tipo === "video" ? `zoom ×${kx.toFixed(2)}` : kx === ky ? `${Math.round(kx * 100)}%` : `${Math.round(kx * 100)}% × ${Math.round(ky * 100)}%`}</span>}
          </div>
        );
      })()}
      {arrasto?.tipo === "janela" && (
        <div className="estudio-player__janela" style={{ left: `${(arrasto.j.x + arrasto.dx) * 100}%`, top: `${(arrasto.j.y + arrasto.dy) * 100}%`, width: `${arrasto.j.w * 100}%`, height: `${arrasto.j.h * 100}%` }} />
      )}
      {midias.every((m) => !urlDaMidia(m.arquivo)) && (carregando ? (
        <div className="estudio-player__vazio estudio-player__carregando"><span role="status" className="flex items-center gap-2 text-sm text-white/70"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando a prévia</span></div>
      ) : (
        <div className="estudio-player__vazio">Abra o vídeo original ({midias.map((m) => m.arquivo).join(", ")}) para ver a prévia.</div>
      ))}
    </div>
  );
}
