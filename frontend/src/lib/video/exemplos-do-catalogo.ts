/* Imagens de exemplo das miniaturas do catálogo de efeitos (16/10, pedido do Rodrigo): efeito que precisa de capa,
   print ou foto aparecia vazio ("Escolha as capas", "Escolha a tela do app"). Só a miniatura do catálogo usa isto;
   no vídeo, o efeito continua com as imagens da pessoa. Tudo desenhado aqui (SVG), sem arquivo de fora. */

const svg = (w: number, h: number, corpo: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${corpo}</svg>`)}`;


/** Capa de exemplo (9:16): cartão cinza-escuro neutro, como era antes das imagens de exemplo (pedido do Rodrigo, 16/10:
    as capas coloridas chamavam atenção demais; o que importa na miniatura é o movimento em volta da pessoa). */
function capa(i: number): string {
  const tom = ["#2a2e37", "#30343e", "#262a32"][i % 3];
  return svg(360, 640, `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tom}"/><stop offset="1" stop-color="#14161b"/></linearGradient></defs>
<rect width="360" height="640" rx="18" fill="url(#g)"/><rect x="2" y="2" width="356" height="636" rx="16" fill="none" stroke="#ffffff" stroke-opacity=".08" stroke-width="4"/>`);
}

/** Tela do dn.os (16:10): menu à esquerda, conversa com um mind e o campo de mensagem. */
function telaDoApp(): string {
  return svg(800, 500, `<rect width="800" height="500" rx="18" fill="#0B1120"/><rect width="150" height="500" rx="18" fill="#060A14"/>
${[0, 1, 2, 3, 4].map((i) => `<rect x="24" y="${70 + i * 52}" width="102" height="30" rx="8" fill="${i === 1 ? "#1B2A55" : "#111A2B"}"/>`).join("")}
<rect x="24" y="24" width="70" height="20" rx="6" fill="#3D61FF"/>
<rect x="420" y="60" width="330" height="56" rx="16" fill="#1B2A55"/><rect x="440" y="80" width="230" height="14" rx="7" fill="#8EA5FF" fill-opacity=".7"/>
<circle cx="196" cy="168" r="18" fill="#FF4FA0"/><rect x="226" y="146" width="360" height="110" rx="16" fill="#111A2B"/>
<rect x="246" y="168" width="300" height="12" rx="6" fill="#EDF1FA" fill-opacity=".8"/><rect x="246" y="192" width="260" height="12" rx="6" fill="#EDF1FA" fill-opacity=".5"/><rect x="246" y="216" width="200" height="12" rx="6" fill="#2DD4BF" fill-opacity=".8"/>
<rect x="226" y="276" width="300" height="80" rx="14" fill="#111A2B" stroke="#F5A524" stroke-opacity=".6"/><rect x="246" y="296" width="150" height="12" rx="6" fill="#F5A524"/><rect x="246" y="320" width="90" height="22" rx="11" fill="#3D61FF"/><rect x="346" y="320" width="90" height="22" rx="11" fill="#1B2440"/>
<rect x="180" y="424" width="590" height="50" rx="14" fill="#111A2B"/><rect x="722" y="432" width="36" height="34" rx="10" fill="#3D61FF"/>`);
}

/** Tela de celular (9:19,5): a conversa do dn.os em pé. */
function telaDoCelular(): string {
  return svg(390, 844, `<rect width="390" height="844" fill="#0B1120"/><rect x="0" y="0" width="390" height="96" fill="#060A14"/><circle cx="48" cy="56" r="20" fill="#FF4FA0"/><rect x="80" y="44" width="120" height="14" rx="7" fill="#EDF1FA" fill-opacity=".85"/>
<rect x="150" y="130" width="214" height="64" rx="18" fill="#1B2A55"/><rect x="26" y="220" width="280" height="150" rx="18" fill="#111A2B"/>
<rect x="46" y="246" width="220" height="12" rx="6" fill="#EDF1FA" fill-opacity=".8"/><rect x="46" y="270" width="190" height="12" rx="6" fill="#EDF1FA" fill-opacity=".5"/><rect x="46" y="294" width="150" height="12" rx="6" fill="#2DD4BF" fill-opacity=".85"/>
<rect x="26" y="392" width="300" height="110" rx="18" fill="#111A2B" stroke="#F5A524" stroke-opacity=".6"/><rect x="46" y="416" width="160" height="12" rx="6" fill="#F5A524"/><rect x="46" y="444" width="110" height="34" rx="17" fill="#3D61FF"/>
<rect x="18" y="760" width="354" height="56" rx="18" fill="#111A2B"/><rect x="322" y="768" width="40" height="40" rx="12" fill="#3D61FF"/>`);
}

const ID = (s: string) => `exemplo-${s}`;

/** Parâmetros e mídias de exemplo para a miniatura de uma receita (vazio = ela já se desenha sozinha). `fundo` é o quadro
    do vídeo aberto: os efeitos de quadro congelado usam ele. */
export function exemploDaAmostra(receita: string, fundo: string | null): { parametros: Record<string, unknown>; midias: Record<string, { url: string; tipo: string; aspecto?: number }> } {
  const midias: Record<string, { url: string; tipo: string; aspecto?: number }> = {};
  const parametros: Record<string, unknown> = {};
  const capas = (n: number) => {
    const ids = Array.from({ length: n }, (_, i) => { midias[ID(`capa-${i}`)] = { url: capa(i), tipo: "imagem", aspecto: 9 / 16 }; return ID(`capa-${i}`); });
    parametros.capas = ids.join(" | ");
  };
  const tela = () => { midias[ID("tela")] = { url: telaDoApp(), tipo: "imagem", aspecto: 16 / 10 }; return ID("tela"); };
  const celular = () => { midias[ID("celular")] = { url: telaDoCelular(), tipo: "imagem", aspecto: 390 / 844 }; return ID("celular"); };
  switch (receita) {
    case "parede-capas": capas(9); break;
    case "orbita": capas(8); break;
    // demo-e-pessoa fica com o painel preto de antes (pedido do Rodrigo, 16/10)
    case "tela-de-fundo": case "imagem": case "imagem-por-cima": case "telas-flutuantes": case "tela-dividida": case "moldura-rompida":
      parametros.midia = tela(); break;
    case "celular-3d": parametros.midia = celular(); break;
    case "congelar": case "antes-depois": case "adesivo-congelado":
      if (fundo) parametros.quadro_url = fundo; break;
  }
  return { parametros, midias };
}

/** Sem vídeo com o fundo tirado: uma sala escura e uma pessoa desenhada (recortada), para a miniatura dos efeitos que
    passam atrás da pessoa mostrar o efeito por trás e pela frente. */
export const SALA_DE_EXEMPLO = svg(270, 480, `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3142"/><stop offset="1" stop-color="#0d1018"/></linearGradient></defs><rect width="270" height="480" fill="url(#s)"/><rect x="0" y="330" width="270" height="150" fill="#090b11"/><rect x="30" y="60" width="70" height="110" rx="6" fill="#ffffff" fill-opacity=".05"/><rect x="170" y="80" width="70" height="90" rx="6" fill="#ffffff" fill-opacity=".05"/>`);
export const PESSOA_DE_EXEMPLO = svg(270, 480, `<defs><linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9a184"/><stop offset="1" stop-color="#a87c60"/></linearGradient></defs><ellipse cx="135" cy="190" rx="44" ry="54" fill="url(#p)"/><path d="M91 178 Q96 128 135 126 Q176 128 179 178 Q170 150 135 148 Q100 150 91 178Z" fill="#2b2320"/><path d="M40 480 Q44 300 135 286 Q226 300 230 480Z" fill="#3a3f4f"/><rect x="117" y="236" width="36" height="56" rx="14" fill="#b88d70"/>`);
