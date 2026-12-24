/**
 * O projeto aberto no editor e a cópia dele no motor de vídeo (#2801): grava sozinho, recebe o que os outros fazem e
 * não perde o que a pessoa fez. No original isto mora dentro da página; veio para cá para poder ser testado.
 *
 * O link do motor é uma chave de escrita que vence em 7 dias. Quando ele responde 403, `renovar` pede outra à API,
 * que confere de novo se a pessoa vê o vídeo.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useProjetoDeVideo } from "@/hooks/use-projeto-de-video";
import { esquecerAjustes, guardarAjustes, pegarAjustes } from "@/lib/estudio-ajustes-guardados";
import { nomeDoAutor } from "@/lib/estudio-autor";
import type { EtapaDoProjeto } from "@/lib/video/etapas";
import { lerProjeto, type Projeto } from "@/lib/video/projeto";
import { relogioDaPrevia } from "@/lib/video/relogio";

export type LinkDeEdicao = { base: string } | { problema: "sem_acesso" | "sumiu" | "fora" };
export type EstadoDoSalvar = "salvo" | "salvando" | "falhou" | "sem_acesso";
export interface AvisoDoEditor { texto: string }
export type RespostaDoMotor = { ok?: boolean; erro?: string; aviso?: string; projeto?: unknown; midia?: { id?: string } } & Record<string, unknown>;

const ESPERA_MS = 1200, OLHAR_MS = 4000, DE_NOVO_MS = 15_000, AVISO_MS = 6000, LIMITE_MS = 30_000;
const json = (method: string, corpo: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });

export function useProjetoNoMotor({ base: inicialDaBase, inicial, autor, quem, renovar, aoMexerem, aoSairSemGravar }: {
  /** `quem`: id da pessoa, dono dos ajustes guardados neste navegador. `aoSairSemGravar`: saiu e o motor não gravou. */
  base: string; inicial: Projeto; autor: string; quem: string; aoSairSemGravar?: (guardou: boolean) => void; renovar: () => Promise<LinkDeEdicao>; aoMexerem?: (autor: string) => void;
}) {
  const ed = useProjetoDeVideo(inicial, autor);
  const { projeto } = ed;
  const [base, setBase] = useState(inicialDaBase);
  const [salvos, setSalvos] = useState(inicial.historico.length); // passos que o motor já tem
  const [problema, setProblema] = useState<"falhou" | "sem_acesso" | null>(null);
  const [etapa, setEtapa] = useState<EtapaDoProjeto | undefined>(inicial.etapa);
  const [aviso, setAviso] = useState<AvisoDoEditor | null>(null);
  const mudou = projeto.historico.length !== salvos;

  // o salvamento roda fora do desenho: lê sempre a versão mais nova por aqui
  const vivo = useRef({ projeto, salvos, base: inicialDaBase, fechado: false });
  vivo.current.projeto = projeto; vivo.current.salvos = salvos;
  const fora = useRef({ renovar, aoMexerem, aoSairSemGravar, ed }); fora.current = { renovar, aoMexerem, aoSairSemGravar, ed };
  const salvando = useRef<Promise<boolean> | null>(null);
  const renovando = useRef<Promise<LinkDeEdicao> | null>(null);

  useEffect(() => {
    if (!aviso) return;
    const id = window.setTimeout(() => setAviso((a) => (a === aviso ? null : a)), AVISO_MS);
    return () => window.clearTimeout(id);
  }, [aviso]);

  /** Fala com o motor. Link vencido: pede outro uma vez e repete. `null` = sem resposta. */
  const pedir = useCallback(async (caminho: string, init?: RequestInit): Promise<Response | null> => {
    // motor que aceita a conexão e não responde: sem limite, a tela ficava em "Salvando…" e nada mais era gravado
    const ir = async () => {
      const limite = new AbortController(), id = caminho === "projeto.json" ? window.setTimeout(() => limite.abort(), LIMITE_MS) : undefined;
      try { return await fetch(`${vivo.current.base}/${caminho}`, { cache: "no-store", signal: limite.signal, ...init }); }
      catch { return null; }
      finally { window.clearTimeout(id); }
    };
    if (vivo.current.fechado) return null;
    const usada = vivo.current.base, r = await ir();
    if (r?.status !== 403) return r;
    if (vivo.current.base === usada) {
      renovando.current ??= fora.current.renovar().finally(() => { renovando.current = null; });
      const novo = await renovando.current;
      if (!("base" in novo)) {
        if (novo.problema === "fora") return null;
        vivo.current.fechado = true; setProblema("sem_acesso");
        return r;
      }
      vivo.current.base = novo.base; setBase(novo.base);
    }
    return ir();
  }, []);

  /** Versão nova do motor: o que a pessoa fez e ainda não foi gravado é refeito por cima dela. */
  const receberVersao = useCallback((novo: Projeto) => {
    const ultimo = novo.historico[novo.historico.length - 1];
    const r = fora.current.ed.receber(novo);
    vivo.current.projeto = r.projeto; vivo.current.salvos = novo.historico.length;
    setSalvos(novo.historico.length);
    if (r.perdidas.length) {
      const n = r.perdidas.length, quem = ultimo ? nomeDoAutor(ultimo.autor) : "Alguém";
      setAviso({ texto: `${quem} mexeu no mesmo trecho: ${n === 1 ? "1 ajuste seu não coube" : `${n} ajustes seus não couberam`} na versão nova (${r.perdidas[0].erro}).` });
    } else if (ultimo && ultimo.autor !== autor) setAviso({ texto: `${nomeDoAutor(ultimo.autor)}: ${ultimo.resumo}` });
    if (ultimo && ultimo.autor !== autor) fora.current.aoMexerem?.(ultimo.autor);
  }, [autor]);

  const salvarAgora = useCallback(async (): Promise<boolean> => {
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const { projeto: p, salvos: ate } = vivo.current;
      if (p.historico.length === ate) { esquecerAjustes(p.id, quem); setProblema((x) => (x === "falhou" ? null : x)); return true; }
      const r = await pedir("projeto.json", json("PUT", { projeto: p, base_passos: ate }));
      const j = (await r?.json().catch(() => null)) as RespostaDoMotor | null | undefined;
      if (r?.status === 409 && j?.projeto) {
        try { receberVersao(lerProjeto(j.projeto)); } catch { break; }
        continue;
      }
      if (!r?.ok || !j?.ok) break;
      vivo.current.salvos = p.historico.length;
      setSalvos(p.historico.length);
      fora.current.ed.confirmar(p.historico.length);
    }
    // guarda já, e não ao sair: a aba pode fechar ou travar antes
    if (!vivo.current.fechado) guardarAjustes(vivo.current.projeto.id, quem, fora.current.ed.pendencias());
    setProblema((x) => x ?? "falhou");
    return false;
  }, [pedir, receberVersao, quem]);

  // ajustes da última vez que o motor não gravou
  useEffect(() => {
    const g = pegarAjustes(vivo.current.projeto.id, quem);
    if (!g) return;
    const { voltaram, perdidas } = fora.current.ed.recuperar(g);
    // continuam guardados até o motor confirmar: fechar a aba agora não pode perdê-los
    if (voltaram) guardarAjustes(vivo.current.projeto.id, quem, fora.current.ed.pendencias());
    if (voltaram || perdidas) setAviso({ texto: `Recuperei ${voltaram === 1 ? "1 ajuste seu que não tinha sido gravado" : `${voltaram} ajustes seus que não tinham sido gravados`}.${perdidas ? ` ${perdidas === 1 ? "1 não coube" : `${perdidas} não couberam`} na versão de agora.` : ""}` });
  }, [quem]);

  /** Resposta de ação ou envio: se um salvamento passou na frente, ela é velha e apagaria da tela o último ajuste. */
  const receberResposta = useCallback((novo: Projeto) => { if (novo.historico.length >= vivo.current.salvos) receberVersao(novo); }, [receberVersao]);

  /** Um salvamento por vez; quem chama durante um espera por ele e grava o que sobrou. */
  const salvar = useCallback((): Promise<boolean> => {
    const vez = (salvando.current ?? Promise.resolve(true)).then(salvarAgora);
    salvando.current = vez;
    void vez.finally(() => { if (salvando.current === vez) salvando.current = null; });
    return vez;
  }, [salvarAgora]);

  useEffect(() => {
    if (!mudou) return;
    const id = window.setTimeout(() => void salvar(), ESPERA_MS);
    return () => window.clearTimeout(id);
  }, [mudou, projeto.historico.length, salvar]);
  // falhou e a pessoa parou de mexer: sem isto só gravaria no próximo ajuste
  useEffect(() => {
    if (problema !== "falhou") return;
    const id = window.setInterval(() => void salvar(), DE_NOVO_MS);
    return () => window.clearInterval(id);
  }, [problema, salvar]);

  // o que a Cora ou outra pessoa faz aparece aqui em segundos
  useEffect(() => {
    let parado = false;
    const pode = () => !parado && !salvando.current;
    const olhar = async () => {
      // tocando, não busca: versão nova no meio do play trocava a linha embaixo do vídeo
      if (!pode() || document.visibilityState !== "visible" || relogioDaPrevia.tocando) return;
      const r = await pedir("projeto.json");
      const j = r?.ok ? ((await r.json().catch(() => null)) as Projeto | null) : null;
      if (parado || !j) return;
      // a etapa muda sem passo novo
      if (j.etapa) setEtapa((e) => (JSON.stringify(e) === JSON.stringify(j.etapa) ? e : j.etapa));
      if (!pode() || relogioDaPrevia.tocando || !j.historico || j.historico.length <= vivo.current.salvos) return;
      try { receberVersao(lerProjeto(j)); } catch { /* versão que não lê: espera a próxima */ }
    };
    const id = window.setInterval(() => void olhar(), OLHAR_MS);
    const sairDoPlay = relogioDaPrevia.ouvirPlay((sim) => { if (!sim) window.setTimeout(() => void olhar(), 0); });
    return () => { parado = true; window.clearInterval(id); sairDoPlay(); };
  }, [pedir, receberVersao]);

  // saiu do editor com mudança na espera: grava já. Fechou a aba: tenta (keepalive só leva projeto pequeno) e pergunta
  useEffect(() => {
    const pendente = () => vivo.current.projeto.historico.length !== vivo.current.salvos;
    const aoEsconder = (e: PageTransitionEvent) => {
      if (e.persisted || !pendente() || salvando.current) return;
      const init = json("PUT", { projeto: vivo.current.projeto, base_passos: vivo.current.salvos });
      if (String(init.body).length < 60_000) void fetch(`${vivo.current.base}/projeto.json`, { ...init, keepalive: true }).catch(() => {});
    };
    const perguntar = (e: BeforeUnloadEvent) => { if (pendente()) e.preventDefault(); };
    window.addEventListener("pagehide", aoEsconder);
    window.addEventListener("beforeunload", perguntar);
    return () => {
      window.removeEventListener("pagehide", aoEsconder);
      window.removeEventListener("beforeunload", perguntar);
      if (pendente()) void salvar().then((gravou) => { if (!gravou && !vivo.current.fechado) fora.current.aoSairSemGravar?.(guardarAjustes(vivo.current.projeto.id, quem, fora.current.ed.pendencias())); });
    };
  }, [salvar, quem]);

  /** Ação que o motor faz no projeto (som, música, estilo…): grava antes e recebe a versão que ele devolve. */
  const acionar = useCallback(async (rota: string, corpo: Record<string, unknown>): Promise<RespostaDoMotor> => {
    if (!(await salvar())) return { ok: false, erro: "seus ajustes ainda não foram salvos" };
    const r = await pedir(rota, json("POST", { ...corpo, autor }));
    const j = ((await r?.json().catch(() => null)) as RespostaDoMotor | null | undefined) ?? { ok: false, erro: "a máquina de vídeo não respondeu" };
    if (j.ok && j.projeto) try { receberResposta(lerProjeto(j.projeto)); } catch { /* a próxima olhada traz */ }
    if (j.ok && j.aviso) setAviso({ texto: j.aviso });
    return j;
  }, [autor, pedir, receberResposta, salvar]);

  const estado: EstadoDoSalvar = problema ?? (mudou ? "salvando" : "salvo");
  return { ed, base, estado, salvos, etapa, aviso, setAviso, salvar, pedir, acionar, receberVersao: receberResposta };
}
