/* Entrada única que as animações do catálogo importam no lugar do "remotion" (28/11): o nosso motor-de-cena e as
   poucas peças a mais que o Remocn chama, escritas pelo uso que ele faz delas (sem olhar o código do Remotion). */
import type { ComponentType } from "react";
export * from "./motor-de-cena";
/** O Remocn embrulha alguns componentes para o editor dele; aqui o componente volta como é. */
export const Interactive = {
  create: <P,>({ Component }: { Component: ComponentType<P> }) => Component,
  captionsSchema: {},
};
export type InteractiveTransformProps = { className?: string; style?: Record<string, unknown> };
/** Som das animações: o dn.estudio põe os sons pela trilha dele, então aqui não toca nada. */
export const Audio = () => null;
export const Html5Audio = Audio;
/** Desenhar HTML dentro de canvas (recurso experimental do Chrome): o motor não usa. */
export const isHtmlInCanvasSupported = () => false;
