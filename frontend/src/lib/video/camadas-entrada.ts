/* Entrada da página de camadas que o motor abre no navegador invisível. */
export { criarCamadaDeLegenda } from "./legenda";
export { criarCamadaDeEfeitos, escondeLegenda } from "./efeitos";
export { esperarMotion } from "./motion";
export { medirTextoNaTela } from "./texto-na-tela";
// metáfora em 3D (21/11): na página das camadas o three.js vem junto, pronto no 1º quadro
import * as TRES from "three";
import { definirTres } from "./metaforas-3d";
definirTres(TRES);
