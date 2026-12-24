/**
 * Cartões do HS.Estúdio no chat (#2801): montagem, proposta das etapas 2 e 3,
 * dois ganchos, amostra e final. Veio do pacote do dn.os.
 *
 * Um cartão manda UMA mensagem: qualquer botão de envio trava todos os outros.
 * "Pedir ajuste" só preenche o campo de digitação.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check, Clapperboard, Download, Film, HelpCircle, ListChecks, Pause, Play, Scissors } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { VideoQuandoAparece } from "@/components/chat/VideoQuandoAparece";
import { APROVAR_CORTE, APROVAR_CORTE_DIRETO, SEGUIR_DIRETO, fmtSeg, linkVencido, trocarBase, type CartaoDoEstudio as Cartao } from "@/lib/estudio-cartao";
import { linkNovoDe, type ProblemaDoLink } from "@/lib/estudio-links";
import { preencherResposta, responderOpcao } from "@/lib/opcoes-do-agente";
import { ETAPAS, oQueVemDepois, type NumeroDaEtapa } from "@/lib/video/etapas";
import { esperaDaPrevia, useAndamentoDoEstudio } from "@/lib/video/andamento-estudio";

const Envio = createContext<{ enviado: boolean; enviar: (texto: string) => boolean }>({ enviado: false, enviar: () => false });

function BotaoQueEnvia({ texto, children, ...resto }: { texto: string } & ButtonProps) {
  const { enviado, enviar } = useContext(Envio);
  const [este, setEste] = useState(false);
  return (
    <Button size="sm" {...resto} disabled={enviado} onClick={() => { if (enviar(texto)) setEste(true); }}>
      {este ? <><Check size={14} /> Enviado</> : children}
    </Button>
  );
}

const PROBLEMAS: Record<ProblemaDoLink, string> = {
  sem_acesso: "Você não tem acesso a este vídeo.",
  sumiu: "Este vídeo não está mais no estúdio.",
  fora: "O estúdio de vídeo não está respondendo agora. A conversa continua funcionando.",
};

function Problema({ qual, tentar }: { qual: ProblemaDoLink; tentar?: () => void }) {
  return (
    <div role="status" className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-secondary/40 px-2.5 py-2 text-xs text-muted-foreground">
      <AlertTriangle size={14} className="shrink-0 text-warning" />
      <span className="min-w-0 flex-1">{PROBLEMAS[qual]}</span>
      {qual === "fora" && tentar && <Button size="sm" variant="secondary" onClick={tentar}>Tentar de novo</Button>}
    </div>
  );
}

/** Link do estúdio que pode ter vencido (vale 7 dias): troca pelo novo quando venceu ou quando o vídeo não carregou. */
function useLinkVivo(url: string | undefined, projeto: string) {
  const [atual, setAtual] = useState(linkVencido(url) ? undefined : url);
  const [problema, setProblema] = useState<ProblemaDoLink | null>(null);
  const tentou = useRef(false);
  const renovar = useCallback(async () => {
    if (!url) return;
    tentou.current = true;
    const r = await linkNovoDe(projeto);
    if ("base" in r) { setAtual(trocarBase(url, r.base)); setProblema(null); } else setProblema(r.problema);
  }, [url, projeto]);
  useEffect(() => {
    tentou.current = false; setProblema(null);
    if (linkVencido(url)) { setAtual(undefined); void renovar(); } else setAtual(url);
  }, [url, renovar]);
  // já renovou e continua sem carregar: avisa, em vez de renovar para sempre
  const falhou = useCallback(() => { if (tentou.current) setProblema("fora"); else void renovar(); }, [renovar]);
  return { url: problema ? undefined : atual, problema, renovar: () => void renovar(), falhou };
}

function VideoDoLink({ url, projeto, className }: { url: string; projeto: string; className: string }) {
  const link = useLinkVivo(url, projeto);
  if (link.problema) return <Problema qual={link.problema} tentar={link.renovar} />;
  if (!link.url) return <p className="mb-2 text-xs text-muted-foreground">Abrindo o vídeo…</p>;
  return <VideoQuandoAparece src={link.url} playsInline controls preload="metadata" className={className} onError={link.falhou} />;
}

export function CartaoDoEstudio({ cartao }: { cartao: Cartao }) {
  const [enviado, setEnviado] = useState(false);
  const travado = useRef(false); // o estado só muda no próximo desenho; dois cliques seguidos chegam antes
  const enviar = useCallback((texto: string) => {
    if (travado.current) return false;
    if (!responderOpcao(texto)) {
      toast.info("Ainda não dá para responder por aqui. Espere a resposta terminar e toque de novo.");
      return false;
    }
    travado.current = true; setEnviado(true);
    return true;
  }, []);
  return (
    <Envio.Provider value={{ enviado, enviar }}>
      {cartao.tipo === "montagem" ? <CartaoDeMontagem cartao={cartao} />
        : cartao.tipo === "proposta" ? <CartaoDeProposta cartao={cartao} />
        : cartao.tipo === "ganchos" ? <CartaoDeGanchos cartao={cartao} />
        : <CartaoDeVideo cartao={cartao} />}
    </Envio.Provider>
  );
}

/** 1 Corte e ritmo — 2 Visual — 3 Som e acabamento: feitas em verde, a atual em azul. */
function Regua({ etapa, aprovadas = [] }: { etapa?: NumeroDaEtapa; aprovadas?: number[] }) {
  if (!etapa) return null;
  return (
    <ol className="!mb-2 !mt-0 flex !list-none flex-wrap !pl-0 items-center gap-1.5 text-xs" aria-label={`Etapa ${etapa} de 3: ${ETAPAS[etapa].nome}`}>
      {([1, 2, 3] as NumeroDaEtapa[]).map((n) => {
        const feita = aprovadas.includes(n), agora = n === etapa && !feita;
        return (
          <li key={n} className="!my-0 flex items-center gap-1.5 !pl-0">
            {n > 1 && <span className="h-px w-3 bg-border" aria-hidden />}
            <span className={`grid h-[18px] w-[18px] place-items-center rounded-full border text-xs ${feita ? "border-success bg-success/15 text-success" : agora ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted text-muted-foreground"}`}>
              {feita ? <Check size={11} /> : n}
            </span>
            <span className={feita ? "text-success" : agora ? "font-semibold" : "text-muted-foreground"}>{ETAPAS[n].nome}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Depois({ etapa }: { etapa?: NumeroDaEtapa }) {
  if (!etapa || etapa === 3) return null;
  return <p className="!mt-3 border-t border-dashed border-border pt-2 text-xs text-muted-foreground">Depois: {oQueVemDepois(etapa)}</p>;
}

/** Miniatura de cada preset: o estúdio gera um quadro do vídeo com cada um; chega aos poucos. */
function useMiniaturas(cartao: Extract<Cartao, { tipo: "proposta" }>) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const estado = useLinkVivo(cartao.estado_url, cartao.projeto);
  const total = cartao.presets.length;
  useEffect(() => {
    if (!estado.url || !total || linkVencido(estado.url)) return;
    let vivo = true, tentativas = 0;
    const desde = cartao.miniaturas_desde ? Date.parse(cartao.miniaturas_desde) : 0;
    const olhar = async () => {
      let achadas = 0;
      try {
        const j = await (await fetch(estado.url!)).json();
        const novas: Record<string, string> = {};
        for (const p of cartao.presets) {
          const m = j?.saidas?.[`miniatura-${p.id}`];
          if (m?.url && (!desde || Date.parse(m.quando ?? "") >= desde - 1000)) novas[p.id] = m.url;
        }
        achadas = Object.keys(novas).length;
        if (vivo && achadas) setUrls(novas);
      } catch { /* estúdio fora do ar: tenta de novo */ }
      if (vivo && achadas < total && ++tentativas < 120) setTimeout(olhar, tentativas < 24 ? 5000 : 15000);
    };
    void olhar();
    return () => { vivo = false; };
  }, [estado.url, total, cartao.presets, cartao.miniaturas_desde]);
  return urls;
}

// um som por vez: tocar outro item pausa o que estava tocando
let somTocando: { audio: HTMLAudioElement; parar: () => void } | null = null;

/** Etapa 3: ouvir a trilha escolhida ou o efeito sonoro no próprio cartão, antes de aprovar. */
function Ouvir({ ouvir, projeto }: { ouvir: NonNullable<Extract<Cartao, { tipo: "proposta" }>["itens"][number]["ouvir"]>; projeto: string }) {
  const link = useLinkVivo(ouvir.url, projeto);
  const [tocando, setTocando] = useState(false);
  const meu = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { meu.current?.pause(); }, []);
  const alternar = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation(); // o item inteiro é a caixinha de marcar: ouvir não marca nem desmarca
    if (tocando) { meu.current?.pause(); setTocando(false); return; }
    if (!link.url) return;
    somTocando?.parar();
    const a = new Audio(link.url);
    a.volume = ouvir.tipo === "musica" ? 0.8 : 0.9;
    const parar = () => { a.pause(); setTocando(false); if (somTocando?.audio === a) somTocando = null; };
    a.onended = parar;
    a.onerror = () => { parar(); link.falhou(); }; // link vencido: busca o novo; o próximo clique toca
    meu.current = a; somTocando = { audio: a, parar };
    setTocando(true);
    void a.play().catch(parar);
  };
  return (
    <button type="button" onClick={alternar} aria-pressed={tocando} aria-label={`${tocando ? "Parar" : "Ouvir"}: ${ouvir.nome}`}
      className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-secondary/60 py-0.5 pl-1 pr-2.5 text-xs hover:bg-secondary">
      <span className="grid h-5 w-5 flex-none place-items-center rounded-full bg-primary text-primary-foreground">{tocando ? <Pause size={10} /> : <Play size={10} className="translate-x-px" />}</span>
      <span className="truncate">{ouvir.tipo === "musica" ? "Ouvir a trilha" : "Ouvir o som"} · {ouvir.nome}</span>
    </button>
  );
}

/** Etapa 3: a trilha por baixo da voz, nos primeiros segundos do vídeo. O trecho é gerado depois do cartão:
    enquanto não chega, o botão diz "preparando" e tenta de novo sozinho. */
function OuvirMistura({ url, projeto }: { url: string; projeto: string }) {
  const link = useLinkVivo(url, projeto);
  const [estado, setEstado] = useState<"parado" | "preparando" | "tocando">("parado");
  const meu = useRef<HTMLAudioElement | null>(null);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; meu.current?.pause(); }; }, []);
  const tocar = (tentativa: number) => {
    if (!vivo.current || !link.url) return;
    somTocando?.parar();
    const a = new Audio(`${link.url}${tentativa ? `?t=${tentativa}` : ""}`);
    const parar = () => { a.pause(); if (vivo.current) setEstado("parado"); if (somTocando?.audio === a) somTocando = null; };
    a.onended = parar;
    // ainda não ficou pronto (ou o link venceu): espera e tenta de novo, até ~2 min
    a.onerror = () => {
      if (somTocando?.audio === a) somTocando = null;
      if (!vivo.current) return;
      if (tentativa >= 30) { setEstado("parado"); link.falhou(); return; }
      setEstado("preparando");
      setTimeout(() => tocar(tentativa + 1), 4000);
    };
    meu.current = a; somTocando = { audio: a, parar };
    void a.play().then(() => { if (vivo.current) setEstado("tocando"); }).catch(() => { /* o onerror cuida */ });
  };
  const alternar = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (estado !== "parado") { vivo.current = false; meu.current?.pause(); vivo.current = true; setEstado("parado"); return; }
    setEstado("preparando");
    tocar(0);
  };
  return (
    <button type="button" onClick={alternar} aria-pressed={estado === "tocando"} aria-label={estado === "tocando" ? "Parar a trilha com a sua voz" : "Ouvir a trilha com a sua voz"}
      className="ml-1.5 mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/40 bg-primary/5 py-0.5 pl-1 pr-2.5 text-xs hover:bg-primary/10">
      <span className="grid h-5 w-5 flex-none place-items-center rounded-full bg-primary text-primary-foreground">{estado === "tocando" ? <Pause size={10} /> : <Play size={10} className="translate-x-px" />}</span>
      <span className="truncate">{estado === "preparando" ? "Preparando o trecho…" : "Ouvir com a sua voz · 10 s"}</span>
    </button>
  );
}

/** Etapa 3: o quadro que vira a capa, pequeno. Chega um instante depois do cartão. */
function QuadroDaCapa({ url, projeto }: { url: string; projeto: string }) {
  const link = useLinkVivo(url, projeto);
  const [tentativa, setTentativa] = useState(0);
  const [falhou, setFalhou] = useState(false);
  if (!link.url || falhou) return null;
  return <img src={`${link.url}${tentativa ? `?t=${tentativa}` : ""}`} alt="Quadro que vira a capa" loading="lazy"
    className="mt-1.5 block w-24 rounded-md border border-border bg-black object-cover"
    onError={() => { if (tentativa < 3) setTimeout(() => setTentativa(tentativa + 1), 1500); else { setFalhou(true); link.falhou(); } }} />;
}

/** Etapa 2 (preset + efeitos) ou 3 (som e acabamento): a pessoa escolhe antes de o agente aplicar. */
function CartaoDeProposta({ cartao }: { cartao: Extract<Cartao, { tipo: "proposta" }> }) {
  const [preset, setPreset] = useState(cartao.presets[0]?.id ?? null);
  const [marcados, setMarcados] = useState<boolean[]>(() => cartao.itens.map(() => true));
  const { enviado } = useContext(Envio);
  const miniaturas = useMiniaturas(cartao);
  const etapa = cartao.etapa === 3 ? 3 : 2;
  const escolhidos = cartao.itens.filter((_, i) => marcados[i]);
  const deFora = cartao.itens.filter((_, i) => !marcados[i]);
  const p = cartao.presets.find((x) => x.id === preset);
  // roteiro visual: cada item é um momento; a resposta leva o número e o tempo para a Cora aplicar exatamente esses
  const roteiro = cartao.itens.some((x) => x.funcao);
  const tempo = (s?: number) => (typeof s === "number" ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "");
  const descrever = (x: (typeof cartao.itens)[number]) => (x.funcao ? `#${x.n} ${x.texto} em ${tempo(x.de)}` : x.texto);
  const ordem = (direto = false) => [
      `Etapa ${etapa} (${ETAPAS[etapa].nome}):`,
      p ? `preset ${p.nome} (${p.id}).` : "",
      cartao.kit ? `Kit aprovado: letra ${cartao.kit.letra}${cartao.kit.cor ? `, cor ${cartao.kit.cor}` : ""}.` : "",
      escolhidos.length ? `${roteiro ? "Roteiro aprovado" : "Fazer"}: ${escolhidos.map(descrever).join("; ")}.` : "Nenhum item da lista.",
      deFora.length ? `Não fazer: ${deFora.map(descrever).join("; ")}.` : "",
      roteiro && escolhidos.length ? "Aplique só esses momentos, com esses textos." : "",
      direto ? `Pode aplicar. ${SEGUIR_DIRETO}` : etapa === 2 ? "Pode aplicar e gerar a amostra de 8 s." : "Pode aplicar e gerar o vídeo final.",
    ].filter(Boolean).join(" ");
  return (
    <Moldura icone={<ListChecks size={16} />} titulo={`${etapa === 2 ? "Visual" : "Som e acabamento"} · ${cartao.nome}`}>
      <Regua etapa={cartao.etapa} aprovadas={cartao.aprovadas} />
      {cartao.presets.length > 0 && (
        <>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Preset</p>
          <div className="mb-3 grid grid-cols-1 gap-1.5 sm:grid-cols-3" role="radiogroup" aria-label="Preset">
            {cartao.presets.map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={preset === x.id} disabled={enviado} onClick={() => setPreset(x.id)}
                className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left sm:block ${preset === x.id ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border bg-secondary/40 hover:bg-secondary"}`}>
                {cartao.estado_url && (miniaturas[x.id]
                  ? <img src={miniaturas[x.id]} alt={`O vídeo com o preset ${x.nome}`} className="aspect-[9/16] w-14 shrink-0 rounded-md bg-black object-cover sm:mb-1.5 sm:w-full" />
                  : <span className="grid aspect-[9/16] w-14 shrink-0 place-items-center rounded-md bg-muted text-center text-xs text-muted-foreground sm:mb-1.5 sm:w-full">gerando a imagem…</span>)}
                <span className="min-w-0">
                  <b className="block text-sm font-semibold">{x.nome}</b>
                  <small className="block text-xs leading-snug text-muted-foreground">{x.descricao}</small>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      {cartao.kit && (
        <>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Kit do vídeo</p>
          <div className="mb-3 rounded-lg border border-border bg-secondary/40 px-2.5 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span><span className="text-muted-foreground">Letra</span> <b className="font-semibold">{cartao.kit.letra}</b></span>
              <span className="inline-flex items-center gap-1.5">
                <span className="text-muted-foreground">Cor de destaque</span>
                {cartao.kit.cor
                  ? <><span aria-hidden className="inline-block h-3.5 w-3.5 rounded-full border border-border" style={{ background: cartao.kit.cor }} /><b className="font-mono text-xs font-semibold">{cartao.kit.cor}</b></>
                  : <b className="font-semibold">a de cada efeito</b>}
              </span>
            </div>
            {cartao.kit.recursos.length > 0 && <p className="mt-1 text-xs leading-snug text-muted-foreground">Recursos: {cartao.kit.recursos.join(" · ")}</p>}
            <p className="mt-1 text-xs leading-snug text-muted-foreground">Todo efeito e toda cena saem com esta letra e esta cor. Para trocar, diga no chat antes de seguir.</p>
          </div>
        </>
      )}
      <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">{roteiro ? "Roteiro visual" : etapa === 2 ? "Efeitos propostos" : "O que fazer"}</p>
      <ul className="!my-0 flex !list-none flex-col gap-1.5 !pl-0">
        {cartao.itens.map((x, i) => (
          <li key={i} className="!my-0 !pl-0">
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border px-2.5 py-2 text-sm hover:bg-secondary/40">
              <input type="checkbox" className="mt-0.5 accent-primary" disabled={enviado} checked={marcados[i]} onChange={() => setMarcados(marcados.map((m, j) => (j === i ? !m : m)))} />
              {x.funcao ? (
                <span className="grid min-w-0 flex-1 grid-cols-[2.6rem_1fr] gap-x-2 gap-y-0.5">
                  <span className="row-span-3 pt-px font-mono text-xs tabular-nums text-muted-foreground">{tempo(x.de)}</span>
                  <span className="flex flex-wrap items-baseline gap-x-1.5">
                    <span className="rounded-full bg-primary/10 px-1.5 py-px text-xs font-semibold uppercase tracking-[0.06em] text-primary">{x.funcao}</span>
                    <span className="text-xs text-muted-foreground">{x.recurso}</span>
                  </span>
                  {x.visual && <span className="break-words font-semibold leading-snug">“{x.visual}”</span>}
                  {x.fala && <small className="truncate text-xs italic text-muted-foreground">fala: {x.fala}…</small>}
                </span>
              ) : (
                <span className="min-w-0 flex-1">
                  {x.texto}{x.onde && <small className="block font-mono text-xs text-muted-foreground">{x.onde}</small>}
                  {x.ouvir && <Ouvir ouvir={x.ouvir} projeto={cartao.projeto} />}
                  {x.mistura && <OuvirMistura url={x.mistura} projeto={cartao.projeto} />}
                  {x.ver && <QuadroDaCapa url={x.ver} projeto={cartao.projeto} />}
                </span>
              )}
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <BotaoQueEnvia texto={ordem()}>{etapa === 2 ? "Gerar amostra de 8 s" : "Gerar vídeo final"}</BotaoQueEnvia>
        {etapa === 2 && <BotaoQueEnvia variant="outline" texto={ordem(true)}>Ir direto ao final</BotaoQueEnvia>}
        <Button size="sm" variant="secondary" onClick={() => preencherResposta("Na proposta, muda isto: ")}>Pedir outra proposta</Button>
        <Editar projeto={cartao.projeto} />
      </div>
      <Depois etapa={cartao.etapa} />
    </Moldura>
  );
}

/** O editor é de computador: no celular o botão não aparece. */
function Editar({ projeto }: { projeto: string }) {
  return <Button size="sm" variant="outline" asChild className="hidden !no-underline md:inline-flex"><Link to={`/estudio/editar/${encodeURIComponent(projeto)}`}><Scissors size={14} /> Editar</Link></Button>;
}

function Moldura({ icone, titulo, extra, children }: { icone: React.ReactNode; titulo: string; extra?: string; children: React.ReactNode }) {
  return (
    <div data-testid="cartao-do-estudio" className="my-2 max-w-xl rounded-xl border border-border bg-card p-3 text-sm text-card-foreground">
      <div className="mb-2 flex items-center gap-2">
        <span className="shrink-0 text-primary">{icone}</span>
        <b className="font-semibold">{titulo}</b>
        {extra && <span className="ml-auto shrink-0 whitespace-nowrap font-mono text-xs text-muted-foreground">{extra}</span>}
      </div>
      {children}
    </div>
  );
}

function CartaoDeMontagem({ cartao }: { cartao: Extract<Cartao, { tipo: "montagem" }> }) {
  // cena em destaque: a que a pessoa escolheu ou a que está tocando
  const [cena, setCena] = useState<number | null>(null);
  const [previa, setPrevia] = useState<{ arquivo: string; url: string } | null>(null);
  const [verFora, setVerFora] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  // o vídeo morava dentro da cena aberta, então
  // cada cena criava um player novo e baixava tudo de novo; e, passado o fim da cena, o cartão pausava de novo a
  // cada play (tocava 0,25 s e parava, com o vídeo todo carregado). Agora é um player só, no alto do cartão: a cena
  // escolhida toca, para UMA vez no fim dela e larga; dar play de novo segue o vídeo.
  const pararEm = useRef<number | null>(null);
  const nossoSalto = useRef(false);
  const estado = useLinkVivo(cartao.estado_url, cartao.projeto);
  const urlDoEstado = estado.url && !linkVencido(estado.url) ? estado.url : null;
  const andamento = useAndamentoDoEstudio(urlDoEstado ? urlDoEstado.replace(/\/estado\.json(\?.*)?$/, "") : null);
  const espera = esperaDaPrevia(andamento);
  const [fora, setFora] = useState(false);

  // O link muda a cada pergunta (a assinatura leva a hora): só troca o vídeo quando o ARQUIVO da prévia muda.
  const guardar = useRef((j: { saidas?: { previa?: { arquivo?: string; url?: string } } } | null) => {
    const p = j?.saidas?.previa;
    if (!p?.url) return false;
    const arquivo = p.arquivo ?? p.url;
    setPrevia((antes) => (antes?.arquivo === arquivo ? antes : { arquivo, url: p.url! }));
    return true;
  });

  // a prévia é gerada logo depois da montagem: o cartão pergunta ao estúdio até ela ficar pronta
  const temPrevia = !!previa;
  useEffect(() => {
    if (!urlDoEstado || temPrevia) return;
    let vivo = true, tentativas = 0, falhas = 0;
    const olhar = async () => {
      try {
        const r = await fetch(urlDoEstado);
        const j = await r.json();
        if (!vivo) return;
        falhas = 0; setFora(false);
        if (guardar.current(j)) return;
      } catch { if (vivo && ++falhas >= 3) setFora(true); /* segue tentando */ }
      // vídeo longo: a fila do estúdio pode estar ocupada por vários minutos; olha por até ~40 min, cada vez mais espaçado
      if (vivo && ++tentativas < 180) setTimeout(olhar, tentativas < 24 ? 5000 : 15000);
    };
    void olhar();
    return () => { vivo = false; };
  }, [urlDoEstado, temPrevia]);

  // saiu uma prévia nova (corte ajustado): troca a que está no cartão, em vez de ficar mostrando o corte antigo
  const prontaEm = andamento?.previa_pronta ?? null;
  useEffect(() => {
    if (!urlDoEstado || !prontaEm) return;
    let vivo = true;
    void fetch(urlDoEstado).then((r) => r.json()).then((j) => { if (vivo) guardar.current(j); }).catch(() => { /* fica a que já está */ });
    return () => { vivo = false; };
  }, [urlDoEstado, prontaEm]);

  const tocarCena = (i: number) => {
    setCena(i);
    const v = video.current;
    if (!v) return;
    const c = cartao.cenas[i];
    const ir = () => { pararEm.current = c.fim; nossoSalto.current = true; v.currentTime = c.inicio; void v.play()?.catch(() => {}); };
    // antes de o vídeo saber o próprio tamanho, o salto se perde em alguns navegadores
    if (v.readyState >= 1) ir(); else v.addEventListener("loadedmetadata", ir, { once: true });
  };
  const aoAndar = () => {
    const v = video.current;
    if (!v) return;
    const fim = pararEm.current;
    if (fim !== null) { if (v.currentTime >= fim - 0.05) { pararEm.current = null; v.pause(); } return; }
    // tocando solto: o destaque acompanha a cena que está na tela
    const i = cartao.cenas.findIndex((c) => v.currentTime >= c.inicio && v.currentTime < c.fim);
    if (i >= 0 && !v.paused) setCena(i);
  };
  // a pessoa arrastou a barra: ela manda, o cartão não para mais no fim da cena
  const aoSaltar = () => { if (nossoSalto.current) nossoSalto.current = false; else pararEm.current = null; };
  // prévia nova sendo gerada por cima de uma antiga: o vídeo que está aqui já não é o corte de agora
  const refazendo = !!previa && !!andamento && espera.gerando;

  return (
    <Moldura icone={<Clapperboard size={16} />} titulo={`${cartao.etapa ? "Montagem" : "Montagem proposta"} · ${cartao.nome}`} extra={`${cartao.duracao.toFixed(1)} s · ${cartao.cenas.length} cenas`}>
      <Regua etapa={cartao.etapa} aprovadas={cartao.aprovadas} />
      {cartao.perguntas.length > 0 && (
        <div className="mb-2 rounded-lg border border-warning/40 bg-warning/10 p-2 text-xs">
          {cartao.perguntas.map((p, i) => <p key={i} className="flex gap-1.5"><HelpCircle size={14} className="mt-0.5 shrink-0 text-warning" />{p}</p>)}
        </div>
      )}
      {cartao.avisos.length > 0 && (
        <div className="mb-2 rounded-lg border border-border bg-secondary p-2 text-xs">
          {cartao.avisos.map((p, i) => <p key={i} className="flex gap-1.5"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning" />{p}</p>)}
        </div>
      )}
      {previa && !refazendo
        ? <VideoQuandoAparece ref={video} src={previa.url} playsInline controls preload="auto" className="mx-auto mb-2 max-h-80 rounded-lg bg-black" onTimeUpdate={aoAndar} onSeeking={aoSaltar} />
        : estado.problema || fora ? <Problema qual={estado.problema ?? "fora"} tentar={estado.problema ? estado.renovar : undefined} />
        : urlDoEstado && (
          <div className="mb-2 rounded-lg border border-border bg-secondary/40 px-2.5 py-2 text-xs text-muted-foreground" role="status">
            <p>{espera.texto}{espera.pct !== null && <b className="ml-1 font-mono font-medium text-foreground">{Math.round(espera.pct)}%</b>}</p>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-border">
              <div className={`h-full rounded-full bg-primary ${espera.pct === null && espera.gerando ? "w-1/3 animate-pulse" : ""}`} style={espera.pct !== null ? { width: `${Math.min(100, Math.max(3, espera.pct))}%`, transition: "width .6s ease" } : espera.gerando ? undefined : { width: 0 }} />
            </div>
          </div>
        )}
      <ol className="!my-0 flex !list-none flex-col gap-1.5 !pl-0">
        {cartao.cenas.map((c, i) => {
          const apoios = cartao.apoios.filter((a) => a.inicio < c.fim && a.fim > c.inicio);
          return (
            <li key={i} className={`!my-0 rounded-lg border !pl-0 ${cena === i ? "border-primary/60 bg-primary/5" : "border-border bg-secondary/40"}`}>
              <button type="button" className="flex w-full items-center gap-2 px-2.5 py-2 text-left" onClick={() => tocarCena(i)} aria-pressed={cena === i} title={previa ? "Ver esta cena" : undefined}>
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-muted font-mono text-xs">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <b className="block text-sm font-semibold leading-snug">{c.nome}</b>
                  {apoios.length > 0 && <small className="block truncate text-xs text-muted-foreground">tela por cima · {apoios[0].motivo ?? "apoio"}</small>}
                </span>
                <span className="shrink-0 font-mono text-xs text-muted-foreground">{fmtSeg(c.inicio)}–{fmtSeg(c.fim)}</span>
                {previa && !refazendo && <Play size={13} className={cena === i ? "text-primary" : "text-muted-foreground"} />}
              </button>
            </li>
          );
        })}
      </ol>
      {!!cartao.conferido?.length && (
        <div className="mt-2 rounded-lg bg-success/10 px-2.5 py-2 text-xs">
          <b className="font-semibold">Conferido antes de mostrar</b>
          <p className="text-muted-foreground">{cartao.conferido.join(" · ")}</p>
        </div>
      )}
      {cartao.fora.length > 0 && (
        <div className="mt-2 text-xs text-muted-foreground">
          <button type="button" className="underline-offset-2 hover:underline" onClick={() => setVerFora(!verFora)}>{verFora ? "Esconder" : "Ver"} o que ficou de fora ({cartao.fora.length})</button>
          {verFora && <ul className="mt-1 list-disc pl-4">{cartao.fora.map((f, i) => <li key={i}>"{f.texto}" · {f.motivo}</li>)}</ul>}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {cartao.etapa
          ? (cartao.direto
            // a pessoa pediu direto: esse é o botão principal; ver o visual antes fica como a outra opção
            ? <>
                <BotaoQueEnvia texto={APROVAR_CORTE_DIRETO}>Aprovar e ir direto ao final</BotaoQueEnvia>
                <BotaoQueEnvia variant="outline" texto={APROVAR_CORTE}>Aprovar e ver o visual antes</BotaoQueEnvia>
              </>
            : <>
                <BotaoQueEnvia texto={APROVAR_CORTE}>Aprovar corte</BotaoQueEnvia>
                <BotaoQueEnvia variant="outline" texto={APROVAR_CORTE_DIRETO}>Aprovar e ir direto ao final</BotaoQueEnvia>
              </>)
          : <BotaoQueEnvia texto="Aprovo a montagem. Pode gerar a amostra de 8 segundos.">Aprovar montagem</BotaoQueEnvia>}
        <Button size="sm" variant="secondary" onClick={() => preencherResposta(cartao.etapa ? "No corte, muda isto: " : "Na montagem, muda isto: ")}>Pedir ajuste</Button>
        <Editar projeto={cartao.projeto} />
      </div>
      <Depois etapa={cartao.etapa} />
    </Moldura>
  );
}

function CartaoDeVideo({ cartao }: { cartao: Extract<Cartao, { tipo: "amostra" | "final" }> }) {
  const final = cartao.tipo === "final";
  return (
    <Moldura icone={<Film size={16} />} titulo={`${final ? "Vídeo final" : "Amostra"} · ${cartao.nome}`}
      extra={cartao.janela ? `${fmtSeg(cartao.janela.de)}–${fmtSeg(cartao.janela.ate)}` : undefined}>
      <Regua etapa={cartao.etapa} aprovadas={cartao.aprovadas} />
      <VideoDoLink url={cartao.url} projeto={cartao.projeto} className="mx-auto max-h-96 rounded-lg bg-black" />
      {/* o que o agente conferiu nos quadros do vídeo gerado antes de mostrar */}
      {!!cartao.conferido?.length && (
        <div className="mt-2 rounded-lg bg-success/10 px-2.5 py-2 text-xs">
          <b className="font-semibold">Conferido antes de mostrar</b>
          <p className="text-muted-foreground">{cartao.conferido.join(" · ")}</p>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {final
          ? <Baixar url={cartao.url} projeto={cartao.projeto} nome={cartao.nome} />
          : cartao.etapa
            ? <BotaoQueEnvia texto="Aprovo o visual (etapa 2). Pode seguir para o som e acabamento: mande a proposta da etapa 3 no cartão (editar_video acao propor, etapa 3).">Aprovar visual</BotaoQueEnvia>
            : <BotaoQueEnvia texto="Aprovo o padrão da amostra. Pode gerar o vídeo final.">Aprovar padrão</BotaoQueEnvia>}
        <Button size="sm" variant="secondary" onClick={() => preencherResposta(final ? "No vídeo final, ajusta isto: " : "Na amostra, muda isto: ")}>Pedir ajuste</Button>
        <Editar projeto={cartao.projeto} />
      </div>
      {!final && <Depois etapa={cartao.etapa} />}
    </Moldura>
  );
}

function Baixar({ url, projeto, nome }: { url: string; projeto: string; nome: string }) {
  const link = useLinkVivo(url, projeto);
  if (!link.url) return null;
  return <Button size="sm" asChild className="!text-primary-foreground !no-underline"><a href={`${link.url}?baixar=${encodeURIComponent(`${nome}.mp4`)}`} download target="_blank" rel="noopener noreferrer"><Download size={14} /> Baixar</a></Button>;
}

/** Dois ganchos: os dois começos lado a lado; escolher manda a letra para o mind, que segue no clima dela. */
function CartaoDeGanchos({ cartao }: { cartao: Extract<Cartao, { tipo: "ganchos" }> }) {
  return (
    <Moldura icone={<Film size={16} />} titulo={`Dois ganchos · ${cartao.nome}`} extra={cartao.ate ? `primeiros ${Math.round(cartao.ate)} s` : undefined}>
      <p className="mb-2 text-xs text-muted-foreground">Fiz o começo de dois jeitos. Assista e escolha: o resto do vídeo segue no clima do escolhido.</p>
      <div className="grid grid-cols-2 gap-2">
        {cartao.opcoes.map((o) => <OpcaoDoGancho key={o.letra} opcao={o} projeto={cartao.projeto} />)}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => preencherResposta("Nenhum dos dois. Tenta assim: ")}>Nenhum dos dois</Button>
      </div>
    </Moldura>
  );
}

function OpcaoDoGancho({ opcao, projeto }: { opcao: Extract<Cartao, { tipo: "ganchos" }>["opcoes"][number]; projeto: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-border p-1.5">
      <VideoDoLink url={opcao.url} projeto={projeto} className="mx-auto max-h-72 w-full rounded-md bg-black" />
      <b className="mt-1.5 text-sm font-semibold leading-tight">{opcao.letra} · {opcao.nome}</b>
      {opcao.descricao && <span className="mb-2 text-xs text-muted-foreground">{opcao.descricao}</span>}
      <BotaoQueEnvia variant="secondary" className="mt-auto" texto={`Sigo com o gancho ${opcao.letra} (${opcao.nome}). Pode editar o resto nesse clima (editar_video acao escolher_gancho, letra ${opcao.letra}).`}>
        Seguir com {opcao.letra}
      </BotaoQueEnvia>
    </div>
  );
}
