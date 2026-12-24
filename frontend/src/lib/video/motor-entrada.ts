/* Entradas do pacote que vai para a VPS de vídeo (scripts/build-video-lib.mjs).
   O motor (Node) usa "nucleo"; a página das camadas (navegador invisível) usa "camadas". */
export { lerProjeto, novoProjeto, problemasDoProjeto, VERSAO_DO_FORMATO } from "./projeto";
export { aplicar, aplicarVarias } from "./operacoes";
export { linhaDoTempo, estiloDoPedaco, midiaEm, kitDoProjeto } from "./linha-do-tempo";
export { planoDeRender } from "./plano-de-render";
export { montarBlocos, fontesLocais, AREA_SEGURA, legendaContaLinhas } from "./legenda";
export { comRostos, trilhaDoRosto, expressaoDaTrilha } from "./rosto";
export { PRESETS, presetEfetivo } from "./presets";
export { proporMontagem, aplicarProposta, REGRAS_PADRAO, suspeitasDeErro } from "./montagem";
export { revisarMontagem } from "./revisao";
export { expressaoDeZoom, expressaoDoCentroDoZoom, expressaoDaJanela, videosDaOutraMetade, videosPorCima, vaiAtras, dividirPorCamada, usaPessoaRecortada, FONTES_DOS_EFEITOS, RECEITAS, parametrosEfetivos } from "./efeitos";
export { avisosDaCena } from "./cenas-prontas/cabe";
export { TRANSICOES } from "./transicoes";
export { filtroDaCamera, lerAreas, lerTrechos, aspectoDoCartaoDaTela, enquadroDaArea, PASSAGEM } from "./camera-de-produto";
export { ajustarArea, bordasComTexto, conteudoUtil } from "./ajuste-de-area";
export { cartaoDaTela } from "./tela-de-produto";
export { gradeDoEstilo, grafoFfmpeg, LOOKS } from "./cor";
export { catalogoParaAgentes, ESTILOS_DE_VIDEO } from "./estilos-de-video";
export { catalogoDeMotion, cenaDoEfeito, MODELOS_DE_MOTION } from "./motion";
export { SONS_DE_EFEITO, argumentosDoSom, sonsAutomaticos } from "./sons";
export { ESTILOS_DE_EDICAO, estilosDeEdicaoParaAgentes, ritmoDoEstilo } from "./estilos-de-edicao";
export { resumirTexto } from "./texto-na-tela";
export { validarRoteiro, efeitosComTextoPadrao, efeitosForaDoRoteiro, conferenciaAutomatica, FUNCOES_DO_ROTEIRO } from "./roteiro-visual";
export { momentosDaFala } from "./momentos";
export { momentosParaOlhar, naTelaEm, larguraDaFoto, MAX_DE_FOTOS } from "./olhar";
