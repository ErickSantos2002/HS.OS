# Defeitos herdados do DN.OS (PK-27) — item 3.4 do cartão 2880

Correções que o DN.OS fez entre set e nov/2026 e que o HS.OS herdou na versão antiga.

| defeito | causa | conserto |
|---|---|---|
| texto enviado volta ao campo | "gravar" e "apagar" do rascunho corriam soltos; eco do tempo real chegava depois do envio | fila de gravação por rascunho, `clear()` apaga no servidor na hora, janela de 15 s ignorando texto vindo do servidor (`textoJaEnviado`) |
| idem, agravado | **só nosso**: carga e escuta do tempo real estavam duplicadas no hook desde 07/08/2026 | cópia removida |
| foto de outro agente até F5 | veto de URL quebrada permanente; sondagem com `new Image()` + `?t=agora`; cópia por componente | veto vence em 5 min; sem sondagem (o `onError` do `<img>` avisa); cache com inscritos |
| "@Ma" + Enter menciona a Sigma | filtro por "contém", na ordem do cadastro | `filtrarMencoes`: começa com → começa palavra → contém, sem acento |
| DM mostra a pessoa anterior | `useChannelMembers` devolvia a lista velha até a nova chegar | a lista guarda de que canal é |
| campo do celular capitaliza `@` | teclado | `autoCapitalize="none"` |
| fundo bege no campo dentro de cartão | `backdrop-filter` duplo + autofill | CSS |
| avatar pesado | foto subia em 512 px | `reduzirFoto` a 256 px nos quatro envios |

**Fora:** o cache `StaleWhileRevalidate` de fotos no service worker. No DN.OS a foto vem
de URL própria do Supabase; aqui `/storage/...` redireciona para URL assinada do R2,
de outra origem — o SW só guardaria resposta opaca, que o Chrome conta com ~7 MB de
cota cada. Não vale.
