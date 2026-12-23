/** Lista de vídeos do HS.Estúdio (#2801, do pacote do dn.os): pasta, dono e arquivado vêm no próprio projeto. */
import { describe, expect, it } from "vitest";
import { acima, comSubpastas, contar, diasParaSair, emArvore, falarDias, filtrar, podeMoverPara, preparar, rotuloDeQuemVe, type Pasta, type ProjetoDoServico } from "@/lib/estudio-projetos";

const AGORA = Date.parse("2026-10-02T20:00:00Z");
const p = (id: string, x: Partial<ProjetoDoServico> = {}): ProjetoDoServico => ({
  projeto: id, nome: id, duracao: 10, cenas: 3, atualizado: "2026-10-02T19:00:00Z", autores: ["cora"], ultimo: null,
  tem_videos: true, final: false, capa: null, dono_id: "rod", dono: "Rodrigo", pasta_id: null, arquivado: false, ...x,
});

describe("área de projetos do HS.Estúdio", () => {
  const lista = preparar([
    p("reel-1", { pasta_id: "reels" }), p("reel-2", { pasta_id: "reels", atualizado: "2026-09-01T00:00:00Z" }),
    p("edicao-1", { nome: "Edição 1", tem_videos: false }), p("velho", { etapa: "final", arquivado: true }),
  ]);
  it("a etapa que falta sai do que o projeto tem; a que veio do motor vale", () => {
    expect(lista.map((x) => x.etapaFinal)).toEqual(["montagem", "montagem", "videos_apagados", "final"]);
  });
  it("filtra por visão, pasta e busca (sem ligar para acento); arquivado só em Arquivados", () => {
    const ids = (tipo: "todos" | "recentes" | "sem_pasta" | "arquivados", busca = "") => filtrar(lista, { tipo }, busca, AGORA).map((x) => x.projeto);
    expect(ids("todos")).toEqual(["reel-1", "reel-2", "edicao-1"]);
    expect(ids("recentes")).toEqual(["reel-1", "edicao-1"]);
    expect(ids("sem_pasta")).toEqual(["edicao-1"]);
    expect(ids("arquivados")).toEqual(["velho"]);
    expect(ids("todos", "edicao")).toEqual(["edicao-1"]);
    expect(filtrar(lista, { tipo: "pasta", id: "reels" }, "", AGORA)).toHaveLength(2);
    expect(contar(lista, AGORA)).toEqual({ todos: 3, recentes: 2, sem_pasta: 1, arquivados: 1, porPasta: { reels: 2 } });
  });
  it("a capa não troca de endereço a cada busca, só quando o arquivo muda", () => {
    const capa = (chave: string, arq: string) => preparar([p("c", { capa: `https://v/a/9999999999.l.${chave}/c/saidas/${arq}` })])[0].capa;
    const primeira = capa("um", "a.mp4");
    expect(capa("dois", "a.mp4")).toBe(primeira);
    expect(capa("tres", "b.mp4")).toContain("b.mp4");
  });
  it("avisa os originais que saem em até 3 dias", () => {
    const dias = (atualizado: string, x = {}) => diasParaSair(preparar([p("a", { atualizado, ...x })])[0], 14, AGORA);
    expect(dias("2026-09-21T20:00:00Z")).toBe(3);
    expect(dias("2026-09-22T20:00:00Z")).toBeNull();
    expect(dias("2026-09-01T00:00:00Z")).toBe(0);
    expect(dias("2026-09-01T00:00:00Z", { tem_videos: false })).toBeNull();
    expect([0, 1, 3].map(falarDias)).toEqual(["hoje", "em 1 dia", "em 3 dias"]);
  });
});

describe("quem vê a pasta", () => {
  const pessoas = [{ id: "rod", nome: "Rodrigo Nascimento" }, { id: "dali", nome: "Dalianne" }, { id: "kaw", nome: "Kaw" }];
  const base = { id: "p", nome: "Anúncios", cor: null, ordem: 0, criado_por: "rod" };
  it("pasta antiga, sem o campo, é da equipe", () => {
    expect(rotuloDeQuemVe(base, pessoas, "dali")).toBe("Todos do Estúdio");
  });
  it("só eu: para o dono é 'Só você', para os outros mostra o dono", () => {
    expect(rotuloDeQuemVe({ ...base, visibilidade: "so_eu" }, pessoas, "rod")).toBe("Só você");
    expect(rotuloDeQuemVe({ ...base, visibilidade: "so_eu" }, pessoas, "dali")).toBe("Só Rodrigo");
  });
  it("algumas pessoas conta quem foi marcado, sem contar o dono", () => {
    expect(rotuloDeQuemVe({ ...base, visibilidade: "pessoas", pessoas: ["dali", "rod"] }, pessoas, "rod")).toBe("Você + 1 pessoa");
    expect(rotuloDeQuemVe({ ...base, visibilidade: "pessoas", pessoas: ["dali", "kaw"] }, pessoas, "dali")).toBe("Rodrigo + 2 pessoas");
    expect(rotuloDeQuemVe({ ...base, visibilidade: "pessoas", pessoas: [] }, pessoas, "rod")).toBe("Só você");
  });
});

describe("subpastas", () => {
  const P = (id: string, pai: string | null = null, extra: Partial<Pasta> = {}): Pasta => ({ id, nome: id, cor: null, ordem: 0, pai_id: pai, ...extra });
  // anuncios › cliente › marco ; organico
  const pastas = [P("anuncios"), P("cliente", "anuncios"), P("marco", "cliente"), P("organico")];
  it("a árvore sai na ordem, com o nível, e a fechada esconde as de dentro", () => {
    expect(emArvore(pastas).map((x) => `${x.pasta.id}:${x.nivel}`)).toEqual(["anuncios:1", "cliente:2", "marco:3", "organico:1"]);
    expect(emArvore(pastas, new Set(["cliente"])).map((x) => x.pasta.id)).toEqual(["anuncios", "cliente", "organico"]);
  });
  it("acima e comSubpastas", () => {
    expect(acima(pastas, "marco").map((x) => x.id)).toEqual(["cliente", "anuncios"]);
    expect([...comSubpastas(pastas, "anuncios")].sort()).toEqual(["anuncios", "cliente", "marco"]);
  });
  it("não deixa passar de 3 níveis nem pôr a pasta dentro de uma subpasta dela", () => {
    expect(podeMoverPara(pastas, "organico", "cliente")).toBe(true); // vira nível 3
    expect(podeMoverPara(pastas, "organico", "marco")).toBe(false); // seria nível 4
    expect(podeMoverPara(pastas, "cliente", "organico")).toBe(true); // cliente leva marco junto: organico › cliente › marco = 3
    expect(podeMoverPara(pastas, "anuncios", "organico")).toBe(false); // levaria 3 níveis para baixo de organico → 4
    expect(podeMoverPara(pastas, "anuncios", "marco")).toBe(false); // ciclo
    expect(podeMoverPara(pastas, "marco", null)).toBe(true);
  });
  it("a pasta aberta mostra os vídeos das subpastas e o número soma", () => {
    const lista = preparar([p("v1", { pasta_id: "anuncios" }), p("v2", { pasta_id: "marco" }), p("v3", { pasta_id: "organico" })]);
    const visao = { tipo: "pasta" as const, id: "anuncios" };
    expect(filtrar(lista, visao, "", Date.now(), comSubpastas(pastas, "anuncios")).map((p) => p.projeto).sort()).toEqual(["v1", "v2"]);
    const c = contar(lista, Date.now(), pastas);
    expect(c.porPasta.anuncios).toBe(2);
    expect(c.porPasta.cliente).toBe(1);
  });
  it("subpasta da equipe dentro de uma pasta fechada mostra o quem vê da de cima", () => {
    const comFechada = [P("priv", null, { visibilidade: "so_eu", criado_por: "rod" }), P("sub", "priv", { criado_por: "rod" })];
    expect(rotuloDeQuemVe(comFechada[1], [], "rod", comFechada)).toBe("Só você");
  });
});
