import { describe, expect, it } from "vitest";
import { linhaDoTempo } from "@/lib/video/linha-do-tempo";
import { aplicar } from "@/lib/video/operacoes";
import { conferenciaAutomatica, efeitosComTextoPadrao, efeitosForaDoRoteiro, recursoDoRoteiro, segundosDoRoteiro, validarRoteiro } from "@/lib/video/roteiro-visual";
import { lerCartaoDoEstudio } from "@/lib/estudio-cartao";
import { AGORA, rockV2 } from "./fixtures/video-rock";

describe("roteiro visual da etapa 2", () => {
  it("item completo vira momento com a fala daquele tempo e o texto do cartão antigo", () => {
    const { p } = rockV2();
    const l = linhaDoTempo(p);
    const { itens, erros } = validarRoteiro([{ funcao: "dado", recurso: "cromada", visual: "87% | FRACASSAM", de: 0.5 }, { funcao: "Virada", recurso: "zoom-seco", de: "0:04" }], l);
    expect(erros).toEqual([]);
    expect(itens[0]).toMatchObject({ n: 1, funcao: "dado", recurso: "motion", modelo: "cromada", recurso_nome: "Abertura cromada", visual: "87% | FRACASSAM", de: 0.5 });
    expect(itens[0].texto).toBe('Dado · Abertura cromada · "87% | FRACASSAM"');
    expect(itens[0].fala.length).toBeGreaterThan(0);
    expect(itens[1]).toMatchObject({ recurso: "zoom-seco", visual: "", de: 4 }); // recurso sem texto
  });

  it("recusa sem função, recurso inexistente, sem texto, texto padrão, texto longo e tempo fora", () => {
    const { p } = rockV2();
    const l = linhaDoTempo(p);
    const casos: [Record<string, unknown>, RegExp][] = [
      [{ recurso: "cromada", visual: "x", de: 1 }, /funcao/],
      [{ funcao: "dado", recurso: "foguete-3d", visual: "x", de: 1 }, /recurso/],
      [{ funcao: "dado", recurso: "palavra-gigante", de: 1 }, /visual/],
      [{ funcao: "gancho", recurso: "cromada", visual: "ANTES / DE ENTRAR | 100% | DETECTOR / CONFERIDO", de: 1 }, /exemplo do modelo/],
      [{ funcao: "tese", recurso: "frase", visual: "uma frase visual muito longa que na verdade é a fala inteira dele", de: 1 }, /longo/],
      [{ funcao: "dado", recurso: "numero", visual: "50%", de: 9999 }, /"de"/],
    ];
    for (const [item, re] of casos) expect(validarRoteiro([item], l).erros.join(" ")).toMatch(re);
    expect(validarRoteiro([], l).erros.join(" ")).toMatch(/roteiro visual/);
  });

  it("texto que repete a legenda é recusado", () => {
    const { p } = rockV2();
    const l = linhaDoTempo(p);
    const quatro = l.legenda.slice(5, 9).map((w) => w.texto).join(" ");
    expect(validarRoteiro([{ funcao: "tese", recurso: "frase", visual: quatro, de: 2 }], l).erros.join(" ")).toMatch(/repete a legenda/);
  });

  it("acha efeito com texto de exemplo e efeito do agente fora do roteiro", () => {
    const { p } = rockV2();
    const ped = p.conteudo.pedacos[0].id;
    let x = aplicar(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 2, receita: "motion", parametros: { modelo: "frase" } }, "cora", AGORA).projeto;
    x = aplicar(x, { tipo: "efeito", ancora: ped, deslocamento: 3, duracao: 2, receita: "palavra-gigante", parametros: { titulo: "PROCESSO", destaque: "-" } }, "cora", AGORA).projeto;
    x = aplicar(x, { tipo: "efeito", ancora: ped, deslocamento: 5, duracao: 1, receita: "flash" }, "rodrigo", AGORA).projeto;
    const l = linhaDoTempo(x);
    const padrao = efeitosComTextoPadrao(l);
    expect(padrao).toHaveLength(1);
    expect(padrao[0]).toMatch(/Frase por cima.*Isso muda tudo/);
    // roteiro só com a palavra gigante: a cena "frase" da Cora fica fora; o flash é da pessoa e não conta
    expect(efeitosForaDoRoteiro(l, [{ recurso: "palavra-gigante" }], "cora")).toEqual([expect.stringMatching(/^Frase por cima/)]);
  });

  it("tempos e recursos aceitam os jeitos comuns de escrever", () => {
    expect(segundosDoRoteiro("0:12")).toBe(12);
    expect(segundosDoRoteiro("1:05–1:09")).toBe(65);
    expect(segundosDoRoteiro("12,5")).toBe(12.5);
    expect(recursoDoRoteiro("motion:conversa")?.modelo).toBe("conversa");
    expect(recursoDoRoteiro("Palavra-Gigante")?.id).toBe("palavra-gigante");
  });

  it("o cartão lê o momento estruturado", () => {
    const c = lerCartaoDoEstudio(JSON.stringify({ tipo: "proposta", projeto: "x", nome: "X", presets: [], etapa: 2, aprovadas: [1],
      itens: [{ n: 1, funcao: "dado", funcao_nome: "Dado", recurso: "motion", recurso_nome: "Número", visual: "87%", de: 12, fala: "oitenta e sete", texto: 'Dado · Número · "87%"', onde: "0:12" }] }));
    expect(c && c.tipo === "proposta" ? c.itens[0] : null).toMatchObject({ n: 1, funcao: "Dado", recurso: "Número", visual: "87%", de: 12 });
  });

  it("conferência: um quadro no meio de cada efeito e os avisos que dá para medir", () => {
    const { p } = rockV2();
    const ped = p.conteudo.pedacos[0].id;
    let x = aplicar(p, { tipo: "efeito", ancora: ped, deslocamento: 1, duracao: 2, receita: "palavra-gigante", parametros: { titulo: "PROCESSO", destaque: "-" } }, "cora", AGORA).projeto;
    x = aplicar(x, { tipo: "efeito", ancora: ped, deslocamento: 4, duracao: 0.8, receita: "palavra-gigante", parametros: { titulo: "RISCO", destaque: "-" } }, "cora", AGORA).projeto;
    const l = linhaDoTempo(x);
    const c = conferenciaAutomatica(l, null, { itens: [{ recurso: "palavra-gigante" }], autor: "cora" });
    expect(c.quadros).toHaveLength(2);
    expect(c.quadros[0]).toMatchObject({ t: 2, efeito: expect.stringMatching(/^Palavra gigante/) });
    const tudo = c.avisos.join(" | ");
    expect(tudo).toMatch(/dois iguais seguidos/);
    expect(tudo).toMatch(/curto demais para ler: Palavra gigante/);
    if (l.duracao >= 20) expect(tudo).toMatch(/sem nenhum efeito/);
    // amostra de 0 a 3 s: só o primeiro efeito entra
    expect(conferenciaAutomatica(l, { de: 0, ate: 3 }, null).quadros).toHaveLength(1);
  });

  it("conferência: música alta, regra da casa e longe dos vídeos aprovados de quem pediu (16–17/10)", () => {
    const { p } = rockV2();
    const l = { ...linhaDoTempo(p), duracao: 80 };
    const ref = { de: "dali", quantas: 1, efeitos_por_minuto: [3, 3] as [number, number], atras_por_minuto: [1.5, 1.5] as [number, number], cortes_por_minuto: [14, 14] as [number, number], musica: [0.05, 0.05] as [number, number],
      atual: { efeitos_por_minuto: 3.2, atras_por_minuto: 0, cortes_por_minuto: 13, musica: 0.15 } };
    const tudo = conferenciaAutomatica(l, null, null, { musica: 0.15, temFala: true, gosto: { musica_max: 0.05 }, referencias: ref }).avisos.join(" | ");
    expect(tudo).toMatch(/música em 15% com fala \(a regra da casa é 5%\)/);
    expect(tudo).toMatch(/momentos atrás da pessoa por minuto: 0,0, abaixo dos vídeos aprovados de dali/);
    expect(tudo).not.toMatch(/efeitos por minuto/); // 3,2 está perto de 3
    // amostra (janela) não compara ritmo: é curta demais
    expect(conferenciaAutomatica(l, { de: 0, ate: 8 }, null, { referencias: ref }).avisos.join(" ")).not.toMatch(/aprovados/);
  });

  it("o cartão da amostra traz o que foi conferido", () => {
    const c = lerCartaoDoEstudio(JSON.stringify({ tipo: "amostra", projeto: "x", nome: "X", url: "https://e.ai/a.mp4", conferido: ["textos trocados", "nada cobre o rosto"] }));
    expect(c && c.tipo === "amostra" ? c.conferido : null).toEqual(["textos trocados", "nada cobre o rosto"]);
  });
});

describe("conferência de cena animada longa (29/10)", () => {
  const codigo = `mov.golpe(el,palco,t,0.4);mov.mergulho(document.getElementById("a"),palco,t,4.2,0.6);mov.mergulho(b,palco,t,9.5,0.7,{cor:"#3D61FF"});`;
  const linha = (dur: number) => ({ efeitos: [{ id: "e1", receita: "motion", inicio: 0, fim: dur, parametros: { modelo: "livre", nome_modelo: "Milhares de tarefas", codigo } }], pedacos: [], duracao: dur }) as unknown as Parameters<typeof conferenciaAutomatica>[0];

  it("um quadro por segundo, logo depois de cada golpe e mergulho, e o último", () => {
    const q = conferenciaAutomatica(linha(15), null, null).quadros;
    const ts = q.map((x) => x.t);
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
    expect(q.length).toBeGreaterThanOrEqual(15);
    expect(q.length).toBeLessThanOrEqual(24);
    expect(ts).toEqual(expect.arrayContaining([0.48, 4.88, 10.28, 14.95]));
    expect(q.find((x) => x.t === 4.88)).toMatchObject({ rotulo: expect.stringMatching(/troca$/), efeito: expect.stringMatching(/mergulho/) });
    expect(q.find((x) => x.t === 14.95)?.rotulo).toMatch(/fim$/);
    for (let i = 1; i < ts.length; i++) expect(ts[i] - ts[i - 1]).toBeGreaterThanOrEqual(0.3);
    expect(q.every((x) => x.rotulo.length <= 30)).toBe(true);
  });

  it("cena muito longa: nunca passa de 24, as trocas ficam", () => {
    const q = conferenciaAutomatica(linha(60), null, null).quadros;
    expect(q).toHaveLength(24);
    expect(q.filter((x) => /troca|fim/.test(x.rotulo))).toHaveLength(4);
  });

  it("cena curta (menos de 3 s) segue com um quadro só", () => {
    expect(conferenciaAutomatica(linha(2.5), null, null).quadros).toHaveLength(1);
  });
});
