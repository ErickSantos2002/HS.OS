# Rolagem do "O que há de novo?" e do "Encaminhar"; busca do Encaminhar (itens 4.9 e 1.7)

**Rolagem — causa:** o `DialogContent` (`components/ui/dialog.tsx`) envolve os filhos num
`<div class="relative z-10">`. Nos dois diálogos em coluna (`flex flex-col` + lista
`flex-1 min-h-0 overflow-y-auto`), o flex valia para o invólucro, não para a lista: ela
crescia até o conteúdo (19.729 px medidos no Playwright) e era cortada pelo
`overflow-hidden`. Conserto: `[.flex-col>&]:contents` no invólucro — some do layout só
quando o diálogo pede coluna. Os outros 41 diálogos (grade) não mudam. Conferido no
Playwright: computador e celular (390×844) rolam 600 px com a roda.

**Busca — `lib/busca-de-destinos.ts`:** cada palavra digitada tem de começar uma palavra
do nome (ou do departamento), em qualquer ordem e sem acento. Nota: 0 começa com o
digitado · 1 palavras cobertas · 2 contém · 3 achou pelo departamento. Buscando, pessoas
vêm antes dos grupos. `GET /encaminhar/destinos` passou a mandar o `departamento`.

**Tela:** os marcados viram selos no topo (clicar tira), botão de limpar a busca,
departamento sob o nome, campo de 16 px no celular (abaixo disso o iPhone dá zoom),
`overscroll-contain` na lista.
