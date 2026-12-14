# Guardi no ChamadosHS: abrir e acompanhar chamados (14/12/2026)

Card TaskHS #2795 ("[ChamadosHS] Conectar com a Microsoft e permitir que o
Guardi abra chamado"). A parte da Microsoft (#2924) foi feita no ChamadosHS e
gravou `usuarios.email` (único, normalizado) para os 24 colaboradores — é esse
e-mail que casa o `sub` do token de agente com a conta lá.

## Intenção

A pessoa diz ao Guardi "abre um chamado para a TI, a impressora do 2º andar não
imprime" e o Guardi prepara o chamado; ela confirma no cartão e o chamado nasce
no ChamadosHS em nome dela. Depois pergunta "e o meu chamado da impressora?" e o
Guardi responde com o status e os comentários do atendimento.

## O contrato (combinado com a sessão do ChamadosHS, 14/12/2026)

- Token de agente de sempre (`app/agente_token.py`), `aud = "chamadoshs"`.
  Lá: env `HSOS_AGENTE_CHAVE_PUBLICA`; sem ela, sem conta, conta inativa ou
  conta de serviço → 401. `jti` repetido aceito.
- API em `https://chamadoshsapi.healthsafetytech.com/api/v1`
  (`CHAMADOSHS_API_URL`, já com o prefixo, como o HSGrowth). Front em
  `https://chamadoshs.healthsafetytech.com` (`CHAMADOSHS_URL`), só para o link
  `/chamados/{id}`.
- ⚠️ **Na fase 1 o agente age SEMPRE como solicitante**, seja qual for o papel
  do dono lá (admin e técnico inclusos): só vê e mexe nos chamados que o dono
  ABRIU. Chamado de outra pessoa → 404, igual a id inexistente. Daí: nenhum
  parâmetro "só os meus" e o modelo nunca escolhe pessoa.
- Fora do allowlist → 403 `"Ação não liberada para o assistente"`.
  400/409/422/428 trazem `detail` string em português — repassado à pessoa.
- Allowlist: `GET /auth/me`, `GET /chamados` (`status`, `setor_destino`,
  `skip`, `limit` ≤ 500; sem cancelados e arquivados), `GET
  /chamados/{chamado_id}`, `GET /comentarios/chamado/{chamado_id}` (nunca
  interno), `GET /categorias` (só ativas, **só TI**), `POST /chamados`, `POST
  /comentarios`, `PATCH /chamados/{chamado_id}/cancelar`, `PATCH
  /chamados/{chamado_id}/avaliar`, `GET /agente/capacidades`.
- ⚠️ **Barra final nas rotas de coleção** (`/chamados/`, `/categorias/`,
  `/comentarios/`), como o FastAPI de lá declara: sem ela vem 307, que o httpx
  não segue. As de id não têm barra. Implementado lá no commit `635c406`.
- `POST /chamados`, dois corpos:
  - TI: `{setor_destino: "TI", titulo ≥ 10, descricao ≥ 20, categoria_id?,
    prioridade?}`;
  - QUALIDADE: `{setor_destino: "QUALIDADE", descricao ≥ 20, titulo? (10–200,
    omitido = gerado da descrição; null → 422), prioridade?}`, **sem
    `categoria_id`, nem null**.
  - Prioridade `Baixa|Média|Alta|Crítica`, omitida = Média; quem abre escolhe.
  - Nunca `solicitante_id`, responsável, `urgencia`, `status` (400 lá).
  - 201 → `ChamadoResponse` com `id` e `protocolo` na raiz. 409 = Qualidade
    sem atendente; 503 = Qualidade indisponível.
- `POST /comentarios {chamado_id, comentario}` (o campo é `comentario`).
- `PATCH …/cancelar {versao_esperada}`: obrigatório na Qualidade (sem → 428,
  divergente → 409), opcional na TI — **mandamos sempre**, com a `versao` lida
  antes do cartão. Já cancelado → 400.
- `PATCH …/avaliar {avaliacao: 1–5}`, só Resolvido/Fechado (409), sem
  comentário; avaliar de novo substitui.

## O que o HS.OS faz

Sistema `chamadoshs` em `agent_profiles.sistemas_ligados`. Sete ferramentas no
`hsos-bot-<bot>`, nome fixo cada uma (sem catálogo genérico: são poucas rotas):

| ferramenta | o quê | rede |
|---|---|---|
| `chamadoshs_meus` | os chamados que o dono abriu; filtros `status`, `setor`, `offset` | `GET /chamados` |
| `chamadoshs_chamado` | um chamado com os comentários do atendimento e o link | `GET /chamados/{id}` + comentários |
| `chamadoshs_categorias` | as categorias da TI | `GET /categorias` |
| `chamadoshs_abrir` | prepara o chamado (cartão) | `GET /categorias` se veio categoria |
| `chamadoshs_comentar` | prepara o comentário (cartão) | `GET /chamados/{id}` |
| `chamadoshs_cancelar` | prepara o cancelamento (cartão) | `GET /chamados/{id}` |
| `chamadoshs_avaliar` | prepara a nota 1–5 (cartão) | `GET /chamados/{id}` |

- **Leitura direta; escrita por cartão** (`acoes_pendentes`), como todo o
  Guardi. O clique executa o `payload` gravado; o corpo enviado é montado por
  lista fixa de chaves — `_exibir` e qualquer chave a mais nunca saem daqui.
- **Antes do cartão o servidor recusa o que lá seria recusado:** texto curto
  demais, categoria na Qualidade, categoria que não existe, chamado cancelado
  (comentar/cancelar), nota fora de 1–5 ou chamado que ainda não está
  Resolvido/Fechado (avaliar). Mensagens dizem o que falta.
- 404 vira "não achei esse chamado entre os que você abriu" — nunca "não
  existe" (pode ser de outra pessoa).
- Cancelar falhando com 409/428 diz "o chamado mudou desde o cartão — peça
  para eu preparar de novo".
- Texto vindo do ChamadosHS (título, comentários) volta por `como_dado_externo`
  e entra no cartão em uma linha só, com teto.
- O link (`CHAMADOSHS_URL/chamados/<id>`) é montado pelo servidor.
- Os comentários dizem quem escreveu só como "você" (o `usuario_id` igual ao
  `solicitante_id`) ou "atendimento": a API não manda nome e a fase 1 não
  precisa.

Também: "Capacidade" (`app/capacidade.py`, assunto "Chamados"), auditoria em
`agente_chamadas` (o `chamar_sistema` de sempre), cartão no front
(`cartaoDoChamadosHS`), ponteiro no `AGENTS.md` do Guardi, ligação pelo
`publicar-bots-mcp.py` (`--ligar-sistema <bot> chamadoshs`,
`--ligar-chamadoshs-todos` por `/auth/me`).

## Fora (fase 1)

Anexo, editar chamado, atendimento (ações de técnico), arquivar, comentário
interno, chamados de outras pessoas mesmo para admin/técnico, varredura.

## Produção, nesta ordem

1. Deploy do ChamadosHS com `HSOS_AGENTE_CHAVE_PUBLICA` (o PEM de
   `https://hsosapi.healthsafetytech.com/agente/chave-publica`).
2. Deploy do HS.OS (as duas URLs têm padrão no código; env só se mudarem).
3. `publicar-bots-mcp.py --aplicar` (ferramentas novas no `toolFilter`).
4. `criar-bots-pessoais.py --reescrever-agents-md --aplicar --so <Erick>`
   (ponteiro no `AGENTS.md`).
5. `publicar-bots-mcp.py --ligar-sistema erick-bot chamadoshs` → teste manual
   → `--ligar-chamadoshs-todos` (ensaio, depois `--aplicar`) e
   `--reescrever-agents-md --aplicar --todos`.
