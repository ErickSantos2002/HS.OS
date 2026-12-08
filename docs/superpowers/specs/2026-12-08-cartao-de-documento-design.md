# Link de documento da wiki vira cartão (design)

08/12/2026. Cartão TaskHS 2880, item 2.7 (parte de tela do PK-39, cartão 2829).

- `documento_criar`/`documento_editar` (MCP `hsos-documentos`) passam a devolver
  o link `<FRONTEND_URL>/base-de-conhecimento?doc=<id>` e pedem ao agente que o
  mande. Antes devolviam só o id — o agente não tinha link para dar.
- Na bolha, link com esse formato vira `CartaoDeDocumento`: título, começo do
  texto e data, lidos de `GET /wiki/documentos/{id}` com o token da pessoa.
  Sem acesso ou apagado (erro): fica o link comum. Feito de `<span>` porque
  mora dentro de parágrafo.
- O clique abre a base dentro do app (`?space=&doc=`).

Fora deste item (fica no 2829, backend): lixeira de 30 dias com Restaurar.
