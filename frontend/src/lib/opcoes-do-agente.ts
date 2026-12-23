/**
 * Pergunta do agente com botões de resposta — item 2.6 do cartão 2880 (PK-31,
 * cartão 2823). Spec 2026-12-08-opcoes-do-agente.
 *
 * O agente escreve um bloco ```opcoes com {"pergunta","opcoes":[...]}; a bolha
 * desenha os botões e o toque envia a opção como a próxima mensagem da pessoa
 * — igual a ela ter digitado. O PK-31 previa uma ferramenta MCP; o bloco faz o
 * mesmo sem mexer na VPS e vale para todo agente.
 */
import { useEffect, useRef } from "react";

export const LINGUAGENS_DE_OPCOES = new Set(["opcoes", "opções", "options", "botoes", "botões"]);
export const EVENTO_RESPONDER_OPCAO = "hsos:responder-opcao";
export const MAX_OPCOES = 6;

export interface OpcoesDoAgente {
  pergunta?: string;
  opcoes: string[];
}

/** Tolerante: JSON com `opcoes`/`options`, ou uma opção por linha ("- A"). */
export function lerOpcoes(texto: string): OpcoesDoAgente | null {
  const t = texto.trim();
  if (t.startsWith("{")) {
    try {
      const j = JSON.parse(t) as Record<string, unknown>;
      const lista = (j.opcoes ?? j.options ?? j.botoes) as unknown;
      const opcoes = Array.isArray(lista)
        ? lista.map((o) => (typeof o === "string" ? o : (o as { rotulo?: string; label?: string })?.rotulo ?? (o as { label?: string })?.label ?? ""))
            .map((o) => String(o).trim()).filter(Boolean).slice(0, MAX_OPCOES)
        : [];
      const pergunta = typeof (j.pergunta ?? j.question) === "string" ? String(j.pergunta ?? j.question).trim() : undefined;
      return opcoes.length ? { pergunta: pergunta || undefined, opcoes } : null;
    } catch { return null; }
  }
  const opcoes = t.split("\n").map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim()).filter(Boolean).slice(0, MAX_OPCOES);
  return opcoes.length ? { opcoes } : null;
}

/** `false` = ninguém enviou: o agente ainda trabalha, ou a tela não é a da conversa. */
export function responderOpcao(texto: string): boolean {
  return !window.dispatchEvent(new CustomEvent<string>(EVENTO_RESPONDER_OPCAO, { detail: texto, cancelable: true }));
}

export const EVENTO_PREENCHER_RESPOSTA = "hsos:preencher-resposta";

/** Põe o começo da resposta no campo de digitação; quem envia é a pessoa. */
export function preencherResposta(texto: string) {
  window.dispatchEvent(new CustomEvent<string>(EVENTO_PREENCHER_RESPOSTA, { detail: texto }));
}

export function usePreencherResposta(preencher: (texto: string) => void) {
  const ref = useRef(preencher);
  ref.current = preencher;
  useEffect(() => {
    const ouvir = (e: Event) => ref.current((e as CustomEvent<string>).detail);
    window.addEventListener(EVENTO_PREENCHER_RESPOSTA, ouvir);
    return () => window.removeEventListener(EVENTO_PREENCHER_RESPOSTA, ouvir);
  }, []);
}

/**
 * Quem está com a conversa aberta envia a opção tocada. `pode` falso (agente
 * ainda trabalhando, ou tela de canal) ignora: enviar no meio do turno
 * interromperia o agente.
 */
export function useRespostaPorOpcao(enviar: (texto: string) => void, pode: boolean) {
  const ref = useRef({ enviar, pode });
  ref.current = { enviar, pode };
  useEffect(() => {
    const ouvir = (e: Event) => {
      const texto = (e as CustomEvent<string>).detail;
      if (!ref.current.pode || !texto) return;
      e.preventDefault(); // diz a quem tocou que a resposta foi
      ref.current.enviar(texto);
    };
    window.addEventListener(EVENTO_RESPONDER_OPCAO, ouvir);
    return () => window.removeEventListener(EVENTO_RESPONDER_OPCAO, ouvir);
  }, []);
}
