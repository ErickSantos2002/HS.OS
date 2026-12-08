/**
 * Menu "/" de skills (spec 2026-12-08-menu-de-skills, PK-33). O que custaria
 * se escapasse: "e/ou" e links abrindo o menu no meio da frase; as ~50 skills
 * embutidas do OpenClaw enchendo a lista; e a skill escolhida sumir do pedido
 * — que é justamente o ponteiro que faz o agente abri-la.
 */
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";

import { comandoEmAndamento, pedidoComSkill, textoSemOComando } from "@/lib/comando-do-chat";
import { soAsDoAgente } from "@/hooks/use-skills-do-agente";
import { MenuDeSkills, type MenuDeSkillsHandle } from "@/components/chat/MenuDeSkills";

describe("comandoEmAndamento", () => {
  it("abre no começo e depois de espaço", () => {
    expect(comandoEmAndamento("/fat", 4)).toEqual({ inicio: 0, consulta: "fat" });
    expect(comandoEmAndamento("quanto faturamos /fat", 21)).toEqual({ inicio: 17, consulta: "fat" });
  });
  it("não abre em e/ou, data, link nem em outra linha", () => {
    for (const t of ["e/ou", "12/10", "https://x.com/a", "linha\n/fat"]) expect(comandoEmAndamento(t, t.length)).toBeNull();
  });
  it("o resto do texto vira o pedido, sem o /filtro", () => {
    const t = "quanto faturamos /fat";
    expect(textoSemOComando(t, comandoEmAndamento(t, t.length)!)).toBe("quanto faturamos");
  });
  it("o pedido leva o ponteiro para a skill", () => {
    expect(pedidoComSkill("faturamento", " e o trimestre? ")).toBe("Use a skill `faturamento` para responder: e o trimestre?");
    expect(pedidoComSkill("faturamento", "")).toBe("Use a skill `faturamento`.");
  });
});

describe("soAsDoAgente", () => {
  it("só as nossas que o agente enxerga; embutidas do OpenClaw ficam fora", () => {
    const lista = [
      { slug: "faturamento", name: "faturamento", origem: "repositorio", agent_skills: [{ agent_id: "midas" }] },
      { slug: "custos", name: "custos", origem: "repositorio", agent_skills: [{ agent_id: "nina" }] },
      { slug: "weather", name: "weather", origem: "openclaw", agent_skills: [{ agent_id: "midas" }] },
      { slug: "minha", name: "minha", origem: "plataforma" },
    ];
    expect(soAsDoAgente(lista, "midas").map((s) => s.slug)).toEqual(["faturamento", "minha"]);
  });
});

describe("MenuDeSkills", () => {
  const skills = [
    { slug: "caixa-projetado", nome: "caixa-projetado", descricao: "Caixa das próximas 13 semanas" },
    { slug: "faturamento", nome: "faturamento", descricao: "Faturamento do trimestre" },
  ];
  it("filtra, navega com as setas e escolhe com Enter", () => {
    const ref = createRef<MenuDeSkillsHandle>();
    const onEscolher = vi.fn();
    const { rerender } = render(<MenuDeSkills ref={ref} skills={skills} consulta="" onEscolher={onEscolher} onFechar={vi.fn()} />);
    expect(screen.getAllByRole("option")).toHaveLength(2);
    act(() => { ref.current!.tecla("ArrowDown"); });
    act(() => { ref.current!.tecla("Enter"); });
    expect(onEscolher).toHaveBeenLastCalledWith(skills[1]);
    rerender(<MenuDeSkills ref={ref} skills={skills} consulta="caixa" onEscolher={onEscolher} onFechar={vi.fn()} />);
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });
  it("Esc fecha; sem resultado, Enter não é do menu", () => {
    const ref = createRef<MenuDeSkillsHandle>();
    const onFechar = vi.fn();
    render(<MenuDeSkills ref={ref} skills={skills} consulta="zzz" onEscolher={vi.fn()} onFechar={onFechar} />);
    expect(screen.getByText(/Nenhuma skill/)).toBeTruthy();
    expect(ref.current!.tecla("Enter")).toBe(false);
    expect(ref.current!.tecla("Escape")).toBe(true);
    expect(onFechar).toHaveBeenCalled();
  });
});
