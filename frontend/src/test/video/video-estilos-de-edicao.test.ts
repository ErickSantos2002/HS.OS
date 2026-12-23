import { describe, expect, it } from "vitest";
import { aplicar } from "@/lib/video/operacoes";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { ESTILOS_DE_EDICAO, chamadaDeComente, efeitosDoEstilo, frasesCromadas, problemasDosEstilosDeEdicao, termoDaCena, tituloDaCapa } from "@/lib/video/estilos-de-edicao";
import { AGORA, rockV2 } from "./fixtures/video-rock";

describe("estilos de edição", () => {
  it("tudo que os estilos citam existe", () => {
    expect(problemasDosEstilosDeEdicao()).toEqual([]);
  });

  it("Agressivo: zooms alternados, nunca mais perto que 2,5 s, legenda e barra trocadas, num passo só", () => {
    const { p } = rockV2();
    const r = aplicar(p, { tipo: "estilo_de_edicao", estilo: "agressivo" }, "rodrigo", AGORA);
    const c = r.projeto.conteudo;
    const zooms = linhaDoTempo(r.projeto).efeitos.filter((x) => x.parametros?.do_estilo === "agressivo");
    expect(zooms.length).toBeGreaterThan(5);
    expect(new Set(zooms.map((x) => x.receita))).toEqual(new Set(["zoom-seco", "zoom-impacto"]));
    for (let i = 1; i < zooms.length; i++) expect(zooms[i].inicio - zooms[i - 1].inicio).toBeGreaterThanOrEqual(2.5 - 1e-6);
    expect(c.estilo.preset).toBe("alto-impacto");
    expect(c.estilo.mudancas.some((m) => m.alcance.tipo === "projeto" && m.propriedades.legenda)).toBe(false);
    expect(c.estilo.edicao).toBe("agressivo");
    expect(c.efeitos.some((x) => x.receita === "progresso")).toBe(true);
    expect(r.projeto.historico.length).toBe(p.historico.length + 1);
    // o Rock não tinha palavra-chave: o estilo marcou uma por bloco
    expect(linhaDoTempo(r.projeto).legenda.filter((w) => w.destaque).length).toBeGreaterThan(5);
    // desfazer volta tudo
    const d = aplicar(r.projeto, { tipo: "desfazer", passo: r.passo.id }, "rodrigo", AGORA);
    expect(d.projeto.conteudo.efeitos).toEqual(p.conteudo.efeitos);
    expect(d.projeto.conteudo.correcoes).toEqual(p.conteudo.correcoes);
    expect(d.projeto.conteudo.estilo).toEqual(p.conteudo.estilo);
  });

  it("Aula: um título de tópico por cena com o nome dela; trocar de estilo tira o que o anterior pôs", () => {
    const { p } = rockV2();
    const a = aplicar(p, { tipo: "estilo_de_edicao", estilo: "aula" }, "cora", AGORA).projeto;
    const topicos = a.conteudo.efeitos.filter((x) => x.parametros?.modelo === "topico");
    expect(topicos.length).toBeGreaterThan(2);
    expect(JSON.stringify(topicos[0].parametros)).toContain("APRESENTA O ROCK"); // a 1ª cena (gancho) fica sem título
    expect(tituloDaCapa("copy_CA4D8C54-F303-4CE7", [{ nome: "Gancho: obsessão no problema" }])).toBe("OBSESSÃO NO PROBLEMA");
    expect(tituloDaCapa("As lições da Tay", [])).toBe("As lições da Tay");
    expect(termoDaCena("Gancho: obsessão no problema errado de novo")).toBe("OBSESSÃO NO PROBLEMA ERRADO");
    expect(termoDaCena("Da produtividade individual ao organograma IA")).toBe("DA PRODUTIVIDADE INDIVIDUAL");
    expect(JSON.stringify(topicos)).not.toContain("CONVITE");
    const d = aplicar(a, { tipo: "estilo_de_edicao", estilo: "documentario" }, "cora", AGORA).projeto;
    expect(d.conteudo.efeitos.some((x) => x.parametros?.modelo === "topico")).toBe(false);
    expect(d.conteudo.efeitos.filter((x) => x.parametros?.modelo === "episodio")).toHaveLength(1);
    expect(d.conteudo.efeitos.some((x) => x.receita.startsWith("zoom"))).toBe(false);
    const livre = aplicar(d, { tipo: "estilo_de_edicao", estilo: "livre" }, "cora", AGORA).projeto;
    expect(livre.conteudo.efeitos.some((x) => x.parametros?.do_estilo)).toBe(false);
    expect(livre.conteudo.estilo.edicao).toBeUndefined();
  });

  it("efeitos que a pessoa pôs à mão ficam quando o estilo muda", () => {
    const { p } = rockV2();
    const ped = p.conteudo.pedacos[0].id;
    const m = aplicar(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 2, receita: "cta" }, "rodrigo", AGORA).projeto;
    const a = aplicar(m, { tipo: "estilo_de_edicao", estilo: "agressivo" }, "cora", AGORA).projeto;
    const b = aplicar(a, { tipo: "estilo_de_edicao", estilo: "aula" }, "cora", AGORA).projeto;
    expect(b.conteudo.efeitos.filter((x) => x.receita === "cta")).toHaveLength(1);
  });

  it("zoom não cai em cima de um título entrando", () => {
    const { p } = rockV2();
    const l = linhaDoTempo(p);
    const e = { ...ESTILOS_DE_EDICAO.aula, zoom: { ...ESTILOS_DE_EDICAO.aula.zoom!, a_cada: 1 } };
    const x = efeitosDoEstilo(e, l, "");
    const titulos = x.filter((y) => y.receita === "motion");
    for (const z of x.filter((y) => y.receita !== "motion")) for (const t of titulos) expect(z.t >= t.t - 0.3 && z.t < t.t + t.duracao).toBe(false);
  });

  it("Viral: abertura cromada atrás da cabeça, enquadramento alternado, legenda Limpa, sem zoom; desfazer volta tudo", () => {
    const { p } = rockV2();
    const r = aplicar(p, { tipo: "estilo_de_edicao", estilo: "viral" }, "cora", AGORA);
    const c = r.projeto.conteudo;
    expect(c.estilo.edicao).toBe("viral");
    expect(c.estilo.preset).toBe("limpa");
    expect(c.pedacos.filter((x) => x.enquadramento.alternado).length).toBeGreaterThan(0);
    const ab = c.efeitos.filter((x) => x.parametros?.modelo === "cromada");
    expect(ab).toHaveLength(1);
    expect(ab[0].parametros?.atras_da_pessoa).toBe("sim");
    expect(ab[0].parametros?.som).toBe("nenhum");
    expect(c.efeitos.some((x) => x.receita.startsWith("zoom"))).toBe(false);
    expect(c.efeitos.some((x) => x.receita === "progresso")).toBe(false);
    const d = aplicar(r.projeto, { tipo: "desfazer", passo: r.passo.id }, "cora", AGORA).projeto;
    expect(d.conteudo).toEqual(p.conteudo);
    // trocar para outro estilo tira a abertura e o enquadramento alternado
    const a = aplicar(r.projeto, { tipo: "estilo_de_edicao", estilo: "aula" }, "cora", AGORA).projeto;
    expect(a.conteudo.efeitos.some((x) => x.parametros?.modelo === "cromada")).toBe(false);
    expect(a.conteudo.pedacos.some((x) => x.enquadramento.alternado)).toBe(false);
  });

  it("frases da abertura cromada e a palavra do Comente saem do vídeo", () => {
    expect(frasesCromadas("Os 3 erros da IA")).toBe("OS 3 | ERROS DA | IA");
    expect(frasesCromadas("Editado")).toBe("EDITADO");
    const linha = (falas: string[]) => ({ duracao: 30, legenda: falas.map((texto, i) => ({ texto, inicio: 20 + i * 0.4 })) }) as never;
    expect(chamadaDeComente(linha(["então", "comente", "aí", "GUIA,", "que", "eu", "mando"]))).toEqual({ palavra: "GUIA", t: 20.4 });
    expect(chamadaDeComente(linha(["deixa", "nos", "comentários", "o", "que", "achou"]))).toBeNull();
    expect(chamadaDeComente(linha(["segue", "o", "perfil"]))).toBeNull();
  });
});
