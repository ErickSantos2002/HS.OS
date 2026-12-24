/* Estado do editor de vídeo (02/10): o projeto, o que está
   selecionado e o instante. Toda mudança passa por aplicar() — as mesmas
   operações que a Cora usa — e vira passo no histórico com o autor. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { aplicar, aplicarVarias, filaDeRefazer, type Operacao } from "@/lib/video/operacoes";

export const LIMITE_DE_DESFAZER = 10;
import { reaplicar, type Pendente, type Reaplicado } from "@/lib/video/reaplicar";
import type { AjustesGuardados } from "@/lib/estudio-ajustes-guardados";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import type { Projeto } from "@/lib/video/projeto";

export type Selecao =
  | { tipo: "pedaco" | "apoio" | "efeito" | "nota" | "som"; id: string }
  | { tipo: "voz"; id: string } // o som de um pedaço na faixa Voz (05/10): volume e velocidade daquele trecho
  | { tipo: "musica" }
  | { tipo: "legenda"; pedaco: string; de_midia: number; mais?: { pedaco: string; de_midia: number }[] } // mais: blocos a mais (shift/⌘ + clique, 11/10)
  | { tipo: "projeto" };

// com o resumo: a mesma pessoa em duas telas faz dois ajustes no mesmo milésimo, e um passava pelo outro e sumia
const chaveDoPasso = (h: { id: string; autor: string; quando: string; resumo: string }) => `${h.id}|${h.autor}|${h.quando}|${h.resumo}`;
/** O que estava marcado muda de id junto com o item: sem isto, Delete apagava o item de outra pessoa que ficou com o id antigo. */
function trocarSelecao(s: Selecao, trocados: Reaplicado["trocados"]): Selecao {
  const id = (x: string) => (trocados.has(x) ? trocados.get(x)! : x);
  if ("id" in s) { const novo = id(s.id); return novo === s.id ? s : novo ? { ...s, id: novo } : { tipo: "projeto" }; }
  if (s.tipo !== "legenda" || ![s, ...(s.mais ?? [])].some((x) => trocados.has(x.pedaco))) return s;
  const pedaco = id(s.pedaco);
  return pedaco ? { ...s, pedaco, ...(s.mais ? { mais: s.mais.map((x) => ({ ...x, pedaco: id(x.pedaco) })).filter((x) => x.pedaco) } : {}) } : { tipo: "projeto" };
}

export function useProjetoDeVideo(inicial: Projeto, autor: string) {
  const [projeto, setProjetoDoEstado] = useState(inicial);
  // a versão mais nova, já na hora (06/10): uma operação feita depois de um await (logo enviado, item da
  // Biblioteca da marca) usava o projeto de antes do envio — a mídia nova não existia e a versão velha
  // chegou a ser salva por cima, apagando o logo
  const vivo = useRef(inicial);
  const setProjeto = useCallback((p: Projeto) => { vivo.current = p; setProjetoDoEstado(p); }, []);
  const [selecao, setSelecao] = useState<Selecao>({ tipo: "projeto" });
  const [erro, setErro] = useState<string | null>(null);
  const linha = useMemo(() => linhaDoTempo(projeto), [projeto]);
  // item selecionado que deixou de existir (tirado pelo painel, criação desfeita, mudança da Cora): a seleção some
  // junto. Antes as alças dele ficavam na prévia e puxá-las não fazia nada (auditoria 10/10).
  useEffect(() => {
    const existe = selecao.tipo === "legenda" ? linha.pedacos.some((x) => x.id === selecao.pedaco)
      : selecao.tipo === "pedaco" || selecao.tipo === "voz" ? linha.pedacos.some((x) => x.id === selecao.id)
      : selecao.tipo === "apoio" ? linha.apoios.some((x) => x.id === selecao.id)
      : selecao.tipo === "efeito" ? linha.efeitos.some((x) => x.id === selecao.id)
      : selecao.tipo === "som" ? linha.sons.some((x) => x.id === selecao.id)
      : selecao.tipo === "nota" ? projeto.conteudo.notas.some((x) => x.id === selecao.id)
      : true;
    if (!existe) setSelecao({ tipo: "projeto" });
  }, [linha, projeto, selecao]);
  // o que a pessoa fez desde o último salvamento (para refazer por cima de uma versão nova)
  const pendentes = useRef<Pendente[]>([]);

  /** Aplica uma operação; devolve o id criado (se houver) ou null se recusada. */
  const fazer = useCallback((op: Operacao): string | null | undefined => {
    try {
      const r = aplicar(vivo.current, op, autor);
      pendentes.current.push({ op, passo: r.passo.id, ...(r.criado ? { criado: r.criado } : {}) });
      setProjeto(r.projeto);
      setErro(null);
      return r.criado;
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [autor, setProjeto]);

  /** Várias operações de uma vez (ex.: "aplicar em todos"): cada uma vira um passo. */
  const fazerVarias = useCallback((ops: Operacao[]) => {
    if (!ops.length) return;
    try {
      const r = aplicarVarias(vivo.current, ops, autor);
      r.forEach((x, i) => pendentes.current.push({ op: ops[i], passo: x.passo.id, ...(x.criado ? { criado: x.criado } : {}) }));
      setProjeto(r[r.length - 1].projeto);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }, [autor, setProjeto]);

  // desfazer/refazer de teclado: o último passo ainda valendo / o último "desfazer"
  // até 10 passos para trás (06/10, pedido da equipe); o Histórico do rodapé continua desfazendo qualquer passo
  const fila = filaDeRefazer(projeto.historico);
  const ultimoValendo = fila.length >= LIMITE_DE_DESFAZER ? undefined : [...projeto.historico].reverse().find((h) => !h.desfeito && h.operacao !== "desfazer");
  // refazer: volta um passo por vez, na ordem inversa dos "desfazer" (uma mudança nova encerra a fila)
  const ultimoDesfazer = fila.at(-1);
  // passo de outra pessoa (a Cora, outro agente): o 1º ⌘Z só avisa; o 2º desfaz (06/10: ⌘Z seguido apagou o
  // trabalho da Cora sem ninguém perceber)
  const [avisoEm, setAvisoEm] = useState<string | null>(null);
  const desfazer = useCallback(() => {
    if (!ultimoValendo) return;
    if (ultimoValendo.autor !== autor && avisoEm !== ultimoValendo.id) { setAvisoEm(ultimoValendo.id); return; }
    setAvisoEm(null);
    fazer({ tipo: "desfazer", passo: ultimoValendo.id });
  }, [ultimoValendo, fazer, autor, avisoEm]);
  const avisoDoDesfazer = ultimoValendo && avisoEm === ultimoValendo.id ? ultimoValendo : null;
  const refazer = useCallback(() => { if (ultimoDesfazer) fazer({ tipo: "desfazer", passo: ultimoDesfazer.id }); }, [ultimoDesfazer, fazer]);

  /** O serviço guardou até aqui: nada pendente. */
  const confirmar = useCallback((salvoAte: number) => {
    pendentes.current = pendentes.current.filter((p) => Number(p.passo.slice(1)) > salvoAte);
  }, []);
  /** Versão nova do serviço: os ajustes ainda não salvos são refeitos por cima dela. Devolve o que não coube. */
  const receber = useCallback((remoto: Projeto) => {
    // #2801: gravou e a resposta se perdeu na rede. O passo já está na versão nova; refazê-lo gravaria duas vezes
    const chegou = new Set(remoto.historico.map(chaveDoPasso));
    const feitos = new Set(vivo.current.historico.filter((h) => chegou.has(chaveDoPasso(h))).map((h) => h.id));
    const r = reaplicar(remoto, pendentes.current.filter((p) => !feitos.has(p.passo)), autor);
    pendentes.current = r.pendentes;
    setProjeto(r.projeto);
    if (r.trocados.size) setSelecao((s) => trocarSelecao(s, r.trocados));
    return { projeto: r.projeto, perdidas: r.perdidas };
  }, [autor, setProjeto]);
  /** O que falta gravar, para guardar no navegador. */
  const pendencias = useCallback((): AjustesGuardados => {
    const passos = new Set(pendentes.current.map((p) => p.passo));
    return { pendentes: pendentes.current, feitos: vivo.current.historico.filter((h) => passos.has(h.id)).map(chaveDoPasso) };
  }, []);
  /** Ajustes guardados de outra vez, refeitos por cima da versão aberta. */
  const recuperar = useCallback((g: AjustesGuardados) => {
    const chegou = new Set(vivo.current.historico.map(chaveDoPasso)), feitos = new Set(g.feitos.filter((k) => chegou.has(k)).map((k) => k.split("|")[0]));
    const r = reaplicar(vivo.current, g.pendentes.filter((p) => !feitos.has(p.passo)), autor);
    pendentes.current = [...pendentes.current, ...r.pendentes];
    setProjeto(r.projeto);
    return { voltaram: r.pendentes.length, perdidas: r.perdidas.length };
  }, [autor, setProjeto]);

  return { projeto, setProjeto, confirmar, receber, pendencias, recuperar, temPendentes: () => pendentes.current.length > 0, linha, selecao, setSelecao, fazer, fazerVarias, erro, setErro, desfazer, refazer,
    podeDesfazer: !!ultimoValendo, podeRefazer: !!ultimoDesfazer, avisoDoDesfazer, esquecerAviso: () => setAvisoEm(null) };
}
