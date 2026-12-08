/**
 * A lista do "/" e a tarja da skill escolhida — spec 2026-12-08-menu-de-skills.
 * Setas, Enter/Tab e Esc chegam pelo `ref`, a partir do keydown do campo (o
 * foco fica no campo o tempo todo, como no "@" dos canais).
 */
import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { BookOpen, X } from "lucide-react";

import { filtrarSkills, type SkillDoMenu } from "@/lib/comando-do-chat";

export interface MenuDeSkillsHandle {
  /** true = a tecla foi do menu (o campo não deve tratá-la). */
  tecla: (key: string) => boolean;
}

interface Props {
  skills: SkillDoMenu[];
  consulta: string;
  agentName?: string;
  onEscolher: (s: SkillDoMenu) => void;
  onFechar: () => void;
}

export const MenuDeSkills = forwardRef<MenuDeSkillsHandle, Props>(function MenuDeSkills(
  { skills, consulta, agentName, onEscolher, onFechar }, ref,
) {
  const itens = filtrarSkills(skills, consulta);
  const [ativo, setAtivo] = useState(0);
  useEffect(() => { setAtivo(0); }, [consulta]);

  useImperativeHandle(ref, () => ({
    tecla: (key) => {
      if (key === "Escape") { onFechar(); return true; }
      if (!itens.length) return false;
      if (key === "ArrowDown") { setAtivo((a) => (a + 1) % itens.length); return true; }
      if (key === "ArrowUp") { setAtivo((a) => (a - 1 + itens.length) % itens.length); return true; }
      if (key === "Enter" || key === "Tab") { onEscolher(itens[Math.min(ativo, itens.length - 1)]); return true; }
      return false;
    },
  }), [itens, ativo, onEscolher, onFechar]);

  return (
    <div role="listbox" aria-label="Skills do agente" className="mb-2 max-h-72 overflow-y-auto rounded-lg border border-border bg-card p-1 shadow-lg">
      {!itens.length && (
        <p className="px-2 py-2 text-xs text-muted-foreground">
          Nenhuma skill com "{consulta}"{agentName ? ` em ${agentName}` : ""}.
        </p>
      )}
      {itens.map((s, i) => (
        <button
          key={s.slug}
          type="button"
          role="option"
          aria-selected={i === ativo}
          onMouseEnter={() => setAtivo(i)}
          onMouseDown={(e) => { e.preventDefault(); onEscolher(s); }}
          className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left ${i === ativo ? "bg-primary/10" : "hover:bg-secondary/40"}`}
        >
          <span className="shrink-0 text-muted-foreground">{s.emoji || <BookOpen className="h-3.5 w-3.5" />}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-foreground">/{s.nome}</span>
            {s.descricao && <span className="block truncate text-[11px] text-muted-foreground">{s.descricao}</span>}
          </span>
        </button>
      ))}
      <p className="hidden px-2 pt-1 text-[10px] text-muted-foreground/70 md:block">↑↓ escolher · Enter selecionar · Esc fechar</p>
    </div>
  );
});

export function TarjaDaSkill({ skill, onTirar }: { skill: SkillDoMenu; onTirar: () => void }) {
  return (
    <div className="mb-2 flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs">
      <BookOpen className="h-3.5 w-3.5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate">
        Usando a skill <strong className="text-foreground">{skill.nome}</strong> — escreva o pedido e envie.
      </span>
      <button type="button" onClick={onTirar} aria-label="Tirar a skill" className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:text-foreground">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
