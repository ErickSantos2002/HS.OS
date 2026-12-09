/**
 * Manual do HS.OS por departamento (item 4.8 do cartão 2880, PK-40).
 *
 * O que se tranca:
 * - todo setor cadastrado em `profiles.departamento` (09/12/2026) cai no seu
 *   bloco — escrito como está no banco, com acento e caixa misturada;
 * - colchete sem par não chega à tela (o destaque do "troque aqui" quebraria);
 * - o pedido pronto vai ao campo do Guardi SEM a citação "Encaminhada de", e
 *   somado ao que a pessoa já tinha escrito, nunca no lugar.
 */
import { describe, expect, it } from "vitest";
import { PARA_TODOS, PRIMEIRA_SEMANA, SETORES, setorDaPessoa, setoresEmOrdem, trechosDoPedido } from "@/lib/manual";
import { textoParaOGuardi } from "@/lib/encaminhar";

// Os de `SELECT DISTINCT departamento FROM profiles` em 09/12/2026, menos
// "Consultoria" (uma pessoa, vê o bloco "Para todo mundo").
const DO_BANCO = [
  "COMERCIAL-SDR", "COMERCIAL-SERVIÇOS", "COMERCIAL-VENDAS", "DIRETORIA", "EXPEDIÇÃO", "FINANCEIRO",
  "LABORATÓRIO", "MARKETING", "QUALIDADE", "RECURSOS HUMANOS", "SUPORTE TÉCNICO AO CLIENTE", "TI",
];

describe("manual por departamento", () => {
  it.each(DO_BANCO)("%s tem bloco próprio", (d) => {
    expect(setorDaPessoa(d)).not.toBeNull();
  });

  it("reconhece o setor escrito de outro jeito", () => {
    expect(setorDaPessoa("  comercial-serviços ")?.chave).toBe("servicos");
    expect(setorDaPessoa("Consultoria")).toBeNull();
    expect(setorDaPessoa(null)).toBeNull();
  });

  it("o setor da pessoa vem primeiro e nenhum some", () => {
    const ordem = setoresEmOrdem("QUALIDADE");
    expect(ordem[0].chave).toBe("qualidade");
    expect(ordem).toHaveLength(SETORES.length);
    expect(setoresEmOrdem("Consultoria")).toEqual(SETORES);
  });

  it("todo colchete tem par", () => {
    const todos = [...PARA_TODOS, ...SETORES.flatMap((s) => s.pedidos),
      ...PRIMEIRA_SEMANA.flatMap((d) => (d.pedido ? [d.pedido] : []))];
    for (const p of todos) {
      expect(p.texto.split("[").length, p.texto).toBe(p.texto.split("]").length);
      expect(p.texto).not.toMatch(/\[[^\]]*\[/);
    }
  });

  it("destaca o que é para trocar", () => {
    expect(trechosDoPedido("Marca o card da [empresa] como ganho.")).toEqual([
      { texto: "Marca o card da ", trocar: false },
      { texto: "empresa", trocar: true },
      { texto: " como ganho.", trocar: false },
    ]);
    expect(trechosDoPedido("sem nada")).toEqual([{ texto: "sem nada", trocar: false }]);
  });

  it("pedido pronto entra puro no campo, somado ao rascunho", () => {
    expect(textoParaOGuardi("", "", "Quanto compramos este mês?", true)).toBe("Quanto compramos este mês?");
    expect(textoParaOGuardi("oi ", "", "Quanto compramos?", true)).toBe("oi\n\nQuanto compramos?");
    expect(textoParaOGuardi("", "Ana", "texto")).toContain("Encaminhada de Ana");
  });
});
