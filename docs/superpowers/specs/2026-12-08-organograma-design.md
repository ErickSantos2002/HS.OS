# Organograma (item 4.5 do cartão 2880)

**Fonte diferente do DN.OS.** Lá o organograma sai de Times (topo, função, "responde a"
cadastrados à mão). Aqui `teams` tem 0 linhas e só guarda agente. O que a HS mantém em
dia é `profiles.departamento` (as 24 pessoas ativas preenchidas) e
`agent_profiles.dono_id`. Então o organograma monta sozinho (`backend/app/organograma.py`):
Diretoria em cima, um bloco por departamento (o maior primeiro), cada pessoa com o seu
Guardi, especialistas (agente sem dono) num bloco próprio.

**Rota:** `GET /times/organograma`, aberta a quem está logado (visão do time). Só sai
nome, foto, cargo, departamento e a especialidade dos especialistas.

**Tela:** `/organograma`, no "Mais" dos dois papéis. Folha clara de 1360 px, grade de 6
blocos por fileira (numa fileira só ficava com 2.300 px e cortava nomes), contagem de
pessoas e agentes no rodapé, botão "Baixar imagem" (`html-to-image`, carregado no clique).

**Fotos no PNG:** `/storage/{bucket}/…` redireciona para o R2, e um `fetch` CORS que segue
o 302 chega lá com `Origin: null`, recusado — o PNG sairia sem rostos. Porta nova
`GET /storage/foto/agent-files/avatars/…` serve os bytes pela nossa origem; só esse
bucket e pasta, só extensão de imagem, teto de 5 MB (`caminho_de_foto`, registrada em
`PUBLICAS` do teste de portas). `lib/foto-direta.ts` troca a URL.
