/**
 * No celular, o painel do computador entra numa tela que já tem cabeçalho
 * (voltar + título), e o `celular.css` esconde o do painel pela classe. Na
 * Fase 2 do visual (22/12/2026) a classe saiu dos painéis numa troca de nomes
 * e o cabeçalho voltou repetido, sem nenhum teste acusar.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (p: string) => readFileSync(p, "utf8");

describe("painel do computador embutido no celular", () => {
  const classe = ler("src/celular/celular.css").match(/\.painel-embutido > \.([\w-]+):first-child \{ display: none/)?.[1];

  it.each(["ChannelFilesPanel", "ChannelMembersPanel"])("%s usa a classe que o celular esconde", (painel) => {
    expect(classe).toBeTruthy();
    expect(ler(`src/components/chat/${painel}.tsx`)).toMatch(new RegExp(`className="${classe} `));
  });
});
