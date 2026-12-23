/**
 * Vídeo novo pela tela do HS.Estúdio (#2801). O que custaria: a Cora ser avisada
 * de um vídeo que ainda não chegou; tentar de novo criar outro projeto e reenviar
 * tudo; e a pessoa perder o que digitou porque o Estúdio recusou.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ErroApi } from "@/lib/api";
import { JanelaNovoVideo } from "@/components/estudio/JanelaNovoVideo";
import { cancelarEnvio, faltaDoEnvio, lerLinks, recusaDoArquivo } from "@/lib/video/novo-video";

const m = vi.hoisted(() => ({ passos: [] as string[], api: vi.fn(), enviar: vi.fn(), gravar: vi.fn(), mandar: vi.fn() }));
vi.mock("@/lib/api", async (o) => ({ ...(await o<typeof import("@/lib/api")>()), api: m.api, lerUsuarioDoToken: () => "ana" }));
vi.mock("@/lib/video/envio", () => ({ enviarArquivo: m.enviar }));
vi.mock("@/lib/chat-persistence", () => ({ appendToConversations: m.gravar }));
vi.mock("@/lib/chat-sender", () => ({ sendMessageInBackground: m.mandar }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const BASE = "https://video.exemplo/a/9999999999.e.abc/capacete-abc123";
const arquivo = (nome = "bruto.mp4") => new File(["12345"], nome, { type: "video/mp4" });
let iniciar: { status: number; erro?: string };
const campo = (nome: RegExp) => screen.getByLabelText(nome) as HTMLInputElement;
const preencher = (arquivos = [arquivo()]) => {
  fireEvent.change(campo(/^Nome/), { target: { value: "Capacete" } });
  fireEvent.change(campo(/O que você quer/), { target: { value: "40 segundos" } });
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: arquivos } });
};
const enviar = () => fireEvent.click(screen.getByRole("button", { name: "Enviar para a Cora" }));

beforeEach(() => {
  m.passos.length = 0; iniciar = { status: 200 };
  m.api.mockReset().mockImplementation(async (c: string, o?: { method?: string }) => { m.passos.push(`${o?.method} ${c}`); return { projeto: "capacete-abc123", base: BASE }; });
  m.enviar.mockReset().mockImplementation(async (url: string) => { m.passos.push(`envio ${url.split("nome=")[1]}`); return { ok: true }; });
  m.gravar.mockReset().mockImplementation(async (_u, _a, msg) => { m.passos.push("recado"); return msg; });
  m.mandar.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => { m.passos.push(url.replace(BASE, "")); return { ok: iniciar.status < 300, status: iniciar.status, json: async () => ({ erro: iniciar.erro }) }; }));
  render(<JanelaNovoVideo aberta aoFechar={() => {}} pasta={{ id: "p1", nome: "EPIs" }} />);
});
afterEach(() => { act(() => { cancelarEnvio(); }); cleanup(); vi.unstubAllGlobals(); });

describe("novo vídeo", () => {
  it("cria, envia, começa a análise e só então fala com a Cora", async () => {
    preencher([arquivo("a.mp4"), arquivo("b.mp4")]);
    enviar();
    await waitFor(() => expect(m.mandar).toHaveBeenCalledTimes(1));
    expect(m.passos).toEqual(["POST /estudio/projetos", "envio a.mp4", "envio b.mp4", "/iniciar", "recado"]);
    expect(m.api.mock.calls[0][1].body).toEqual({ nome: "Capacete", bytes: 10, pasta_id: "p1" });
    const [agente, historico] = m.mandar.mock.calls[0];
    expect(agente).toBe("cora");
    expect(historico[0].content).toContain("capacete-abc123");
    expect(historico[0].content).toContain("40 segundos");
  });

  it("recusado na criação: volta ao formulário com tudo o que foi digitado", async () => {
    m.api.mockRejectedValue(new ErroApi(409, "Sem espaço no Estúdio agora."));
    preencher(); enviar();
    expect(await screen.findByText(/Sem espaço no Estúdio agora/)).toBeTruthy();
    expect(campo(/^Nome/).value).toBe("Capacete");
    expect(campo(/O que você quer/).value).toBe("40 segundos");
    expect(screen.getByText(/bruto\.mp4/)).toBeTruthy();
    expect(m.gravar).not.toHaveBeenCalled();
  });

  it("caiu no meio: tentar de novo segue no mesmo projeto, do arquivo que faltava", async () => {
    m.enviar.mockImplementationOnce(async () => { m.passos.push("envio 1"); }).mockImplementationOnce(async (_u, _f, _a, o) => { o.aoConfirmar(3); throw Error("a conexão caiu"); });
    preencher([arquivo("a.mp4"), arquivo("b.mp4")]);
    enviar();
    expect(await screen.findByText(/a conexão caiu/)).toBeTruthy();
    expect(m.gravar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(m.mandar).toHaveBeenCalledTimes(1));
    expect(m.passos).toEqual(["POST /estudio/projetos", "envio 1", "envio b.mp4", "/iniciar", "recado"]);
    expect(m.enviar.mock.calls[2][3].inicio).toBe(3);
  });

  it("a análise que já tinha começado (409) não é erro; outra recusa é, e a Cora não é avisada", async () => {
    iniciar = { status: 400, erro: "envie pelo menos um vídeo" };
    preencher(); enviar();
    expect(await screen.findByText(/envie pelo menos um vídeo/)).toBeTruthy();
    expect(m.gravar).not.toHaveBeenCalled();
    iniciar = { status: 409 };
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(m.mandar).toHaveBeenCalledTimes(1));
    expect(m.enviar).toHaveBeenCalledTimes(1);
  });

  it("cancelar para o envio, apaga o rascunho e devolve o que foi digitado", async () => {
    let sinal: AbortSignal | undefined;
    m.enviar.mockImplementation((_u, _f, _a, o) => { sinal = o.sinal; return new Promise(() => {}); });
    preencher(); enviar();
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar envio" }));
    expect(sinal?.aborted).toBe(true);
    expect(m.passos).toContain("DELETE /estudio/projetos/capacete-abc123?so_rascunho=true");
    expect(campo(/^Nome/).value).toBe("Capacete");
  });

  it("não envia sem nome nem sem vídeo, e diz por que um arquivo não serve", () => {
    const botao = () => screen.getByRole("button", { name: "Enviar para a Cora" }) as HTMLButtonElement;
    expect(botao().disabled).toBe(true);
    preencher([arquivo("planilha.xlsx")]);
    expect(botao().disabled).toBe(true);
    expect(screen.getByText(/planilha\.xlsx não é vídeo/)).toBeTruthy();
    fireEvent.change(campo(/links do Drive/), { target: { value: "https://drive.google.com/x" } });
    expect(botao().disabled).toBe(false);
  });
});

it("links, limites e tempo que falta", () => {
  expect(lerLinks("oi https://a.com/1\nhttp://b.com ftp://c")).toEqual(["https://a.com/1", "http://b.com"]);
  expect(recusaDoArquivo({ name: "a.MOV", size: 9 * 1024 ** 3 })).toContain("8 GB");
  expect(recusaDoArquivo({ name: "a.MOV", size: 5 })).toBeNull();
  const e = { etapa: "enviando", desde: 0, enviado: 25, total: 100 } as Parameters<typeof faltaDoEnvio>[0];
  expect(faltaDoEnvio(e, 10_000)).toBe(30);
  expect(faltaDoEnvio(e, 1_000)).toBeNull();
});
