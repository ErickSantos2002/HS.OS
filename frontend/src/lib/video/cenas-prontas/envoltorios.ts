/* Envoltórios (28/11): animações do catálogo que no Remocn só existem como exemplo da documentação (com texto fixo em
   inglês) e aqui usam o componente direto, centrado no palco, com o conteúdo que a Cora manda. */
import { createElement } from "react";
import { AbsoluteFill } from "./motor-de-cena";
import { CheckList } from "./catalogo/registry/remocn/check-list";

export function CheckListNaCena(props: Record<string, unknown>) {
  const items = Array.isArray(props.items) && props.items.length ? props.items : ["Primeiro passo", "Segundo passo", "Terceiro passo"];
  return createElement(AbsoluteFill, { style: { display: "flex", alignItems: "center", justifyContent: "center" } },
    createElement(CheckList as unknown as (p: Record<string, unknown>) => null, { width: 900, ...props, items }));
}
