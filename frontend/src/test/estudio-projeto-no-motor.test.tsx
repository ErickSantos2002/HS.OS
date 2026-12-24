/**
 * O salvar do editor de vídeo (#2801). Perder o que a pessoa fez é o defeito mais caro daqui: ninguém lembra os 40
 * ajustes que fez em meia hora. Cada teste é um jeito de isso acontecer: outra pessoa grava antes, a rede cai, a
 * resposta se perde, o link vence, a pessoa sai da tela.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProjetoNoMotor, type LinkDeEdicao } from "@/hooks/use-projeto-no-motor";
import { aplicar, type Operacao } from "@/lib/video/operacoes";
import type { Projeto } from "@/lib/video/projeto";
import { relogioDaPrevia } from "@/lib/video/relogio";
import { rockV2 } from "./video/fixtures/video-rock";

const BASE = "https://video.exemplo/a/1.e.x/um-video", NOVA = "https://video.exemplo/a/2.e.y/um-video";
const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });

let motor: { projeto: Projeto; gravacoes: number; vencido: boolean; fora: boolean; perderResposta: boolean; espera: Promise<void> | null };
const renomear = (nome: string): Operacao => ({ tipo: "renomear", nome });
const nomes = (p: Projeto) => p.historico.filter((h) => h.operacao === "renomear").map((h) => h.autor);
const daCora = (op: Operacao) => { motor.projeto = aplicar(motor.projeto, op, "cora").projeto; };

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  motor = { projeto: rockV2().p, gravacoes: 0, vencido: false, fora: false, perderResposta: false, espera: null };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (motor.fora) throw new TypeError("Failed to fetch");
    if (motor.vencido && url.startsWith(BASE)) return resposta(403, { ok: false, erro: "link vencido ou sem permissão" });
    if (init?.method !== "PUT") return resposta(200, motor.projeto);
    if (motor.espera) await motor.espera;
    const c = JSON.parse(String(init.body)) as { projeto: Projeto; base_passos: number };
    if (c.base_passos !== motor.projeto.historico.length) return resposta(409, { ok: false, projeto: motor.projeto });
    motor.projeto = c.projeto; motor.gravacoes++;
    if (motor.perderResposta) { motor.perderResposta = false; throw new TypeError("Failed to fetch"); }
    return resposta(200, { ok: true });
  }));
});
afterEach(() => { relogioDaPrevia.tocar(false); vi.useRealTimers(); vi.unstubAllGlobals(); });

const andar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
function abrir(renovar: () => Promise<LinkDeEdicao> = async () => ({ base: NOVA })) {
  return renderHook(() => useProjetoNoMotor({ base: BASE, inicial: rockV2().p, autor: "ana", quem: "id-ana", renovar }));
}

describe("gravar", () => {
  it("grava uma vez, 1,2 s depois da última mudança", async () => {
    const { result } = abrir();
    expect(result.current.estado).toBe("salvo");
    act(() => { result.current.ed.fazer(renomear("A")); });
    expect(result.current.estado).toBe("salvando");
    await andar(1000);
    act(() => { result.current.ed.fazer(renomear("B")); });
    await andar(1100);
    expect(motor.gravacoes).toBe(0);
    await andar(200);
    expect([motor.gravacoes, motor.projeto.nome, result.current.estado]).toEqual([1, "B", "salvo"]);
  });

  it("o que muda durante uma gravação vai na seguinte, nunca ao mesmo tempo", async () => {
    let soltar = () => {};
    motor.espera = new Promise((r) => { soltar = r; });
    const { result } = abrir();
    act(() => { result.current.ed.fazer(renomear("A")); });
    await andar(1300);
    act(() => { result.current.ed.fazer(renomear("B")); });
    await andar(1300);
    expect(vi.mocked(fetch).mock.calls.filter(([, i]) => i?.method === "PUT")).toHaveLength(1);
    motor.espera = null; soltar();
    await andar(10);
    expect([motor.projeto.nome, nomes(motor.projeto), result.current.estado]).toEqual(["B", ["ana", "ana"], "salvo"]);
  });

  it("outra pessoa gravou antes: ficam os dois, e a tela diz quem mexeu", async () => {
    const { result } = abrir();
    act(() => { result.current.ed.fazer(renomear("Da Ana")); });
    daCora({ tipo: "nota", ancora: motor.projeto.conteudo.pedacos[0].id, deslocamento: 1, texto: "gancho" });
    await andar(1300);
    expect(motor.projeto.historico.slice(-2).map((h) => h.autor)).toEqual(["cora", "ana"]);
    expect([motor.projeto.nome, result.current.estado]).toEqual(["Da Ana", "salvo"]);
    expect(result.current.aviso?.texto).toMatch(/^Cora: /);
  });

  it("ajuste que não cabe mais é dito, e o resto é gravado", async () => {
    const { result } = abrir();
    const alvo = motor.projeto.conteudo.pedacos[1].id;
    act(() => { result.current.ed.fazer({ tipo: "volume", alvo, volume: 0 }); result.current.ed.fazer(renomear("Fica")); });
    daCora({ tipo: "remover", id: alvo });
    await andar(1300);
    expect(motor.projeto.nome).toBe("Fica");
    expect(result.current.aviso?.texto).toMatch(/1 ajuste seu não coube/);
  });

  it("rede fora: avisa, guarda, e a tentativa seguinte leva tudo", async () => {
    motor.fora = true;
    const { result } = abrir();
    act(() => { result.current.ed.fazer(renomear("A")); });
    await andar(1300);
    expect(result.current.estado).toBe("falhou");
    act(() => { result.current.ed.fazer(renomear("B")); });
    motor.fora = false;
    let deu = false;
    await act(async () => { deu = await result.current.salvar(); });
    expect([deu, nomes(motor.projeto), result.current.estado]).toEqual([true, ["ana", "ana"], "salvo"]);
  });

  it("rede fora e a pessoa parou de mexer: tenta de novo sozinho", async () => {
    motor.fora = true;
    const { result } = abrir();
    act(() => { result.current.ed.fazer(renomear("A")); });
    await andar(1300);
    motor.fora = false;
    await andar(16_000);
    expect([motor.projeto.nome, result.current.estado]).toEqual(["A", "salvo"]);
  });

  it("gravou mas a resposta se perdeu: não grava os mesmos ajustes duas vezes", async () => {
    motor.perderResposta = true;
    const { result } = abrir();
    act(() => { result.current.ed.fazer(renomear("A")); });
    await andar(1300);
    act(() => { result.current.ed.fazer(renomear("B")); });
    await andar(1300);
    expect([nomes(motor.projeto), motor.projeto.nome, result.current.estado]).toEqual([["ana", "ana"], "B", "salvo"]);
  });
});

describe("link de edição vencido", () => {
  it("pede outro e grava, sem a pessoa perceber", async () => {
    motor.vencido = true;
    const renovar = vi.fn(async (): Promise<LinkDeEdicao> => ({ base: NOVA }));
    const { result } = abrir(renovar);
    act(() => { result.current.ed.fazer(renomear("A")); });
    await andar(1300);
    expect([motor.projeto.nome, result.current.estado, result.current.base]).toEqual(["A", "salvo", NOVA]);
    expect(renovar).toHaveBeenCalledTimes(1);
  });

  it("perdeu o acesso: para de tentar, diz, e os ajustes continuam na tela", async () => {
    motor.vencido = true;
    const renovar = vi.fn(async (): Promise<LinkDeEdicao> => ({ problema: "sem_acesso" }));
    const { result } = abrir(renovar);
    act(() => { result.current.ed.fazer(renomear("A")); });
    await andar(1300);
    expect([result.current.estado, result.current.ed.projeto.nome]).toEqual(["sem_acesso", "A"]);
    await andar(60_000);
    expect(renovar).toHaveBeenCalledTimes(1);
  });
});

describe("acompanhar", () => {
  it("o que a Cora faz aparece em até 4 s, menos durante o play; ao pausar, na hora", async () => {
    const mexeu = vi.fn();
    const { result } = renderHook(() => useProjetoNoMotor({ base: BASE, inicial: rockV2().p, autor: "ana", quem: "id-ana", renovar: async () => ({ base: NOVA }), aoMexerem: mexeu }));
    act(() => relogioDaPrevia.tocar(true));
    daCora(renomear("Da Cora"));
    await andar(9000);
    expect(result.current.ed.projeto.nome).not.toBe("Da Cora");
    act(() => relogioDaPrevia.tocar(false));
    await andar(10);
    expect(result.current.ed.projeto.nome).toBe("Da Cora");
    expect(mexeu).toHaveBeenCalledWith("cora");
    expect(motor.gravacoes).toBe(0);
  });

  it("desfazer o que outra pessoa fez pede confirmação", async () => {
    const { result } = abrir();
    daCora(renomear("Da Cora"));
    await andar(4100);
    act(() => result.current.ed.desfazer());
    expect([result.current.ed.projeto.nome, result.current.ed.avisoDoDesfazer?.autor]).toEqual(["Da Cora", "cora"]);
    act(() => result.current.ed.desfazer());
    expect(result.current.ed.projeto.nome).not.toBe("Da Cora");
  });
});

describe("sair", () => {
  it("sair da tela grava já; fechar a aba com mudança pergunta", async () => {
    const { result, unmount } = abrir();
    const fechar = () => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    expect(fechar()).toBe(false);
    act(() => { result.current.ed.fazer(renomear("A")); });
    expect(fechar()).toBe(true);
    unmount();
    await andar(10);
    expect(motor.projeto.nome).toBe("A");
  });
});

describe("motor fora na hora de sair", () => {
  const sairSemMotor = async (sai = vi.fn()) => {
    const x = renderHook(() => useProjetoNoMotor({ base: BASE, inicial: rockV2().p, autor: "ana", quem: "id-ana", renovar: async () => ({ base: NOVA }), aoSairSemGravar: sai }));
    motor.fora = true;
    act(() => { x.result.current.ed.fazer(renomear("A")); });
    x.unmount();
    await andar(10);
    motor.fora = false;
    return sai;
  };

  it("os ajustes ficam no navegador, voltam na próxima abertura e são gravados", async () => {
    expect(await sairSemMotor()).toHaveBeenCalledWith(true);
    expect(motor.projeto.nome).not.toBe("A");
    const { result } = abrir();
    expect([result.current.ed.projeto.nome, result.current.aviso?.texto]).toEqual(["A", "Recuperei 1 ajuste seu que não tinha sido gravado."]);
    expect(localStorage.length).toBe(1); // até o motor confirmar
    await andar(1300);
    expect([motor.projeto.nome, localStorage.length]).toEqual(["A", 0]);
  });

  it("outra pessoa no mesmo computador não recebe os ajustes", async () => {
    await sairSemMotor();
    const { result } = renderHook(() => useProjetoNoMotor({ base: BASE, inicial: rockV2().p, autor: "bia", quem: "id-bia", renovar: async () => ({ base: NOVA }) }));
    expect(result.current.ed.projeto.nome).not.toBe("A");
  });

  it("o que chegou ao motor sem a resposta voltar não é refeito", async () => {
    const um = abrir();
    motor.perderResposta = true;
    act(() => { um.result.current.ed.fazer(renomear("A")); });
    await andar(1300);
    const guardado = { ...localStorage };
    motor.fora = true; um.unmount(); await andar(10); motor.fora = false;
    expect(Object.keys(guardado)).toHaveLength(1);
    const dois = renderHook(() => useProjetoNoMotor({ base: BASE, inicial: motor.projeto, autor: "ana", quem: "id-ana", renovar: async () => ({ base: NOVA }) }));
    await andar(1300);
    expect([nomes(motor.projeto), dois.result.current.estado]).toEqual([["ana"], "salvo"]);
  });
});

it("motor que não responde: desiste em 30 s, avisa e grava quando ele volta", async () => {
  const normal = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn((_: string, init?: RequestInit) => new Promise((_ok, nao) => init?.signal?.addEventListener("abort", () => nao(new Error("abort"))))));
  const { result } = abrir();
  act(() => { result.current.ed.fazer(renomear("A")); });
  await andar(1300);
  expect(result.current.estado).toBe("salvando");
  await andar(30_000);
  expect(result.current.estado).toBe("falhou");
  vi.stubGlobal("fetch", normal);
  await andar(46_000);
  expect([motor.projeto.nome, result.current.estado]).toEqual(["A", "salvo"]);
});

it("a mesma pessoa em duas telas, no mesmo milésimo: os dois ajustes ficam", async () => {
  const { result } = abrir();
  act(() => { result.current.ed.fazer(renomear("A")); });
  motor.projeto = aplicar(motor.projeto, renomear("B"), "ana").projeto; // relógio parado: mesmo passo, autor e instante
  await andar(1300);
  expect([nomes(motor.projeto), motor.projeto.nome]).toEqual([["ana", "ana"], "A"]);
});

it("o marcado acompanha o item quando o id muda: Delete não apaga o da outra pessoa", async () => {
  const nota = (texto: string): Operacao => ({ tipo: "nota", ancora: rockV2().p.conteudo.pedacos[0].id, deslocamento: 1, texto });
  const { result } = abrir();
  let meu = "";
  act(() => { meu = result.current.ed.fazer(nota("minha")) ?? ""; });
  expect(meu).toBeTruthy();
  act(() => result.current.ed.setSelecao({ tipo: "nota", id: meu }));
  daCora(nota("da Cora"));
  await andar(1300);
  const s = result.current.ed.selecao, notas = result.current.ed.projeto.conteudo.notas;
  expect(notas.find((n) => n.id === meu)?.texto).toBe("da Cora");
  expect(s.tipo === "nota" && notas.find((n) => n.id === s.id)?.texto).toBe("minha");
});

it("resposta velha de uma ação não volta o projeto para trás", async () => {
  const velho = motor.projeto, { result } = abrir();
  act(() => { result.current.ed.fazer(renomear("A")); });
  await andar(1300);
  act(() => result.current.receberVersao(velho));
  expect([result.current.ed.projeto.nome, result.current.salvos]).toEqual(["A", motor.projeto.historico.length]);
});
