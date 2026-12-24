/* Painel de ajustes do editor (02/10): atalhos fixos no topo (Legenda, Áudio,
   Vídeo, Efeito, Projeto), "Aplicar em" (só este / todos) e os controles. Altura
   fixa, com rolagem por dentro. Ajuste à mão não gasta IA: cada mudança é uma
   operação do projeto, igual às da Cora, e fica no histórico com o seu nome. */
import { useEffect, useRef, useState } from "react";
import { CATEGORIAS_DE_SOM, SONS_DE_EFEITO } from "@/lib/video/sons";
import type { LinhaDoTempo } from "@/lib/video/linha-do-tempo";
import { estiloDoPedaco, kitDoProjeto, linhaDoTempo } from "@/lib/video/linha-do-tempo";
import type { Enquadramento, Projeto } from "@/lib/video/projeto";
import type { Operacao } from "@/lib/video/operacoes";
import { FONTES_LIVRES, ORDEM_DOS_PRESETS, PRESETS, presetEfetivo } from "@/lib/video/presets";
import { relogioDaPrevia } from "@/lib/video/relogio";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectGroup, SelectLabel } from "@/components/ui/select";
import type { Selecao } from "@/hooks/use-projeto-de-video";
import { palavraDoLugar, type BlocoDeLegenda } from "@/lib/video/legenda";
import { RECEITAS, efeitoFixo, parametrosEfetivos, podeIrAtras, vaiAtras, type Campo, type ParametrosDeEfeito } from "@/lib/video/efeitos";
import { ORDEM_DAS_TRANSICOES, TRANSICOES } from "@/lib/video/transicoes";
import { LOOKS, ORDEM_DOS_LOOKS, gradeDoEstilo, type Grade } from "@/lib/video/cor";
import type { Efeito } from "@/lib/video/projeto";
import { EscolherImagem } from "./EscolherImagem";
import { PreviaNoComputador } from "./PreviaNoComputador";
import { MODELOS_DE_MOTION, cenaDoEfeito, partesDoEfeito } from "@/lib/video/motion";
import { ESCURO } from "./escuro";
import { ANIMACOES_INFO, campoParaTexto, camposDaAnimacao, ehDoCatalogo, propsDaCora, textoParaCampo, type CampoDaAnimacao } from "@/lib/video/cenas-prontas";
import { AmostraDaAnimacao, CatalogoDeEfeitos } from "./CatalogoDeEfeitos";

export type Aba = "legenda" | "audio" | "video" | "efeito" | "projeto";

interface Props {
  projeto: Projeto;
  linha: LinhaDoTempo;
  selecao: Selecao;
  aba: Aba;
  onAba: (a: Aba) => void;
  fazer: (op: Operacao) => string | null | undefined;
  fazerVarias: (ops: Operacao[]) => void;
  /** Abre a grade animada de estilos no catálogo da esquerda. */
  onVerEstilos?: () => void;
  looksDaEquipe?: LookDaEquipe[];
  onSalvarLook?: (nome: string, grade: Grade) => Promise<boolean>;
  /** cena animada → modelo salvo da equipe (12/10); sem o serviço, o botão some */
  onSalvarModelo?: (efeitoId: string, nome: string, descricao: string) => Promise<boolean>;
  /** Envia uma imagem ou vídeo para o projeto (efeitos) e devolve o id da mídia nova. */
  onEnviarMidia?: (arquivo: File) => Promise<string | null>;
  /** item da Biblioteca da marca: o serviço baixa e devolve o id da mídia */
  /** endereço de cada arquivo do projeto (miniaturas na escolha de imagem) */
  urlDaMidia?: (arquivo: string) => string | undefined;
  /** tirar o fundo (04/10): estado por arquivo e o pedido (por id da mídia) */
  recortes?: Record<string, EstadoDoRecorte>;
  onTirarFundo?: (midia: string) => void;
  /** agulha (a capa usa o quadro dela) e pular para um instante */
  tempo?: number;
  onIrPara?: (t: number) => void;
  /** trocar um efeito sonoro da linha por outro (o serviço liga o arquivo novo) */
  onTrocarSom?: (id: string, som: string) => void;
  /** Blocos da legenda selecionados (11/10): mudam de lugar sozinhos ou com a legenda toda. */
  blocosSelecionados?: BlocoDeLegenda[]; legendaToda?: boolean; onLegendaToda?: (v: boolean) => void;
  /** Endereços da cópia leve dos vídeos do projeto (a pasta escolhida já recebe estes). */
  videosDaPrevia?: string[];
}

export interface LookDaEquipe { id: string; nome: string; grade: Grade }

/** Look de cor (vídeo inteiro): escolher um pronto ou da equipe, ajustar tudo, salvar como look da equipe. */
function AjustesDeCor({ imagem, aplicar, looksDaEquipe = [], onSalvarLook }: {
  imagem: Record<string, unknown>; aplicar: (props: Record<string, unknown>) => void;
  looksDaEquipe?: LookDaEquipe[]; onSalvarLook?: (nome: string, grade: Grade) => Promise<boolean>;
}) {
  const grade = gradeDoEstilo(imagem);
  const lookAtual = String(imagem.look ?? "natural");
  const [salvando, setSalvando] = useState<string | null>(null);
  // escolher um look grava todos os valores dele (zera os ajustes feitos por cima)
  const escolher = (valor: string) => {
    const daEquipe = looksDaEquipe.find((l) => `equipe:${l.id}` === valor);
    const g = daEquipe ? daEquipe.grade : LOOKS[valor]?.grade;
    if (g) aplicar({ look: daEquipe ? valor : valor, ...g, vinheta: g.vinheta });
  };
  const nomeDoLook = looksDaEquipe.find((l) => `equipe:${l.id}` === lookAtual)?.nome ?? LOOKS[lookAtual]?.nome ?? "Natural";
  return (
    <>
      <div className="estudio-lado-t" style={{ marginTop: 10 }}>Look de cor (vídeo inteiro)</div>
      <Select value={lookAtual} onValueChange={escolher}>
        <SelectTrigger id="estudio-look" className="h-9 text-sm" aria-label="Look de cor"><SelectValue placeholder={nomeDoLook} /></SelectTrigger>
        <SelectContent className={`${ESCURO} max-h-80`}>
          {ORDEM_DOS_LOOKS.map((id) => <SelectItem key={id} value={id}>{LOOKS[id].nome}</SelectItem>)}
          {looksDaEquipe.length > 0 && <div className="px-2 pb-1 pt-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Da equipe</div>}
          {looksDaEquipe.map((l) => <SelectItem key={l.id} value={`equipe:${l.id}`}>{l.nome}</SelectItem>)}
        </SelectContent>
      </Select>
      {LOOKS[lookAtual] && <p className="estudio-dica">{LOOKS[lookAtual].descricao}</p>}
      <Deslizante rotulo="Exposição" valor={Math.round(grade.exposicao * 100)} min={-30} max={30} passo={1} onSoltar={(v) => aplicar({ exposicao: v / 100 })} />
      <Deslizante rotulo="Contraste" valor={grade.contraste} min={0.6} max={1.5} passo={0.01} onSoltar={(v) => aplicar({ contraste: v })} />
      <Deslizante rotulo="Saturação" valor={grade.saturacao} min={0} max={1.8} passo={0.01} onSoltar={(v) => aplicar({ saturacao: v })} />
      <Deslizante rotulo="Temperatura (frio ↔ quente)" valor={Math.round(grade.temperatura * 100)} min={-100} max={100} passo={1} onSoltar={(v) => aplicar({ temperatura: v / 100 })} />
      {/* 16/10: o fino da cor fica recolhido (eram 9 controles seguidos) */}
      <details className="estudio-avancado">
      <summary>Mais ajustes de cor</summary>
      {(["sombras", "realces"] as const).map((k) => (
        <div key={k} className="estudio-opt">
          <span>{k === "sombras" ? "Cor das sombras" : "Cor dos realces"}</span>
          <span className="estudio-opt__ctrl">
            <CorQueGravaAoFechar rotulo={k === "sombras" ? "Cor das sombras" : "Cor dos realces"} valor={grade[k].cor}
              onSalvar={(cor) => aplicar({ [k]: { cor, forca: grade[k].forca || 0.3 } })} />
            <Slider className="estudio-slider" min={0} max={100} step={1} value={[Math.round(grade[k].forca * 100)]} aria-label={`Força: ${k}`}
              onValueCommit={([x]) => aplicar({ [k]: { cor: grade[k].cor, forca: x / 100 } })} />
          </span>
        </div>
      ))}
      <Deslizante rotulo="Desbotar (preto de filme)" valor={Math.round(grade.desbotar * 100)} min={0} max={100} passo={1} unidade="%" onSoltar={(v) => aplicar({ desbotar: v / 100 })} />
      <Deslizante rotulo="Granulação" valor={Math.round(grade.granulacao * 100)} min={0} max={100} passo={1} unidade="%" onSoltar={(v) => aplicar({ granulacao: v / 100 })} />
      <Deslizante rotulo="Vinheta" valor={Math.round(grade.vinheta * 100)} min={0} max={100} passo={1} unidade="%" onSoltar={(v) => aplicar({ vinheta: v / 100 })} />
      </details>
      {onSalvarLook && (salvando === null ? (
        <button className="estudio-link-acao" onClick={() => setSalvando("")}>Salvar como look da equipe…</button>
      ) : (
        <div className="estudio-opt estudio-opt--col">
          <span>Nome do look</span>
          <div className="flex gap-2">
            <Input id="estudio-nome-look" className="h-8 text-xs" autoFocus value={salvando} placeholder="ex.: noite azul" onChange={(e) => setSalvando(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setSalvando(null); }} />
            <Button size="sm" className="h-8" disabled={!salvando.trim()} onClick={async () => { if (await onSalvarLook(salvando.trim(), grade)) setSalvando(null); }}>Salvar</Button>
          </div>
        </div>
      ))}
      <p className="estudio-dica">Na prévia, a cor é uma aproximação muito próxima do vídeo final (a mesma conta, feita no navegador).</p>
    </>
  );
}

function Deslizante({ rotulo, valor, min, max, passo, unidade = "", onSoltar, livre }: {
  rotulo: string; valor: number; min: number; max: number; passo: number; unidade?: string; onSoltar: (v: number) => void;
  /** Livre (03/10): o número também se digita, além do controle, e pode passar do máximo do controle. */
  livre?: { max: number };
}) {
  const [v, setV] = useState(valor);
  const [texto, setTexto] = useState(String(valor));
  useEffect(() => { setV(valor); setTexto(String(valor)); }, [valor]);
  return (
    <label className="estudio-opt">
      <span>{rotulo}</span>
      <span className="estudio-opt__ctrl">
        <Slider className="estudio-slider" min={min} max={Math.max(max, v)} step={passo} value={[v]} aria-label={rotulo}
          onValueChange={([x]) => { setV(x); setTexto(String(x)); }} onValueCommit={([x]) => x !== valor && onSoltar(x)} />
        {livre ? (
          <span className="estudio-opt__num">
            <input type="number" inputMode="decimal" step={passo} min={min} max={livre.max} value={texto} aria-label={`${rotulo} (digite)`}
              onChange={(e) => setTexto(e.target.value)}
              onBlur={() => { const n = Number(texto.replace(",", ".")); if (Number.isFinite(n) && n >= min && n <= livre.max && n !== valor) onSoltar(Math.round(n * 1000) / 1000); else setTexto(String(valor)); }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
            {unidade.trim()}
          </span>
        ) : <em>{v}{unidade}</em>}
      </span>
    </label>
  );
}

/** Um campo do efeito: grava quando a pessoa sai do campo (ou solta o controle), uma operação por mudança. */
/** Mídia do projeto para o efeito: escolher uma que já está nele ou enviar um arquivo novo. */
function CampoDeMidia({ campo, valor, projeto, onSalvar, onEnviar, urlDaMidia, onRemover }: { campo: Campo; valor: unknown; projeto: Projeto; onSalvar: (v: unknown) => void; onEnviar?: (f: File) => Promise<string | null>; urlDaMidia?: (arquivo: string) => string | undefined; onRemover?: (id: string) => void }) {
  return (
    <div className="estudio-opt estudio-opt--col"><span>{campo.rotulo}</span>
      <EscolherImagem aceita={(campo.aceita ?? ["imagem"]) as ("imagem" | "video")[]} valor={typeof valor === "string" && valor ? valor : null} midias={projeto.midias}
        urlDaMidia={urlDaMidia} onSalvar={onSalvar} onEnviar={onEnviar} onRemover={onRemover} />
    </div>
  );
}

/** Várias imagens do projeto (16/10): miniaturas para marcar, na ordem dos cliques; guarda "id|id|id" como antes
    (o campo pedia os ids digitados, que ninguém sabe). "+" traz uma imagem nova (computador ou biblioteca da marca). */
function CampoDeCapas({ campo, valor, projeto, onSalvar, onEnviar, urlDaMidia }: { campo: Campo; valor: unknown; projeto: Projeto; onSalvar: (v: string) => void; onEnviar?: (f: File) => Promise<string | null>; urlDaMidia?: (arquivo: string) => string | undefined }) {
  const max = campo.max ?? 9;
  const escolhidas = String(valor ?? "").split("|").map((x) => x.trim()).filter(Boolean);
  const imagens = projeto.midias.filter((m) => m.tipo === "imagem");
  // a lista fica aberta e várias escolhas podem chegar antes do redesenho (envio de vários arquivos): parte sempre da última
  const ultima = useRef(escolhidas);
  ultima.current = escolhidas;
  const trocar = (id: string) => {
    const atual = ultima.current;
    const nova = atual.includes(id) ? atual.filter((x) => x !== id) : atual.length >= max ? atual : [...atual, id];
    ultima.current = nova;
    onSalvar(nova.join(" | "));
  };
  return (
    <div className="estudio-opt estudio-opt--col">
      <span className="estudio-opt" style={{ padding: 0 }}><span>{campo.rotulo}</span><em>{escolhidas.length ? `${escolhidas.length} escolhida${escolhidas.length > 1 ? "s" : ""}` : "nenhuma"}</em></span>
      {imagens.length > 0 ? (
        <div className="estudio-capas">
          {imagens.map((m) => {
            const n = escolhidas.indexOf(m.id), url = urlDaMidia?.(m.arquivo);
            return (
              <button key={m.id} type="button" className={n >= 0 ? "is-on" : ""} aria-pressed={n >= 0} title={m.nome ?? m.arquivo} aria-label={m.nome ?? m.arquivo} onClick={() => trocar(m.id)}>
                {url ? <img src={url} alt="" /> : null}
                {n >= 0 && <b>{n + 1}</b>}
              </button>
            );
          })}
        </div>
      ) : <p className="estudio-dica">Ainda não há imagens no projeto. Traga as capas abaixo (do computador ou da biblioteca da marca).</p>}
      <EscolherImagem aceita={["imagem"]} valor={null} midias={projeto.midias} urlDaMidia={urlDaMidia} onEnviar={onEnviar}
        onSalvar={() => {}} varias={{ escolhidas, max, onSalvar: (ids) => onSalvar(ids.join(" | ")) }} />
    </div>
  );
}

/** Algum efeito usa a pessoa recortada deste vídeo: atrás da pessoa num trecho dele, ou o efeito vídeo sem fundo. */
function usaPessoaRecortada(projeto: Projeto, midia: string): boolean {
  const l = linhaDoTempo(projeto);
  const sim = (v: unknown) => v === true || v === "sim";
  const atras = l.efeitos.filter((e) => vaiAtras(e) || (e.receita === "video" && sim(e.parametros?.atras_da_pessoa)));
  const doVideo = [...l.pedacos, ...l.apoios].filter((x) => x.midia === midia);
  if (atras.some((e) => doVideo.some((x) => Math.min(e.fim, x.fim) > Math.max(e.inicio, x.inicio)))) return true;
  return l.efeitos.some((e) => e.receita === "video" && e.parametros?.midia === midia && sim(e.parametros?.sem_fundo));
}

export interface EstadoDoRecorte { estado: "pronto" | "na_fila" | "rodando" | "erro"; pct?: number; erro?: string; faltam_trechos?: boolean }
// recorte que o painel já pediu sozinho nesta aba (projeto:arquivo:estado): não pede de novo a cada redesenho
const pedidosAutomaticos = new Set<string>();
/** Fundo de um vídeo: pronto, tirando (com %), ou o botão para tirar. */
function FundoDoVideo({ projeto, midia, recortes, onTirar }: { projeto: Projeto; midia?: string; recortes?: Record<string, EstadoDoRecorte>; onTirar?: (midia: string) => void }) {
  const m = projeto.midias.find((x) => x.id === midia);
  const r = m ? recortes?.[m.arquivo] : undefined;
  const precisa = !!m && m.tipo === "video" && usaPessoaRecortada(projeto, m.id);
  // 15/10 (pedido da equipe): ligou "Atrás da pessoa", o recorte começa sozinho — antes dependia de achar um botão
  // apagado no fim do painel. Erro não repete sozinho: aí aparece o botão para tentar de novo.
  const falta = precisa && !!onTirar && (!r || (r.estado === "pronto" && !!r.faltam_trechos));
  const chave = m ? `${projeto.id}:${m.arquivo}:${r?.estado ?? "novo"}` : "";
  useEffect(() => {
    if (!falta || !m || pedidosAutomaticos.has(chave)) return;
    pedidosAutomaticos.add(chave);
    onTirar?.(m.id);
  }, [falta, chave]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m || m.tipo !== "video") return null;
  // 11/10: o recorte só serve a efeito atrás da pessoa (ou vídeo sem fundo). Sem nenhum, o painel explica o caminho
  if (!r && !precisa) return (
    <p className="estudio-dica estudio-fundo">Efeito atrás da pessoa: ligue <b>Atrás da pessoa</b> no efeito e o fundo sai sozinho.</p>
  );
  if (r?.estado === "pronto" && !r.faltam_trechos) return <p className="estudio-dica estudio-fundo is-ok">✓ Fundo tirado de {m.nome ?? m.arquivo}</p>;
  if (r?.estado === "rodando" || r?.estado === "na_fila" || (falta && !r?.erro)) {
    const pct = r?.estado === "rodando" ? Math.max(2, Math.min(100, Math.round(r.pct ?? 0))) : 2;
    return (
      <div className="estudio-fundo estudio-fundo--andando" aria-live="polite">
        <span>{r?.estado === "rodando" ? `Recortando você do fundo… ${pct}%` : "Na fila para recortar o fundo…"}</span>
        <i className="estudio-fundo__barra"><b style={{ width: `${pct}%` }} /></i>
        <small>Pode seguir editando. O efeito passa para trás quando terminar.</small>
      </div>
    );
  }
  return (
    <div className="estudio-fundo estudio-fundo--falta">
      <p className="estudio-dica" role={r?.estado === "erro" ? "alert" : undefined}>{r?.estado === "erro" ? `Não deu para tirar o fundo: ${r.erro}` : "Falta tirar o fundo: sem isso, o efeito fica na frente da pessoa."}</p>
      <Button type="button" size="sm" className="h-8 w-full text-xs" disabled={!onTirar} onClick={() => onTirar?.(m.id)}
        title={onTirar ? "Recorta a pessoa só no trecho dos efeitos atrás dela (uns 25 s por segundo de efeito)" : "A máquina de vídeo não respondeu"}>
        {r?.estado === "erro" ? "Tentar de novo" : r?.estado === "pronto" ? "Recortar o trecho novo" : `Tirar o fundo de ${m.nome ?? m.arquivo}`}
      </Button>
    </div>
  );
}

/** Seletor de cor que grava UM passo, quando o seletor fecha (auditoria 10/10: arrastar no seletor gravava dezenas de
    passos e o ⌘Z não voltava à cor de antes). Enquanto arrasta, só a amostra muda; o evento "change" nativo (que o
    onChange do React não separa do "input") grava ao soltar/fechar. */
function CorQueGravaAoFechar({ valor, onSalvar, id, rotulo }: { valor: string; onSalvar: (cor: string) => void; id?: string; rotulo?: string }) {
  const [v, setV] = useState(valor);
  useEffect(() => setV(valor), [valor]);
  const ref = useRef<HTMLInputElement>(null);
  const salvar = useRef(onSalvar);
  salvar.current = onSalvar;
  const ultimo = useRef(valor);
  ultimo.current = valor;
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const fechou = () => { if (el.value !== ultimo.current) salvar.current(el.value); };
    el.addEventListener("change", fechou);
    return () => el.removeEventListener("change", fechou);
  }, []);
  // 16/10 (pedido da equipe): o código HEX fica à vista e editável ao lado da amostra — o seletor do navegador abre em
  // RGB e a página não consegue mudar isso. Digita "#3D61FF" (ou sem #, ou 3 dígitos) e grava ao sair ou no Enter
  const [hex, setHex] = useState(valor);
  useEffect(() => setHex(/^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : v), [v]);
  const gravarHex = () => {
    const t = hex.trim().replace(/^#?/, "#");
    const cheio = /^#[0-9a-f]{3}$/i.test(t) ? `#${t.slice(1).split("").map((c) => c + c).join("")}` : t;
    if (!/^#[0-9a-f]{6}$/i.test(cheio)) { setHex(/^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : v); return; }
    setV(cheio.toLowerCase());
    if (cheio.toLowerCase() !== String(ultimo.current).toLowerCase()) salvar.current(cheio.toLowerCase());
  };
  return (
    <span className="estudio-cor-hex">
      <input ref={ref} id={id} type="color" aria-label={rotulo} value={/^#[0-9a-f]{6}$/i.test(v) ? v : "#ffffff"} onChange={(e) => setV(e.target.value)} />
      <input type="text" aria-label={`${rotulo ?? "Cor"} em HEX`} value={hex} maxLength={7} spellCheck={false}
        onChange={(e) => setHex(e.target.value)} onBlur={gravarHex} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
    </span>
  );
}

/** Texto digitado e ainda não gravado (10/10): clicar direto em outro item da linha do tempo troca o painel e o campo
    some sem blur — o texto se perdia. Grava o pendente quando o campo some; o blur continua gravando como antes. */
function useGravaAoSumir() {
  const pendente = useRef<(() => void) | null>(null);
  useEffect(() => () => { const f = pendente.current; pendente.current = null; f?.(); }, []);
  return {
    marcar: (gravar: () => void) => { pendente.current = gravar; },
    gravar: () => { const f = pendente.current; pendente.current = null; f?.(); },
  };
}

/** Qual animação do catálogo (28/11): a atual rodando, com o nome em português, e a galeria para trocar ali mesmo
    (antes era uma lista com 293 nomes técnicos em inglês). Na cena antiga (frase, gráfico, agente), o botão abre a
    galeria para passar a usar uma do catálogo. */
export function EscolhaDaAnimacao({ chave, onEscolher }: { chave: string | null; onEscolher: (nova: string) => void }) {
  const [abrir, setAbrir] = useState(false);
  const info = chave ? ANIMACOES_INFO.find((a) => a.chave === chave) : null;
  return (
    <div className="estudio-opt estudio-opt--col">
      {info && (
        <>
          <span>Animação</span>
          <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", borderRadius: 8, overflow: "hidden" }}>
            <AmostraDaAnimacao key={info.chave} chave={info.chave} />
          </div>
          <b style={{ fontSize: 13 }}>{info.nome}</b>
          {info.uso && <small style={{ opacity: 0.7 }}>{info.uso}</small>}
        </>
      )}
      <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => setAbrir((x) => !x)}>
        {abrir ? "Fechar a galeria" : info ? "Trocar animação" : "Usar uma animação do catálogo"}
      </Button>
      {abrir && (
        <div style={{ maxHeight: 520, overflowY: "auto", marginTop: 6 }}>
          <CatalogoDeEfeitos modo="animacoes" fundo={null} onAdicionar={(_r, p) => { if (typeof p?.cena === "string") { onEscolher(p.cena); setAbrir(false); } }} />
        </div>
      )}
    </div>
  );
}

/** Campos da animação do catálogo (28/11): um campo por conteúdo (texto, lista, número, itens por linha), no lugar do
    JSON de props. Grava ao sair do campo, juntando com o que já estava. */
const PARTES: Record<string, string> = { title: "título", detail: "detalhe", label: "rótulo", text: "texto", name: "nome", value: "valor", description: "descrição", role: "cargo", company: "empresa", quote: "citação", at: "momento", icon: "ícone", time: "hora", author: "autor" };
const parteEmPortugues = (p: string) => PARTES[p] ?? p;
export function CamposDaAnimacao({ chave, props, onSalvar }: { chave: string; props: Record<string, unknown>; onSalvar: (novo: Record<string, unknown>) => void }) {
  const { campos, padroes } = camposDaAnimacao(chave);
  if (!campos.length) return <p className="estudio-dica">Esta animação não tem texto para trocar.</p>;
  return (
    <>
      {campos.map((c) => <CampoDaAnimacaoUm key={`${chave}-${c.nome}`} campo={c} valor={props[c.nome] ?? padroes[c.nome]} emExemplo={!(c.nome in props)}
        onSalvar={(v) => onSalvar({ ...props, [c.nome]: v })} />)}
    </>
  );
}
function CampoDaAnimacaoUm({ campo, valor, emExemplo, onSalvar }: { campo: CampoDaAnimacao; valor: unknown; emExemplo: boolean; onSalvar: (v: unknown) => void }) {
  const inicial = campoParaTexto(campo, valor);
  const [t, setT] = useState(inicial);
  const [erro, setErro] = useState(false);
  useEffect(() => { setT(inicial); setErro(false); }, [inicial]);
  const gravar = () => {
    if (t === inicial) return;
    const v = textoParaCampo(campo, t);
    if (v === undefined) { setErro(true); return; }
    setErro(false);
    onSalvar(v);
  };
  const ajuda = campo.tipo === "lista" || campo.tipo === "numeros" ? "um por linha" : campo.tipo === "linhas" ? `um por linha${(campo.partes?.length ?? 0) > 1 ? `: ${campo.partes!.map(parteEmPortugues).join(" | ")}` : ""}` : campo.tipo === "dado" ? "formato de dados" : "";
  return (
    <label className="estudio-opt estudio-opt--col">
      <span>{campo.rotulo}{ajuda && <small style={{ opacity: 0.65 }}> · {ajuda}</small>}{emExemplo && <small style={{ opacity: 0.65 }}> · exemplo (em inglês)</small>}</span>
      {campo.tipo === "texto" || campo.tipo === "numero" ? (
        <Input className="h-8 text-xs" type={campo.tipo === "numero" ? "number" : "text"} value={t} onChange={(e) => setT(e.target.value)} onBlur={gravar}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      ) : (
        <textarea className="estudio-campo" rows={campo.tipo === "dado" ? 8 : 4} value={t} onChange={(e) => setT(e.target.value)} onBlur={gravar}
          style={{ width: "100%", fontFamily: campo.tipo === "dado" ? "var(--e-mono, monospace)" : undefined, fontSize: 12 }} />
      )}
      {erro && <small style={{ color: "hsl(var(--destructive))" }}>Não entendi esse formato; nada mudou.</small>}
      {campo.tipo === "dado" && campo.forma && <small style={{ opacity: 0.6, wordBreak: "break-word" }}>{campo.forma.replace(/export (interface|type) /g, "")}</small>}
    </label>
  );
}

export function CampoDoEfeito({ campo, valor, onSalvar }: { campo: Campo; valor: unknown; onSalvar: (v: unknown) => void }) {
  const [v, setV] = useState(valor);
  useEffect(() => setV(valor), [valor]);
  const aoSumir = useGravaAoSumir();
  const id = `efeito-${campo.chave}`;
  // opção de valor vazio (ex.: "Livre" em "Onde você fica"): a lista de seleção não aceita "" e derrubava a tela inteira
  // (28/11, ao abrir Cena pronta, moldura com cartões ou metáfora 3D); vai como um marcador e volta vazia ao gravar
  if (campo.tipo === "escolha") {
    const VAZIO = "__vazio__";
    const paraLista = (x: unknown) => (x === "" || x === undefined || x === null ? VAZIO : String(x));
    const atual = v ?? campo.opcoes?.[0]?.valor ?? "";
    return (
      <label className="estudio-opt estudio-opt--col"><span>{campo.rotulo}</span>
        <Select value={paraLista(atual)} onValueChange={(x) => onSalvar(x === VAZIO ? "" : x)}>
          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent className={ESCURO}>{(campo.opcoes ?? []).map((o) => <SelectItem key={paraLista(o.valor)} value={paraLista(o.valor)}>{o.rotulo}</SelectItem>)}</SelectContent>
        </Select>
      </label>
    );
  }
  if (campo.tipo === "sim_nao") {
    const ligado = v === true || v === "sim" || v === "true";
    return <label className="estudio-opt"><span>{campo.rotulo}</span><Switch checked={ligado} onCheckedChange={(x) => onSalvar(x)} /></label>;
  }
  // 16/10 (revisão de UI/UX): cor que pode ficar vazia ("vazio = o vídeo aparece") ganha "Sem fundo / Cor" — antes o quadrado
  // mostrava branco quando estava transparente e não dava para voltar; a cor do metal ganha amostras (prata, azul, ouro)
  if (campo.tipo === "cor" && /vazio/i.test(campo.rotulo)) {
    const vazio = typeof v !== "string" || !v.trim();
    return (
      <div className="estudio-opt estudio-opt--col"><span>{campo.rotulo.replace(/\s*\(vazio[^)]*\)/i, "")}</span>
        <div className="estudio-seg" role="radiogroup" aria-label={campo.rotulo}>
          <button type="button" role="radio" aria-checked={vazio} className={vazio ? "is-on" : ""} onClick={() => !vazio && onSalvar("")}>Sem fundo · o vídeo aparece</button>
          <button type="button" role="radio" aria-checked={!vazio} className={!vazio ? "is-on" : ""} onClick={() => vazio && onSalvar("#04070F")}>Cor</button>
        </div>
        {!vazio && <CorQueGravaAoFechar id={id} rotulo={campo.rotulo} valor={String(v)} onSalvar={(cor) => onSalvar(cor)} />}
      </div>
    );
  }
  if (campo.tipo === "cor" && /metal/i.test(campo.rotulo)) {
    const atual = typeof v === "string" && v ? v.toUpperCase() : "#FFFFFF";
    const amostras = [["#FFFFFF", "Prata"], ["#3D61FF", "Azul"], ["#D9B45A", "Ouro"], ["#E8A0B4", "Rosé"]];
    return (
      <div className="estudio-opt"><span>Cor do metal</span>
        <span className="estudio-cores-metal">
          {amostras.map(([cor, nome]) => (
            <button key={cor} type="button" title={nome} aria-label={nome} aria-pressed={atual === cor} className={atual === cor ? "is-on" : ""}
              style={{ background: cor === "#FFFFFF" ? "linear-gradient(180deg,#fff,#9aa1ab)" : cor }} onClick={() => onSalvar(cor)} />
          ))}
          <CorQueGravaAoFechar id={id} rotulo="Outra cor do metal" valor={atual} onSalvar={(cor) => onSalvar(cor)} />
        </span>
      </div>
    );
  }
  if (campo.tipo === "cor") return (
    <label className="estudio-opt"><span>{campo.rotulo}</span>
      <CorQueGravaAoFechar id={id} valor={typeof v === "string" ? v : "#ffffff"} onSalvar={(cor) => onSalvar(cor)} />
    </label>
  );
  if (campo.tipo === "fracao") return (
    <Deslizante rotulo={campo.rotulo} valor={Math.round(Number(v ?? 0) * 100)} min={Math.round((campo.min ?? 0) * 100)} max={Math.round((campo.max ?? 1) * 100)} passo={1} unidade="%"
      onSoltar={(x) => onSalvar(x / 100)} />
  );
  if (campo.tipo === "lista") return (
    <label className="estudio-opt estudio-opt--col"><span>{campo.rotulo}</span>
      <textarea id={id} className="estudio-campo" rows={4} value={Array.isArray(v) ? (v as string[]).join("\n") : ""}
        onChange={(e) => { const nv = e.target.value.split("\n"); setV(nv); aoSumir.marcar(() => onSalvar(nv.map((x) => x.trim()).filter(Boolean).slice(0, 5))); }}
        onBlur={aoSumir.gravar} />
    </label>
  );
  // texto com quebra de linha (feita no próprio vídeo): caixa de várias linhas, senão o campo de uma linha apagaria a quebra
  if (campo.tipo === "texto" && typeof v === "string" && v.includes("\n")) return (
    <label className="estudio-opt estudio-opt--col"><span>{campo.rotulo}</span>
      <textarea id={id} className="estudio-campo" rows={Math.min(5, v.split("\n").length)} value={v}
        onChange={(e) => { const t = e.target.value; setV(t); aoSumir.marcar(() => { if (t !== valor) onSalvar(t); }); }}
        onBlur={aoSumir.gravar} />
    </label>
  );
  // 16/10: campo com '"-" = sem' (ex.: as duas palavras da Palavra gigante): vazio passa a ser "sem esta palavra".
  // Antes, apagar o texto trazia de volta a palavra de exemplo, e para tirar era preciso escrever "-".
  if (campo.tipo === "texto" && /"-" = sem/.test(campo.rotulo)) {
    const texto = v === "-" || v === undefined || v === null ? "" : String(v);
    return (
      <label className="estudio-opt estudio-opt--col"><span>{campo.rotulo.replace(/\s*\("-" = sem\)/, "")}</span>
        <Input id={id} className="h-8 text-xs" value={texto} placeholder="vazio = não aparece"
          onChange={(e) => { const t = e.target.value; setV(t); aoSumir.marcar(() => { const nv = t.trim() ? t : "-"; if (nv !== valor) onSalvar(nv); }); }}
          onBlur={aoSumir.gravar} />
      </label>
    );
  }
  return (
    <label className="estudio-opt estudio-opt--col"><span>{campo.rotulo}</span>
      <Input id={id} className="h-8 text-xs" type={campo.tipo === "numero" ? "number" : "text"} value={v === undefined || v === null ? "" : String(v)}
        onChange={(e) => {
          const t = e.target.value; setV(t);
          // número fora do limite do campo (ex.: "1 a 4 cópias" aceitava 10) volta para dentro dele ao gravar
          const limitar = (n: number) => Math.min(campo.max ?? Infinity, Math.max(campo.min ?? -Infinity, n));
          aoSumir.marcar(() => {
            const nv = campo.tipo === "numero" ? (t.trim() === "" ? valor : limitar(Number(t))) : t;
            if (campo.tipo === "numero" && String(nv) !== t) setV(nv);
            if (nv !== valor) onSalvar(nv);
          });
        }}
        onBlur={aoSumir.gravar} />
    </label>
  );
}

/** O caractere que quebra a linha num campo de cena, quando o modelo tem um (10/10): "|" no título da capa de
    episódio, "/" nas frases da cromada (onde o "|" separa as frases). */
function quebraDaCena(rotulo: string): string | null {
  if (/quebre a linha com \|/i.test(rotulo)) return "|";
  if (/\/ quebra a linha/i.test(rotulo)) return "/";
  return null;
}

/** Cena animada (06/10): modelo e os campos da cena (texto, cor, imagem), todos salvos em campos_motion. */
function CamposDaCena({ efeito, projeto, fazer, onEnviar, urlDaMidia, onSalvarModelo }: {
  efeito: Efeito; projeto: Projeto; fazer: (op: Operacao) => unknown; onSalvarModelo?: (efeitoId: string, nome: string, descricao: string) => Promise<boolean>;
  onEnviar?: (f: File) => Promise<string | null>; urlDaMidia?: (arquivo: string) => string | undefined;
}) {
  const p = efeito.parametros ?? {};
  const cena = cenaDoEfeito(p);
  const propria = typeof p.codigo === "string" && p.codigo.trim() !== "";
  const nomeDoSalvo = typeof p.nome_modelo === "string" && p.nome_modelo ? p.nome_modelo : null;
  const [salvando, setSalvando] = useState<{ nome: string; descricao: string } | null>(null);
  // 16/10 (revisão de UI/UX): trocar o modelo apagava os textos digitados. Agora o que tem o mesmo campo no modelo novo
  // vai junto, o 1º texto escrito vira o 1º texto do novo, e o painel diz o que ficou de fora, com "voltar".
  const [troca, setTroca] = useState<{ de: string; nomeDe: string; antes: Record<string, unknown>; ficou: string | null; perdidos: string[] } | null>(null);
  const trocarModelo = (novo: string) => {
    const velho = cena.modelo, m = MODELOS_DE_MOTION[novo];
    if (!m || !velho || novo === velho.id) return;
    const padraoVelho = Object.fromEntries(velho.campos.map((c) => [c.chave, c.valor]));
    const escritos = cena.campos.filter((c) => c.tipo === "texto" && c.valor.trim() && c.valor !== padraoVelho[c.chave]);
    const usados = new Set<string>();
    const campos = m.campos.map((c) => {
      const mesmo = escritos.find((e) => e.chave === c.chave);
      if (mesmo) { usados.add(mesmo.chave); return { ...c, valor: mesmo.valor }; }
      return { ...c };
    });
    const primeiroNovo = campos.find((c) => c.tipo === "texto" && !escritos.some((e) => e.chave === c.chave));
    const primeiroEscrito = escritos.find((e) => !usados.has(e.chave));
    if (primeiroNovo && primeiroEscrito) { primeiroNovo.valor = primeiroEscrito.valor; usados.add(primeiroEscrito.chave); }
    setTroca({ de: velho.id, nomeDe: velho.nome, antes: { modelo: velho.id, campos_motion: p.campos_motion ?? [], partes_motion: p.partes_motion ?? {} },
      ficou: usados.size ? escritos.filter((e) => usados.has(e.chave)).map((e) => e.valor)[0] : null,
      perdidos: escritos.filter((e) => !usados.has(e.chave)).map((e) => e.rotulo.replace(/\s*\(.*$/, "")) });
    fazer({ tipo: "ajustar_efeito", id: efeito.id, parametros: { modelo: novo, campos_motion: campos.map((c) => ({ chave: c.chave, rotulo: c.rotulo, tipo: c.tipo, valor: c.valor })), partes_motion: {} } });
  };
  const salvar = (chave: string, valor: unknown) => fazer({ tipo: "ajustar_efeito", id: efeito.id, parametros: {
    campos_motion: cena.campos.map((c) => ({ chave: c.chave, rotulo: c.rotulo, tipo: c.tipo, valor: c.chave === chave ? String(valor ?? "") : c.valor })) } });
  return (
    <>
      {propria
        ? <p className="estudio-dica">{nomeDoSalvo ? <>Modelo salvo <b>{nomeDoSalvo}</b>. Mude os campos abaixo.</> : "Cena escrita pela Cora. Mude os campos abaixo, ou peça a ela para mudar o desenho."}</p>
        : <CampoDoEfeito key={`${efeito.id}-modelo`} campo={{ chave: "modelo" as keyof ParametrosDeEfeito, rotulo: "Modelo", tipo: "escolha", opcoes: Object.values(MODELOS_DE_MOTION).map((m) => ({ valor: m.id, rotulo: m.nome })) }}
            valor={cena.modelo?.id} onSalvar={(v) => trocarModelo(String(v))} />}
      {troca && cena.modelo?.id !== troca.de && (
        <p className="estudio-dica estudio-dica--info" role="status">
          {troca.ficou ? <>Mantive o seu texto "{troca.ficou.slice(0, 40)}". </> : null}
          {troca.perdidos.length ? <>{troca.perdidos.join(", ")} não existe{troca.perdidos.length > 1 ? "m" : ""} neste modelo. </> : null}
          <button type="button" className="estudio-link-acao" onClick={() => { fazer({ tipo: "ajustar_efeito", id: efeito.id, parametros: troca.antes }); setTroca(null); }}>Voltar para {troca.nomeDe}</button>
        </p>
      )}
      {propria && (
        <CampoDoEfeito key={`${efeito.id}-por_cima`} campo={{ chave: "por_cima", rotulo: "Por cima do vídeo (move e muda de tamanho)", tipo: "sim_nao" }} valor={p.por_cima}
          onSalvar={(v) => fazer({ tipo: "ajustar_efeito", id: efeito.id, parametros: { por_cima: v } })} />
      )}
      <p className="estudio-dica">Com o vídeo parado na cena, arraste o nome, o selo, o título… direto na prévia.{!efeitoFixo("motion", p) ? " Fora deles, arraste a cena inteira; puxe os cantos para mudar o tamanho." : ""}</p>
      {Object.keys(partesDoEfeito(p)).length > 0 && (
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => fazer({ tipo: "ajustar_efeito", id: efeito.id, parametros: { partes_motion: {} } })}>
          Voltar os elementos ao lugar
        </Button>
      )}
      {cena.campos.map((c) => c.tipo === "midia" ? (
        <div key={`${efeito.id}-${c.chave}`} className="estudio-opt estudio-opt--col"><span>{c.rotulo}</span>
          <EscolherImagem aceita={["imagem"]} valor={c.valor || null} midias={projeto.midias} urlDaMidia={urlDaMidia} onRemover={(id) => fazer({ tipo: "remover_midia", midia: id })}
            onSalvar={(id) => salvar(c.chave, id ?? "")} onEnviar={onEnviar} />
        </div>
      ) : (
        <div key={`${efeito.id}-${c.chave}-${c.valor}`} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <CampoDoEfeito campo={{ chave: c.chave as keyof ParametrosDeEfeito, rotulo: c.rotulo, tipo: c.tipo }} valor={c.valor} onSalvar={(v) => salvar(c.chave, v)} />
          {quebraDaCena(c.rotulo) && (
            <p className="estudio-dica">Para jogar parte da frase para a linha de baixo, escreva <b>{quebraDaCena(c.rotulo)}</b> no ponto da quebra. Ex.: {quebraDaCena(c.rotulo) === "|" ? "OS PRINCIPAIS|ERROS EM IA" : "ISSO É / O QUE"}</p>
          )}
        </div>
      ))}
      {onSalvarModelo && (salvando === null ? (
        <button className="estudio-link-acao" onClick={() => setSalvando({ nome: nomeDoSalvo ?? "", descricao: "" })}>Salvar como modelo da equipe…</button>
      ) : (
        <div className="estudio-opt estudio-opt--col">
          <span>Nome do modelo (o mesmo nome substitui)</span>
          <Input className="h-8 text-xs" autoFocus value={salvando.nome} placeholder="ex.: Conversa com 3 pessoas" maxLength={60}
            onChange={(e) => setSalvando({ ...salvando, nome: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") setSalvando(null); }} />
          <Input className="h-8 text-xs" value={salvando.descricao} placeholder="Para que serve (opcional)" maxLength={400}
            onChange={(e) => setSalvando({ ...salvando, descricao: e.target.value })} />
          <div className="flex gap-2">
            <Button size="sm" className="h-8" disabled={!salvando.nome.trim()} onClick={async () => { if (await onSalvarModelo(efeito.id, salvando.nome.trim(), salvando.descricao.trim())) setSalvando(null); }}>Salvar modelo</Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => setSalvando(null)}>Cancelar</Button>
          </div>
          <p className="estudio-dica">O modelo aparece em Motion → Modelos salvos e a Cora passa a poder usar.</p>
        </div>
      ))}
    </>
  );
}

/** "Este / todos" ao lado do controle que ele afeta (16/10; antes era um seletor no topo do painel que parecia valer para tudo). */
function EscopoAoLado({ todos, onTodos, um, varios, dica }: { todos: boolean; onTodos: (v: boolean) => void; um: string; varios: string; dica?: string }) {
  return (
    <div className="estudio-escopo estudio-escopo--ao-lado" role="radiogroup" aria-label="Aplicar em">
      <button type="button" role="radio" aria-checked={!todos} className={!todos ? "is-on" : ""} onClick={() => onTodos(false)}>{um}</button>
      <button type="button" role="radio" aria-checked={todos} className={todos ? "is-on" : ""} title={dica} onClick={() => onTodos(true)}>{varios}</button>
    </div>
  );
}

function Liga({ rotulo, ligado, onTrocar }: { rotulo: string; ligado: boolean; onTrocar: () => void }) {
  return (
    <label className="estudio-opt">
      <span>{rotulo}</span>
      <Switch checked={ligado} onCheckedChange={onTrocar} aria-label={rotulo} />
    </label>
  );
}

export function PainelDeAjustes({ projeto, linha, selecao, aba, onAba, fazer, fazerVarias, onVerEstilos, looksDaEquipe, onSalvarLook, onSalvarModelo, onEnviarMidia, urlDaMidia, recortes, onTirarFundo, tempo = 0, onIrPara, onTrocarSom, blocosSelecionados = [], legendaToda = false, onLegendaToda, videosDaPrevia = [] }: Props) {
  const [todos, setTodos] = useState(false);
  // 16/10 (revisão de UI/UX): "aplicar em" saiu do topo; transição e zoom têm cada um o seu, ao lado do controle
  const [todosCortes, setTodosCortes] = useState(false);
  const c = projeto.conteudo;
  const geral = estiloDoPedaco(projeto, c.pedacos[0]?.id ?? "");
  const preset = presetEfetivo(geral.preset, geral.propriedades);

  // o que está sendo ajustado
  const pedacoSel = selecao.tipo === "pedaco" ? c.pedacos.find((p) => p.id === selecao.id) : undefined;
  const apoioSel = selecao.tipo === "apoio" ? c.apoios.find((a) => a.id === selecao.id) : undefined;
  const efeitoSel: Efeito | undefined = selecao.tipo === "efeito" ? c.efeitos.find((e) => e.id === selecao.id) : undefined;
  const palavraSel = selecao.tipo === "legenda" ? linha.legenda.find((w) => w.pedaco === selecao.pedaco && w.de_midia === selecao.de_midia) : undefined;
  const alvoDeImagem = apoioSel ?? pedacoSel;
  const nome =
    aba === "projeto" ? "Projeto · o vídeo inteiro"
    : aba === "legenda" ? (palavraSel ? `Legenda · "${palavraSel.texto}"` : "Legenda · todas")
    : aba === "video" ? (apoioSel ? "Tela de apoio" : pedacoSel ? `Vídeo · ${c.cenas.find((x) => x.id === pedacoSel.cena)?.nome ?? pedacoSel.id}` : "Vídeo · escolha um trecho")
    : aba === "audio" ? (selecao.tipo === "voz" ? "Áudio · som do trecho" : selecao.tipo === "musica" ? "Áudio · música" : "Áudio · o vídeo inteiro")
    : apoioSel ? "Tela de apoio" : efeitoSel ? `Efeito · ${RECEITAS[efeitoSel.receita]?.nome ?? efeitoSel.receita}` : "Efeito";

  const estiloProjeto = (grupo: string, props: Record<string, unknown>) =>
    fazer({ tipo: "aplicar_estilo", alcance: { tipo: "projeto" }, propriedades: { [grupo]: props } });

  const enquadrar = (e: Partial<Enquadramento>) => {
    if (!alvoDeImagem) return;
    if (todos && pedacoSel) {
      // todos os pedaços do mesmo tipo de imagem (tela com zoom, ou rosto sem zoom)
      const tela = (pedacoSel.enquadramento.zoom ?? 1) > 1;
      fazerVarias(c.pedacos.filter((p) => ((p.enquadramento.zoom ?? 1) > 1) === tela).map((p) => ({ tipo: "enquadrar", alvo: p.id, enquadramento: e })));
    } else fazer({ tipo: "enquadrar", alvo: alvoDeImagem.id, enquadramento: e });
  };


  return (
    <div className="estudio-insp">
      <div className="estudio-insp__abas" role="tablist">
        {(["legenda", "audio", "video", "efeito", "projeto"] as Aba[]).map((a) => (
          <button key={a} role="tab" aria-selected={aba === a} className={aba === a ? "is-on" : ""} onClick={() => onAba(a)}>
            {{ legenda: "Legenda", audio: "Áudio", video: "Vídeo", efeito: "Efeito", projeto: "Projeto" }[a]}
          </button>
        ))}
      </div>
      <div className="estudio-insp__cab"><small>Ajustando</small><b>{nome}</b></div>

      <div className="estudio-insp__corpo">
        {aba === "legenda" && (
          <>
            {palavraSel && (palavraSel.desloc || palavraSel.estica) ? (
              <div className="estudio-fundo">
                <div className="estudio-opt"><span>Tempo deste bloco</span><em>{palavraSel.desloc ? `${palavraSel.desloc > 0 ? "+" : ""}${palavraSel.desloc.toFixed(1)} s` : "no tempo"}{palavraSel.estica ? ` · ${palavraSel.estica > 0 ? "+" : ""}${palavraSel.estica.toFixed(1)} s na tela` : ""}</em></div>
                <Button variant="secondary" size="sm" className="h-8" onClick={() => fazer({ tipo: "tempo_da_legenda", midia: palavraSel.midia, de: palavraSel.de_midia, desloc: 0, estica: 0 })}>Voltar ao tempo da fala</Button>
                <div className="estudio-sep" />
              </div>
            ) : null}
            {/* 16/10 (revisão de UI/UX): corrigir a palavra é o que mais se faz; com um bloco selecionado, vem primeiro */}
            {palavraSel && (
              <div className="estudio-palavra">
                <small>Palavra selecionada</small>
                <TextoDaPalavra key={`${palavraSel.pedaco}@${palavraSel.de_midia}`} texto={palavraSel.texto}
                  onSalvar={(t) => fazer({ tipo: "corrigir_legenda", midia: palavraSel.midia, de: palavraSel.de_midia, texto: t })} />
                <Liga rotulo="Palavra-chave (destaque)" ligado={palavraSel.destaque}
                  onTrocar={() => fazer({ tipo: "corrigir_legenda", midia: palavraSel.midia, de: palavraSel.de_midia, destaque: !palavraSel.destaque })} />
                <Button variant="outline" size="sm" className="h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => fazer({ tipo: "apagar_fala", midia: palavraSel.midia, de: palavraSel.de_midia - 0.02, ate: palavraSel.ate_midia + 0.02 })}>
                  Cortar esta palavra do vídeo (som e imagem)
                </Button>
              </div>
            )}
            {/* um seletor (cabe qualquer quantidade de estilos); a grade animada fica no catálogo, à esquerda */}
            <label className="estudio-opt estudio-opt--col"><span>Estilo da legenda (vale para o vídeo inteiro)</span>
              <Select value={geral.preset} onValueChange={(id) => id !== geral.preset && fazer({ tipo: "trocar_preset", preset: id })}>
                <SelectTrigger id="estudio-estilo-legenda" className="h-9 text-sm" aria-label="Estilo da legenda"><SelectValue /></SelectTrigger>
                <SelectContent className={`${ESCURO} max-h-80`}>
                  {ORDEM_DOS_PRESETS.map((id) => PRESETS[id]).filter(Boolean).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      <span style={{ fontFamily: `"${p.legenda.fonte.familia}", var(--font-sans)`, fontWeight: Math.min(800, p.legenda.fonte.peso), textTransform: p.legenda.maiusculas ? "uppercase" : undefined }}>{p.nome}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            {onVerEstilos && <button className="estudio-link-acao" onClick={onVerEstilos}>Ver todos os estilos animados →</button>}
            {(() => {
              // fonte à mão (05/10): troca só a fonte do estilo; "A do estilo" volta para a dele
              const base = PRESETS[geral.preset] ?? PRESETS.moderno;
              const trocada = !!(geral.propriedades.legenda as Record<string, unknown> | undefined)?.fonte && preset.legenda.fonte.familia !== base.legenda.fonte.familia;
              const atual = trocada ? FONTES_LIVRES.find((l) => l.fonte.familia === preset.legenda.fonte.familia)?.id ?? "padrao" : "padrao";
              const escolher = (id: string) => {
                const l = FONTES_LIVRES.find((x) => x.id === id);
                if (!l) return estiloProjeto("legenda", { fonte: base.legenda.fonte, fonte_destaque: base.legenda.fonte_destaque });
                const peso = base.legenda.fonte.peso;
                const fonte = l.fonte.variavel ? { ...l.fonte, peso } : l.fonte;
                const destaque = base.legenda.fonte_destaque ? (l.italico ? { ...l.italico, peso } : fonte) : undefined;
                estiloProjeto("legenda", { fonte, fonte_destaque: destaque });
              };
              return (
                <label className="estudio-opt estudio-opt--col"><span>Fonte</span>
                  <Select value={atual} onValueChange={escolher}>
                    <SelectTrigger className="h-9 text-sm" aria-label="Fonte da legenda"><SelectValue /></SelectTrigger>
                    <SelectContent className={`${ESCURO} max-h-80`}>
                      <SelectItem value="padrao">A do estilo ({base.legenda.fonte.familia})</SelectItem>
                      {FONTES_LIVRES.map((l) => <SelectItem key={l.id} value={l.id}><span style={{ fontFamily: `"${l.fonte.familia}", var(--font-sans)` }}>{l.nome}</span></SelectItem>)}
                    </SelectContent>
                  </Select>
                </label>
              );
            })()}
            {(() => {
              // kit do vídeo (14/11): a letra e a cor de destaque que os efeitos e as cenas animadas herdam
              const kit = kitDoProjeto(projeto);
              return (
                <div className="estudio-opt estudio-opt--col" style={{ gap: 6 }}>
                  <Liga rotulo="Efeitos com a letra e a cor do vídeo" ligado={!!kit} onTrocar={() => fazer({ tipo: "kit", kit: kit ? null : { fonte: "legenda" } })} />
                  {kit ? (
                    <>
                      <label className="estudio-opt estudio-opt--col"><span>Letra dos efeitos</span>
                        <Select value={kit.fonte} onValueChange={(id) => id !== kit.fonte && fazer({ tipo: "kit", kit: { fonte: id } })}>
                          <SelectTrigger className="h-9 text-sm" aria-label="Letra dos efeitos"><SelectValue /></SelectTrigger>
                          <SelectContent className={`${ESCURO} max-h-80`}>
                            <SelectItem value="legenda">A da legenda ({preset.legenda.fonte.familia})</SelectItem>
                            {FONTES_LIVRES.map((l) => <SelectItem key={l.id} value={l.id}><span style={{ fontFamily: `"${l.fonte.familia}", var(--font-sans)` }}>{l.nome}</span></SelectItem>)}
                          </SelectContent>
                        </Select>
                      </label>
                      <div className="estudio-opt"><span>Cor de destaque dos efeitos</span>
                        <CorQueGravaAoFechar valor={(kit.cor ?? "#FFFFFF").toLowerCase()} rotulo="Cor de destaque dos efeitos" onSalvar={(cor) => fazer({ tipo: "kit", kit: { cor } })} />
                      </div>
                      {projeto.conteudo.estilo.kit?.cor
                        ? <button className="estudio-link-acao" onClick={() => fazer({ tipo: "kit", kit: { cor: "legenda" } })}>Voltar à cor de destaque da legenda</button>
                        : <small className="text-[11.5px] leading-snug text-muted-foreground">{kit.cor ? "É a cor de destaque da legenda. Efeito com cor escolhida nele fica com a dele." : "A legenda não tem cor de destaque: cada efeito usa a dele até você escolher uma aqui."}</small>}
                    </>
                  ) : <small className="text-[11.5px] leading-snug text-muted-foreground">Desligado: cada efeito usa a letra e a cor dele (como nos vídeos antigos).</small>}
                </div>
              );
            })()}
            <Deslizante rotulo="Tamanho" valor={preset.legenda.tamanho} min={40} max={180} passo={2} unidade="px" onSoltar={(v) => estiloProjeto("legenda", { tamanho: v })} />
            {blocosSelecionados.length ? (() => {
              const n = blocosSelecionados.length, comLugar = blocosSelecionados.filter((b) => b.palavras.some((w) => w.pos));
              return (
                <div className="estudio-opt estudio-opt--col" style={{ gap: 6 }}>
                  <span>Lugar na tela · {n === 1 ? "1 bloco selecionado" : `${n} blocos selecionados`}</span>
                  <div className="estudio-escopo" role="radiogroup" aria-label="O que o arraste na prévia move"><span>Arrastar move</span>
                    <button type="button" role="radio" aria-checked={!legendaToda} className={!legendaToda ? "is-on" : ""} onClick={() => onLegendaToda?.(false)}>{n === 1 ? "Só este bloco" : "Só os selecionados"}</button>
                    <button type="button" role="radio" aria-checked={legendaToda} className={legendaToda ? "is-on" : ""} onClick={() => onLegendaToda?.(true)}>A legenda toda</button>
                  </div>
                  <p className="estudio-dica">Arraste a legenda na prévia, com o vídeo parado num dos blocos. Shift ou Ctrl + clique na faixa Texto escolhe mais blocos.</p>
                  {comLugar.length > 0 && (
                    <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => fazer({ tipo: "posicao_da_legenda", blocos: comLugar.map((b) => { const w = palavraDoLugar(b); return { midia: w.midia, de: w.de_midia }; }) })}>
                      Voltar {comLugar.length === 1 ? "o bloco" : `os ${comLugar.length} blocos`} ao lugar da legenda toda
                    </Button>
                  )}
                </div>
              );
            })() : <p className="estudio-dica">Para mudar a legenda de lugar, arraste ela na prévia (com o vídeo parado). Para mudar só um trecho, clique no bloco na faixa Texto (shift ou Ctrl + clique para vários) e arraste.</p>}
            <Deslizante rotulo="Palavras por bloco" valor={preset.legenda.palavras_por_bloco} min={1} max={8} passo={1} onSoltar={(v) => estiloProjeto("legenda", { palavras_por_bloco: v })} />
            {/* quem fala (17/10): só com as vozes reconhecidas (Configurações → Vozes, na lista de vídeos) */}
            {(() => {
              const pessoas = [...new Set(projeto.midias.flatMap((m) => (m.falantes ?? []).map((f) => f.pessoa)))];
              const temNome = pessoas.some((x) => !/^voz \d+$/i.test(x));
              return <>
                <Liga rotulo="Cor por pessoa que fala" ligado={!!preset.legenda.cor_por_pessoa} onTrocar={() => estiloProjeto("legenda", { cor_por_pessoa: !preset.legenda.cor_por_pessoa })} />
                <Liga rotulo="Nome de quem fala em cima da frase" ligado={!!preset.legenda.nome_de_quem_fala} onTrocar={() => estiloProjeto("legenda", { nome_de_quem_fala: !preset.legenda.nome_de_quem_fala })} />
                {(preset.legenda.cor_por_pessoa || preset.legenda.nome_de_quem_fala) && (
                  <p className="estudio-dica">{!pessoas.length ? "Ainda não sei quem fala neste vídeo: cadastre as vozes em Configurações → Vozes (na lista de vídeos) e peça à Cora para reconhecer."
                    : `Falam neste vídeo: ${pessoas.join(", ")}.${temNome ? "" : " Nenhuma voz cadastrada reconhecida: o nome só aparece para quem está cadastrado."}`}</p>
                )}
              </>;
            })()}
            {preset.legenda.cor !== "transparent" && (
              <label className="estudio-opt"><span>Cor do texto</span>
                <CorQueGravaAoFechar rotulo="Cor do texto" valor={preset.legenda.cor} onSalvar={(cor) => estiloProjeto("legenda", { cor })} />
              </label>
            )}
            {preset.legenda.destaque.tipo === "emoji" && (
              <label className="estudio-opt"><span>Emoji da palavra-chave</span>
                <input className="estudio-campo" style={{ width: 56, textAlign: "center" }} maxLength={4} defaultValue={preset.legenda.destaque.emoji}
                  onBlur={(e) => e.target.value.trim() && e.target.value !== preset.legenda.destaque.emoji && estiloProjeto("legenda", { destaque: { ...preset.legenda.destaque, emoji: e.target.value.trim() } })} />
              </label>
            )}
            <label className="estudio-opt"><span>Cor do destaque</span>
              <CorQueGravaAoFechar rotulo="Cor do destaque" valor={preset.legenda.destaque.cor} onSalvar={(cor) => estiloProjeto("legenda", { destaque: { ...preset.legenda.destaque, cor } })} />
            </label>
            {!palavraSel && <p className="estudio-dica">Para corrigir uma palavra ou marcar destaque, clique num bloco da faixa Texto: ela aparece no alto deste painel.</p>}
          </>
        )}

        {aba === "video" && (
          alvoDeImagem ? (
            <>
              {pedacoSel && <FundoDoVideo projeto={projeto} midia={pedacoSel.midia} recortes={recortes} onTirar={onTirarFundo} />}
              {pedacoSel && c.pedacos[0]?.id !== pedacoSel.id && (() => {
                const atual = pedacoSel.transicao?.tipo ?? "corte";
                // "Todos os cortes" aplica a mesma entrada em todos os cortes do vídeo
                const trocar = (tipo: string) => {
                  const op = (id: string): Operacao => ({ tipo: "transicao", pedaco: id, transicao: tipo === "corte" ? null : { tipo, duracao: TRANSICOES[tipo].duracao } });
                  if (todosCortes) fazerVarias(c.pedacos.slice(1).filter((p) => (p.transicao?.tipo ?? "corte") !== tipo).map((p) => op(p.id)));
                  else if (tipo !== atual) fazer(op(pedacoSel.id));
                };
                return (
                  <>
                    <div className="estudio-lado-t">Entrada deste trecho</div>
                    <EscopoAoLado todos={todosCortes} onTodos={setTodosCortes} um="Este corte" varios="Todos os cortes" />
                    <div className="estudio-estilos">
                      {ORDEM_DAS_TRANSICOES.map((id) => (
                        <button key={id} className={`estudio-chip ${atual === id ? "is-on" : ""}`} title={TRANSICOES[id].descricao} onClick={() => trocar(id)}>{TRANSICOES[id].nome}</button>
                      ))}
                    </div>
                    {pedacoSel.transicao && (
                      <Deslizante rotulo="Duração da passagem" valor={pedacoSel.transicao.duracao} min={0.1} max={1.2} passo={0.05} unidade=" s"
                        onSoltar={(v) => fazer({ tipo: "transicao", pedaco: pedacoSel.id, transicao: { tipo: pedacoSel.transicao!.tipo, duracao: v } })} />
                    )}
                    <div className="estudio-lado-t" style={{ marginTop: 10 }}>Imagem</div>
                  </>
                );
              })()}
              {pedacoSel && (
                <Deslizante rotulo="Velocidade deste trecho" valor={pedacoSel.velocidade ?? 1} min={0.5} max={2} passo={0.05} unidade="×"
                  onSoltar={(x) => fazer({ tipo: "velocidade", alvo: pedacoSel.id, velocidade: x })} />
              )}
              {pedacoSel && <EscopoAoLado todos={todos} onTodos={setTodos} um="Este trecho" varios={(pedacoSel.enquadramento.zoom ?? 1) > 1 ? "Todos de tela" : "Todos de rosto"}
                dica={(pedacoSel.enquadramento.zoom ?? 1) > 1 ? "Os trechos que já têm zoom (telas)" : "Os trechos sem zoom (rosto)"} />}
              <Deslizante rotulo="Zoom no começo" valor={alvoDeImagem.enquadramento.zoom} min={1} max={2.5} passo={0.02} unidade="×" onSoltar={(v) => enquadrar({ zoom: v })} />
              <Deslizante rotulo="Zoom no fim" valor={alvoDeImagem.enquadramento.zoom_fim ?? alvoDeImagem.enquadramento.zoom} min={1} max={2.5} passo={0.02} unidade="×" onSoltar={(v) => enquadrar({ zoom_fim: v })} />
              <Deslizante rotulo="Foco horizontal" valor={Math.round(alvoDeImagem.enquadramento.foco_x * 100)} min={0} max={100} passo={1} unidade="%" onSoltar={(v) => enquadrar({ foco_x: v / 100 })} />
              <Deslizante rotulo="Foco vertical" valor={Math.round(alvoDeImagem.enquadramento.foco_y * 100)} min={0} max={100} passo={1} unidade="%" onSoltar={(v) => enquadrar({ foco_y: v / 100 })} />
              <AjustesDeCor imagem={preset.imagem as Record<string, unknown>} looksDaEquipe={looksDaEquipe} onSalvarLook={onSalvarLook}
                aplicar={(props) => estiloProjeto("imagem", props)} />
              {pedacoSel && <Button variant="outline" size="sm" className="mt-2 h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => fazer({ tipo: "remover", id: pedacoSel.id })}>Tirar este trecho do vídeo</Button>}
            </>
          ) : (
            <>
              <p className="estudio-dica">Clique num trecho da faixa Vídeo para o zoom e a transição de entrada. A cor vale para o vídeo inteiro:</p>
              <AjustesDeCor imagem={preset.imagem as Record<string, unknown>} looksDaEquipe={looksDaEquipe} onSalvarLook={onSalvarLook}
                aplicar={(props) => estiloProjeto("imagem", props)} />
            </>
          )
        )}

        {aba === "audio" && (
          <>
            {selecao.tipo === "voz" && (() => {
              // som de um trecho da fala (05/10): volume e velocidade só dele
              const p = c.pedacos.find((x) => x.id === selecao.id);
              if (!p) return null;
              const cena = c.cenas.find((x) => x.id === p.cena)?.nome ?? p.id;
              const v = p.velocidade ?? 1;
              return (
                <div className="estudio-fundo">
                  <div className="estudio-opt"><span>Som do trecho</span><em>{cena} · {((p.ate - p.de) / v).toFixed(1)} s</em></div>
                  <Deslizante rotulo="Volume deste trecho" valor={Math.round((p.volume ?? 1) * 100)} min={0} max={200} passo={5} unidade="%"
                    onSoltar={(x) => fazer({ tipo: "volume", alvo: p.id, volume: x / 100 })} />
                  <Deslizante rotulo="Velocidade deste trecho" valor={v} min={0.5} max={2} passo={0.05} unidade="×"
                    onSoltar={(x) => fazer({ tipo: "velocidade", alvo: p.id, velocidade: x })} />
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" className="h-8" onClick={() => fazer({ tipo: "volume", alvo: p.id, volume: p.volume === 0 ? 1 : 0 })}>{p.volume === 0 ? "Devolver o som" : "Silenciar este trecho"}</Button>
                  </div>
                  <div className="estudio-sep" />
                </div>
              );
            })()}
            {(() => {
              // a fala inteira (05/10): antes não havia volume da voz no painel
              const vols = [...new Set(c.pedacos.map((x) => x.volume ?? 1))];
              return (
                <>
                  <div className="estudio-insp__grupo">Fala (faixa Voz)</div>
                  <Deslizante rotulo={vols.length > 1 ? "Volume da fala inteira (trechos com volumes diferentes)" : "Volume da fala inteira"} valor={Math.round((vols.length === 1 ? vols[0] : 1) * 100)} min={0} max={200} passo={5} unidade="%"
                    onSoltar={(x) => fazer({ tipo: "volume", alvo: "voz", volume: x / 100 })} />
                  {selecao.tipo !== "voz" && <p className="estudio-dica">Clique num trecho da faixa Voz para mudar o volume ou a velocidade só dele.</p>}
                  <div className="estudio-sep" />
                </>
              );
            })()}
            {selecao.tipo === "som" && (() => {
              // narração selecionada (04/10): volume, de onde a onde, tirar
              const so = c.sons.find((x) => x.id === selecao.id);
              if (!so) return null;
              const m = projeto.midias.find((x) => x.id === so.midia);
              // efeito sonoro (07/10): dá para trocar por outro da biblioteca, no mesmo lugar
              const efeito = m?.origem?.startsWith("som:") ? m.origem.slice(4) : null;
              return (
                <div className="estudio-fundo">
                  <div className="estudio-opt"><span>{efeito ? "Efeito sonoro" : "Narração"}</span><em>{efeito ? SONS_DE_EFEITO[efeito]?.nome ?? efeito : m?.nome ?? so.midia} · {(so.ate - so.de).toFixed(1)} s</em></div>
                  {efeito && onTrocarSom && (
                    <label className="estudio-opt estudio-opt--col"><span>Trocar por</span>
                      <Select value={efeito} onValueChange={(v) => v !== efeito && onTrocarSom(so.id, v)}>
                        <SelectTrigger className="h-9 text-sm" aria-label="Trocar o efeito sonoro"><SelectValue /></SelectTrigger>
                        <SelectContent className={`${ESCURO} max-h-80`}>{CATEGORIAS_DE_SOM.map((cg) => (
                          <SelectGroup key={cg.id}><SelectLabel>{cg.nome}</SelectLabel>
                            {Object.values(SONS_DE_EFEITO).filter((x) => x.categoria === cg.id).map((x) => <SelectItem key={x.id} value={x.id}>{x.nome} · <span className="text-muted-foreground">{x.descricao.split(":")[0]}</span></SelectItem>)}
                          </SelectGroup>))}</SelectContent>
                      </Select>
                    </label>
                  )}
                  <Deslizante rotulo={efeito ? "Volume do efeito" : "Volume da narração"} valor={Math.round(so.volume * 100)} min={0} max={200} passo={5} unidade="%" onSoltar={(v) => fazer({ tipo: "ajustar_som", id: so.id, volume: v / 100 })} />
                  <p className="estudio-dica">Arraste na faixa Narração para mudar onde ela entra; puxe as pontas para cortar.</p>
                  <Button variant="outline" size="sm" className="h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => fazer({ tipo: "remover", id: so.id })}>{efeito ? "Tirar este efeito" : "Tirar esta narração"}</Button>
                </div>
              );
            })()}
            {c.musica ? (() => {
              const mu = c.musica;
              const midiaDaMusica = projeto.midias.find((m) => m.id === mu.midia);
              const trocar = (x: Partial<typeof mu>) => fazer({ tipo: "musica", musica: { ...mu, ...x } });
              return (
                <>
                  <div className="estudio-opt"><span>Música</span><em>{midiaDaMusica?.nome ?? midiaDaMusica?.arquivo ?? mu.midia}</em></div>
                  <Deslizante rotulo="Volume da música" valor={Math.round(mu.volume * 100)} min={0} max={100} passo={1} unidade="%"
                    onSoltar={(v) => fazer({ tipo: "volume", alvo: "musica", volume: v / 100 })} />
                  {midiaDaMusica && midiaDaMusica.duracao > 2 && (
                    <Deslizante rotulo="Começar a música em" valor={Math.round(mu.de)} min={0} max={Math.max(1, Math.floor(midiaDaMusica.duracao - 1))} passo={1} unidade=" s"
                      onSoltar={(v) => trocar({ de: v })} />
                  )}
                  <Liga rotulo="Abaixar quando alguém fala" ligado={mu.abaixa_na_voz} onTrocar={() => trocar({ abaixa_na_voz: !mu.abaixa_na_voz })} />
                  <Button variant="outline" size="sm" className="h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => fazer({ tipo: "musica", musica: null })}>Tirar a música</Button>
                  <div className="estudio-sep" />
                </>
              );
            })() : <p className="estudio-dica">Sem música. Escolha uma em Trilhas, à esquerda.</p>}
            <Liga rotulo="Tirar ruído" ligado={preset.audio.reduzir_ruido} onTrocar={() => estiloProjeto("audio", { reduzir_ruido: !preset.audio.reduzir_ruido })} />
            {/* 16/10: "LUFS" era jargão; três escolhas (redes = -14, o padrão do Instagram e do YouTube) */}
            <div className="estudio-opt estudio-opt--col"><span>Volume do vídeo final</span>
              <div className="estudio-seg" role="radiogroup" aria-label="Volume do vídeo final">
                {([[-18, "Mais baixo"], [-14, "Redes (padrão)"], [-11, "Mais alto"]] as const).map(([lufs, nome]) => {
                  const atual = preset.audio.volume_alvo <= -16 ? -18 : preset.audio.volume_alvo >= -12 ? -11 : -14;
                  return <button key={lufs} type="button" role="radio" aria-checked={atual === lufs} className={atual === lufs ? "is-on" : ""} onClick={() => atual !== lufs && estiloProjeto("audio", { volume_alvo: lufs })}>{nome}</button>;
                })}
              </div>
            </div>
            <p className="estudio-dica">Com "Tirar ruído" ligado, a prévia já toca a voz limpa pela IA, a mesma do vídeo final (num vídeo recém-chegado, toca o som original até ela ficar pronta e troca sozinha). O volume na prévia é uma aproximação; no vídeo final sai no padrão de redes.</p>
          </>
        )}

        {aba === "efeito" && (
          apoioSel ? (
            <>
              <div className="estudio-opt"><span>Origem</span><em>{apoioSel.de.toFixed(1)}–{apoioSel.ate.toFixed(1)}s do original</em></div>
              {apoioSel.motivo && <div className="estudio-opt"><span>Por quê</span><em>{apoioSel.motivo}</em></div>}
              <p className="estudio-dica">Arraste a tela de apoio na linha do tempo para mudar onde ela entra.</p>
              <Button variant="outline" size="sm" className="mt-2 h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => fazer({ tipo: "remover", id: apoioSel.id })}>Tirar esta tela de apoio</Button>
            </>
          ) : efeitoSel ? (() => {
            const r = RECEITAS[efeitoSel.receita];
            const pe = parametrosEfetivos(efeitoSel.receita, efeitoSel.parametros);
            return (
              <>
                {r && <p className="estudio-dica">{r.descricao}</p>}
                {/* 16/10 (revisão de UI/UX): modelo e textos primeiro (o que mais se mexe); tempo e "atrás da pessoa" depois */}
                {efeitoSel.receita === "motion" && <CamposDaCena efeito={efeitoSel} projeto={projeto} fazer={fazer} onEnviar={onEnviarMidia} urlDaMidia={urlDaMidia} onSalvarModelo={onSalvarModelo} />}
                {/* 16/10: o "Atrás da pessoa" de cima já vale; o campo repetido da receita sai (eram dois botões para a mesma coisa) */}
                {efeitoSel.receita === "cena-pronta" && (
                  <EscolhaDaAnimacao key={`${efeitoSel.id}-escolha`} chave={ehDoCatalogo(pe.cena) ? String(pe.cena) : null}
                    onEscolher={(nova) => fazer({ tipo: "ajustar_efeito", id: efeitoSel.id, parametros: { cena: nova, props: "" } })} />
                )}
                {efeitoSel.receita === "cena-pronta" && ehDoCatalogo(pe.cena) && (
                  <CamposDaAnimacao key={`${efeitoSel.id}-${String(pe.cena)}`} chave={String(pe.cena)} props={propsDaCora(pe.props)}
                    onSalvar={(novo) => fazer({ tipo: "ajustar_efeito", id: efeitoSel.id, parametros: { props: JSON.stringify(novo) } })} />
                )}
                {r?.campos.filter((campo) => !(efeitoSel.receita === "cena-pronta" && ((ehDoCatalogo(pe.cena) && ["cena", "titulo", "barras", "pergunta", "plano", "passos", "resposta", "props"].includes(String(campo.chave)))
                  || (!ehDoCatalogo(pe.cena) && campo.chave === "props"))))
                  .filter((campo) => !(efeitoSel.receita === "palavra-gigante" && campo.chave === "velocidade")).filter((campo) => !(campo.chave === "atras_da_pessoa" && (podeIrAtras(efeitoSel.receita, efeitoSel.parametros as Record<string, unknown>) || efeitoSel.receita === "video"))).map((campo) => campo.tipo === "midias" ? (
                  <CampoDeCapas key={`${efeitoSel.id}-${campo.chave}`} campo={campo} valor={pe[campo.chave]} projeto={projeto} onEnviar={onEnviarMidia} urlDaMidia={urlDaMidia}
                    onSalvar={(v) => fazer({ tipo: "ajustar_efeito", id: efeitoSel.id, parametros: { [campo.chave]: v } })} />
                ) : campo.tipo === "midia" ? (
                  <CampoDeMidia key={`${efeitoSel.id}-${campo.chave}`} campo={campo} valor={pe[campo.chave]} projeto={projeto} onEnviar={onEnviarMidia} urlDaMidia={urlDaMidia}
                    onRemover={(id) => fazer({ tipo: "remover_midia", midia: id })}
                    onSalvar={(v) => fazer({ tipo: "ajustar_efeito", id: efeitoSel.id, parametros: { [campo.chave]: v } })} />
                ) : (
                  <CampoDoEfeito key={`${efeitoSel.id}-${campo.chave}`} campo={campo} valor={pe[campo.chave]}
                    onSalvar={(v) => fazer({ tipo: "ajustar_efeito", id: efeitoSel.id, parametros: { [campo.chave]: v } })} />
                ))}
                {/* 16/10 (pedido da equipe): velocidade da passagem, sem mexer na duração. 2× atravessa em metade do tempo,
                    3× num terço — uma passada só, rápida */}
                {efeitoSel.receita === "palavra-gigante" && (pe.movimento ?? "atravessa") === "atravessa" && (() => {
                  const bruto = Number(efeitoSel.parametros?.velocidade) || 1;
                  const OPC = [["", 1, "1×"], ["1.5", 1.5, "1,5×"], ["2", 2, "2×"], ["3", 3, "3×"]] as const;
                  const atual = OPC.reduce((m, o) => (Math.abs(o[1] - bruto) < Math.abs(m[1] - bruto) ? o : m));
                  const num = (x: number) => x.toFixed(1).replace(".", ",").replace(",0", "");
                  const passada = efeitoSel.duracao / atual[1];
                  return (
                    <div className="estudio-opt estudio-opt--col">
                      <span>Velocidade da passagem</span>
                      <div className="estudio-seg" role="radiogroup" aria-label="Velocidade da passagem da palavra">
                        {OPC.map(([v, , nome]) => (
                          <button key={nome} type="button" role="radio" aria-checked={atual[0] === v} className={atual[0] === v ? "is-on" : ""}
                            onClick={() => atual[0] !== v && fazer({ tipo: "ajustar_efeito", id: efeitoSel.id, parametros: { velocidade: v } })}>{nome}</button>
                        ))}
                      </div>
                      <p className="estudio-dica">
                        {atual[1] === 1 ? `A palavra atravessa a tela em ${num(passada)} s (a duração do efeito).`
                          : `A palavra atravessa em ${num(passada)} s, ${atual[1]}× mais rápido. A duração continua ${num(efeitoSel.duracao)} s; se quiser que o bloco acabe junto com a palavra, encurte-o.`}
                      </p>
                    </div>
                  );
                })()}
                {r && !r.inteira && (
                  <Deslizante rotulo="Duração" valor={efeitoSel.duracao} min={0.2} max={Math.max(15, Math.ceil(efeitoSel.duracao * 1.5))} passo={0.1} unidade=" s" livre={{ max: 600 }}
                    onSoltar={(v) => fazer({ tipo: "ajustar_efeito", id: efeitoSel.id, duracao: v })} />
                )}
                {/* 11/10: "Atrás da pessoa" logo abaixo da duração (antes ficava no fim do painel, fora da primeira dobra) */}
                {(podeIrAtras(efeitoSel.receita, efeitoSel.parametros as Record<string, unknown>) || efeitoSel.receita === "video") && (() => {
                  // o vídeo que está por baixo do efeito (onde ele começa)
                  const ini = linha.efeitos.find((x) => x.id === efeitoSel.id)?.inicio ?? 0;
                  const sob = linha.pedacos.find((x) => ini >= x.inicio && ini < x.fim) ?? linha.pedacos[0];
                  const atras = pe.atras_da_pessoa === true || pe.atras_da_pessoa === "sim";
                  return (
                    <>
                      <CampoDoEfeito key={`${efeitoSel.id}-atras`} campo={{ chave: "atras_da_pessoa", rotulo: "Atrás da pessoa", tipo: "sim_nao" }} valor={pe.atras_da_pessoa}
                        onSalvar={(v) => fazer({ tipo: "ajustar_efeito", id: efeitoSel.id, parametros: { atras_da_pessoa: v } })} />
                      {atras && <FundoDoVideo projeto={projeto} midia={sob?.midia} recortes={recortes} onTirar={onTirarFundo} />}
                    </>
                  );
                })()}
                {efeitoSel.receita === "video" && (pe.sem_fundo === true || pe.sem_fundo === "sim") && <FundoDoVideo projeto={projeto} midia={pe.midia} recortes={recortes} onTirar={onTirarFundo} />}
                {r?.janela && !r.outra && <p className="estudio-dica">Com o vídeo parado neste efeito, arraste a janela na prévia para mudar onde o vídeo fica.</p>}
                {r?.inteira ? <p className="estudio-dica">Vale o vídeo inteiro.</p> : <p className="estudio-dica">Arraste o efeito na faixa Efeitos para mudar onde ele entra; puxe as pontas para mudar o começo e a duração.</p>}
                <Button variant="outline" size="sm" className="mt-2 h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => fazer({ tipo: "remover", id: efeitoSel.id })}>Tirar este efeito</Button>
              </>
            );
          })() : <p className="estudio-dica">Escolha um efeito em Efeitos, à esquerda (clique põe na agulha), ou clique num efeito ou tela de apoio na linha do tempo para ajustar.</p>
        )}

        {aba === "projeto" && (
          <>
            <div className="estudio-opt"><span>Formato</span><em>{projeto.saida.largura}×{projeto.saida.altura} · {projeto.saida.fps} fps</em></div>
            <div className="estudio-opt"><span>Duração</span><em>{linha.duracao.toFixed(1)} s</em></div>
            <div className="estudio-opt"><span>Cenas</span><em>{c.cenas.length}</em></div>
            <div className="estudio-opt"><span>Estilo da legenda</span><em>{PRESETS[geral.preset]?.nome ?? geral.preset}</em></div>
            <div className="estudio-opt"><span>Telas de apoio</span><em>{c.apoios.length}</em></div>
            {/* ajustes do vídeo inteiro (04/10, como as "Edições globais" do CapCut): um toque, vale para tudo */}
            <div className="estudio-insp__grupo">Ajustes do vídeo inteiro</div>
            <Liga rotulo="Melhorar as cores" ligado={(preset.imagem as Record<string, unknown>).realce === true}
              onTrocar={() => estiloProjeto("imagem", { realce: (preset.imagem as Record<string, unknown>).realce !== true })} />
            {(() => {
              // enquadramento alternado (07/10): trecho sim, trecho não mais fechado; parece mais de uma câmera.
              // 09/10: estava na aba Áudio por engano; é imagem, fica nos ajustes do vídeo inteiro
              const alt = c.pedacos.filter((x) => x.enquadramento.alternado);
              const forca = alt.length ? Math.round((Math.max(...alt.map((x) => x.enquadramento.zoom)) - 1) * 100) : 0;
              return (
                <>
                  <Liga rotulo="Enquadramento alternado (parece outra câmera)" ligado={alt.length > 0}
                    onTrocar={() => fazer({ tipo: "alternar_enquadramento", forca: alt.length ? 0 : 0.2 })} />
                  {alt.length > 0 && (
                    <Deslizante rotulo="Quanto mais perto" valor={forca} min={8} max={40} passo={2} unidade="%"
                      onSoltar={(v) => fazer({ tipo: "alternar_enquadramento", forca: v / 100 })} />
                  )}
                </>
              );
            })()}
            <Liga rotulo="Volume igual entre os trechos" ligado={!!preset.audio.nivelar} onTrocar={() => estiloProjeto("audio", { nivelar: !preset.audio.nivelar })} />
            <Liga rotulo="Voz mais clara" ligado={!!preset.audio.voz_clara} onTrocar={() => estiloProjeto("audio", { voz_clara: !preset.audio.voz_clara })} />
            <Liga rotulo="Tirar ruído" ligado={preset.audio.reduzir_ruido} onTrocar={() => estiloProjeto("audio", { reduzir_ruido: !preset.audio.reduzir_ruido })} />
            <p className="estudio-dica">Valem na prévia e no vídeo final. Para ajustar cada coisa à mão, use as abas Vídeo e Áudio.</p>

            {/* capa (04/10): quadro da agulha ou imagem, com título; sai junto com a final */}
            <div className="estudio-insp__grupo">Capa</div>
            {(() => {
              const k = c.capa;
              const salvar = (mud: Partial<NonNullable<typeof k>>) => fazer({ tipo: "capa", capa: { no_inicio: false, ...(k ?? {}), ...mud } as NonNullable<typeof k> });
              const imagens = projeto.midias.filter((m) => m.tipo === "imagem");
              const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;
              return (
                <>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" className="h-8 flex-1 text-xs" onClick={() => salvar({ tempo: tempo === undefined ? undefined : relogioDaPrevia.agora(tempo), midia: undefined })} title="Usa como capa o quadro que está na prévia agora">
                      Usar o quadro da agulha
                    </Button>
                    {imagens.length > 0 && (
                      <Select value={k?.midia ?? ""} onValueChange={(v) => salvar({ midia: v, tempo: undefined })}>
                        <SelectTrigger className="h-8 w-[118px] text-xs" aria-label="Imagem da capa"><SelectValue placeholder="ou uma imagem" /></SelectTrigger>
                        <SelectContent className={ESCURO}>{imagens.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome ?? m.arquivo}</SelectItem>)}</SelectContent>
                      </Select>
                    )}
                  </div>
                  {k ? (
                    <>
                      <p className="estudio-dica">
                        {k.midia ? `Capa: imagem ${projeto.midias.find((m) => m.id === k.midia)?.nome ?? k.midia}` : <>Capa: quadro em <button className="estudio-link" style={{ textDecoration: "underline" }} onClick={() => onIrPara?.(k.tempo ?? 0)}>{mmss(k.tempo ?? 0)}</button> (sem legenda nem efeitos)</>}
                      </p>
                      <CampoDoEfeito key={`capa-t-${k.titulo ?? ""}`} campo={{ chave: "titulo", rotulo: "Título da capa", tipo: "texto" }} valor={k.titulo ?? ""} onSalvar={(v) => salvar({ titulo: String(v) })} />
                      <CampoDoEfeito key={`capa-d-${k.destaque ?? ""}`} campo={{ chave: "destaque", rotulo: "Linha em destaque", tipo: "texto" }} valor={k.destaque ?? ""} onSalvar={(v) => salvar({ destaque: String(v) })} />
                      <Liga rotulo="Pôr também no 1º quadro do vídeo" ligado={k.no_inicio} onTrocar={() => salvar({ no_inicio: !k.no_inicio })} />
                      <Button variant="outline" size="sm" className="h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => fazer({ tipo: "capa", capa: null })}>Tirar a capa</Button>
                    </>
                  ) : <p className="estudio-dica">Sem capa. Pare o vídeo no quadro que quer e toque em "Usar o quadro da agulha". A capa sai junto com o vídeo final.</p>}
                </>
              );
            })()}
            {/* 16/10 (revisão de UI/UX): o técnico da prévia vinha antes da capa; agora fica no fim, recolhido */}
            <details className="estudio-avancado">
              <summary>Avançado · prévia no computador</summary>
              <PreviaNoComputador videos={videosDaPrevia} />
            </details>
          </>
        )}
      </div>
      <div className="estudio-custo">✋ ajuste à mão · sem custo de IA</div>
    </div>
  );
}

function TextoDaPalavra({ texto, onSalvar }: { texto: string; onSalvar: (t: string) => void }) {
  const [v, setV] = useState(texto);
  const aoSumir = useGravaAoSumir();
  return (
    <label className="estudio-opt estudio-opt--col">
      <span>Texto na legenda (vazio esconde a palavra, o som continua)</span>
      <Input className="h-8 text-xs" value={v} onChange={(e) => { const t = e.target.value; setV(t); aoSumir.marcar(() => { if (t !== texto) onSalvar(t); }); }}
        onBlur={aoSumir.gravar} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
    </label>
  );
}
