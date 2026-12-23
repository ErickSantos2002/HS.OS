/**
 * O Design System da H&S em YAML, para dar de contexto a uma IA que vá gerar
 * página ou artefato. Exportado em Configurações → Personalização.
 *
 * As cores saem de `design-system/tokens/colors.css` (há teste): até 23/12/2026
 * este arquivo ainda descrevia o "Glass Aurora" do produto de origem.
 */
export function generateDesignSystemYaml(): string {
  const hoje = new Date().toISOString().slice(0, 10);
  return `# HS.OS — Design System da Health & Safety
# Atualizado: ${hoje}
# Use como contexto ao gerar páginas, artefatos ou componentes.

meta:
  nome: Health & Safety Design System
  modo_padrao: claro
  principio: Sóbrio e legível. Cor tem significado; enfeite não.

cores:
  acao: "#1a71a8"            # botão, link, item ativo, foco
  acao_hover: "#155984"
  marca: "#1f89ca"           # superfície de marca, nunca texto pequeno
  destaque_suave: "#dbeefa"  # fundo de destaque
  estado:                    # texto sobre fundo claro
    sucesso: "#047857"
    atencao: "#b45309"
    erro: "#b91c1c"
    informacao: "#1d4ed8"
  tema_claro:
    fundo: "#f8fafc"
    cartao: "#ffffff"
    borda: "#e2e8f0"
    titulo: "#0f172a"
    texto: "#1e293b"
    texto_secundario: "#475569"
  tema_escuro:
    fundo: "#0d1b2a"
    cartao: "#132238"
    borda: "#1e3a5f"
    titulo: "#f1f5f9"
    texto: "#e2e8f0"
    texto_secundario: "#94a3b8"
    acao: "#47a6e1"

tipografia:
  fonte: '"Plus Jakarta Sans", system-ui, sans-serif'
  mono: ui-monospace, Menlo, Consolas, monospace  # protocolo, data, código
  tamanhos: { minimo: 12px, corpo: 14px, titulo_cartao: 16px, titulo_pagina: 20px }

regras:
  - Verde, âmbar e vermelho só para estado, nunca como enfeite.
  - Sem gradiente, brilho, vidro (blur) nem animação decorativa.
  - Cartão com fundo liso e borda de 1px; sombra só no que flutua.
  - No código do HS.OS use os tokens (bg-background, text-foreground, bg-primary), nunca a cor direta.

artefatos_html:
  - HTML completo num bloco só, sem arquivo externo além da fonte.
  - Declare sempre o fundo e a cor do texto no body.
  - Tema claro por padrão.
`;
}
