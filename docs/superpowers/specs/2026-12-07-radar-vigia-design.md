# Radar — vigia diário silencioso + resumo de segunda (parte 2 de 3), 07/12/2026

## Por quê

Parte 1 (mesmo dia, `2026-12-07-radar-mapa-do-setor-design.md`) gravou no Radar o
mapa do setor. O Radar só fala quando perguntam. O Erick quer que ele **avise
sozinho**. Ele perguntou "por que não diário?", e a resposta foi o desenho abaixo: o mercado de etilômetro
anda devagar (norma muda poucas vezes por ano, concorrente lança de mês em mês),
e um texto diário "nada de novo" treina o Nicholson a não ler, além de competir com
o resumo das 8h do Midas.

## O que é (decidido com o Erick)

- **Diário silencioso, dia útil, 07:30.** O Radar olha as fontes do mapa. Achou algo
  que pede ação → escreve na conversa do **Nicholson** com ele (push incluso).
  Não achou → `NO_REPLY` e **nada chega a ninguém**.
- **Segunda-feira: resumo da semana** no lugar do diário. Panorama (norma,
  concorrentes, setor) + empresas com sinal novo. Sempre entrega.
- **Cópia ao Erick**: o mesmo texto aparece na conversa do Erick com o Radar, para
  ele conferir a qualidade sem pedir print. Cópia é **inserção de mensagem**, não
  segundo turno de LLM: mesmo texto, custo único.
- **Licitação fora** (decisão do Nicholson, já no mapa).

## Abordagens consideradas

| abordagem | troca |
|---|---|
| **Fila `varreduras` do backend (escolhida)** | é o caminho do resumo das 8h do Midas: turno na conversa da pessoa, push, adiamento se houver turno aberto, `NO_REPLY` já vira silêncio no `colher_resposta`. O Radar segue **sem `cron`** |
| Cron do gateway (`hsos-briefing-*`) | o gateway não tem canal: `delivery` só funciona como `none`, e a resposta não chegaria na conversa do Nicholson sem outra peça. Os briefings de agosto mostraram o custo (status mentindo, sessão acumulando) |
| Dar `cron` ao Radar | fere o fechamento de segurança (`radar_esta_fechado`) e repete o episódio da `nina` de 25/08 |

## Desenho

**Tipos novos na fila:** `radar_diario` e `radar_semanal` (migração `051`, mesmo
padrão da `048`: refaz o `varreduras_tipo_check`). Aplicada por script admin antes do
deploy; o semear engole `CheckViolation` num savepoint, como o `_semear_financeiro`.

**Configuração** em `app_settings`, chave `radar_vigia`:
`{"ativo": false, "destino": "<uuid do Nicholson>", "copias": ["<uuid do Erick>"]}`.
Nasce **desligada**; o Erick liga depois do ensaio. Horário pela config da
varredura, padrão `radar: 07:30`, limite 10:00 (passou disso, `pulada`).

**Semear** (`semear` de `app/varredura/dominio.py`): com a chave ligada, em dia útil,
uma linha para o `destino`: `radar_semanal` no primeiro dia útil da semana
(`primeiro_dia_util_da_semana`), `radar_diario` nos outros.

**Disparar** (`disparar_varredura`), validações como as do `financeiro`: destino
ativo e **ainda atendido pelo `radar`** (`allowed_user_ids`), chave ainda ligada.
Turno aberto → adia (regra existente). **Zera a sessão antes**, como o financeiro:
sessão do vigia com dias de pesquisa acumulada é contexto caro e convite a copiar
o velho. Custo aceito: o Radar não lembra a conversa da véspera com o Nicholson,
como o Midas.

**A mensagem** (`mensagem(tipo, …)`), instrução do turno, não texto nos arquivos:

- abre com um cabeçalho fixo (`[Vigia do Radar — diário]` / `— semana`): o
  Radar sabe que é disparo automático e não conversa;
- **diário:** olhar norma (Inmetro, MTE, Contran, Congresso), concorrentes com
  plataforma (TeleWorld, Mestria, Creare), guias de fornecedor e acidente ou condenação
  com álcool; só publicado **desde o último dia útil**; "pede ação" = muda o que a
  HS vende, diz ou cobra. Nada disso → responder exatamente `NO_REPLY`;
- **semana:** panorama curto em quatro blocos (norma, concorrência, setor,
  empresas com sinal novo, com fonte e data), no máximo ~2.500 caracteres, porque o
  Nicholson lê no celular;
- **já avisado:** o backend anexa os textos entregues nos últimos 14 dias (mais
  recente primeiro, até ~6.000 caracteres) com "não repita o que está aqui; só
  traga se houver fato novo sobre o mesmo assunto";
- limite de buscas: diário até 8, semana até 15.

**Colher** (`colher_resposta` → `_quadro_entregue`): o run tem o prefixo
`hsos-varredura-`, então texto vazio ou `NO_REPLY` já não vai para a conversa.
Mudanças:

- `radar_*` com texto → `entregue`, `resumo_cifrado` = texto (Fernet, como as
  outras), e **uma cópia por uuid em `copias`** via `SQL_RECADO` na conversa
  `radar` × Erick, com uma linha antes do texto: "📡 Cópia do vigia enviado ao
  Nicholson". Cópia só a quem o `radar` ainda atende.
- `radar_*` com `NO_REPLY` explícito → `nada_novo` (status que já existe); vazio
  sem `NO_REPLY` → `erro` + alerta (ver decisão 1). Hoje o caminho sem texto
  devolve `erro` ao coletor e a linha fica `rodando` até o fechamento marcar
  `sem_registro`. O silêncio tem que ser um resultado, não falha.

**Guarda de conteúdo:** nenhuma de palavra (não é financeiro). O que protege é a
lista fechada do Radar: ele não tem dado interno para vazar.

## Restrições

- **Nenhuma ferramenta nova para o Radar**; `radar_esta_fechado` continua passando.
- Migração antes do deploy; conferência contra o banco (`information_schema` /
  `pg_constraint`), não contra a pasta.
- Changelog: a entrada vem quando o vigia for ligado para o Nicholson (é ali que
  alguém percebe), não no deploy desligado.
- Testes de backend no padrão do repo: docstring dizendo o que o defeito custaria.

## Fora do escopo

Apoio ao comercial e acesso de vendedores (parte 3); feriado (a varredura também não
trata); reescrever a cópia para o Erick como turno próprio.

## Conferência

1. **Ensaio** com a chave ligada e `destino` = Erick (sem cópia): um diário e um
   semanal disparados à mão por script (ver decisão 2), conferindo
   o texto, o `NO_REPLY` virando `nada_novo` e a ausência de push no dia silencioso.
2. Só então `destino` = Nicholson, `copias` = [Erick], entrada no changelog.
3. Primeira semana: a cópia na conversa do Erick é a conferência diária.

## Decisões da revisão (builder check, 07/12/2026) — calls do Claude

1. **Silêncio é só o `NO_REPLY` explícito.** Run que termina vazio, com erro do
   provedor ou contexto estourado vira **`erro`** + `avisar_administrador`-equivalente
   no backend (alerta ao admin), nunca `nada_novo`. Senão o Radar fica mudo por
   semanas com o banco dizendo "mercado calmo". `colher_resposta` precisa
   distinguir os dois para `radar_*` (hoje o `NO_REPLY` é apagado antes).
   `radar_semanal` vazio ou `NO_REPLY` → `erro` + alerta (sem retentativa).
2. **Independente da chave global `varredura.ligada`.** O vigia tem a própria
   chave (`radar_vigia.ativo`) e é semeado e reservado mesmo com a varredura dos
   Guardis desligada: desligar os Guardis num incidente não deve calar o Radar, e
   vice-versa. O ensaio sai por **script** que insere a linha `radar_*` com
   `proximo_em = agora` para o Erick (o `pedida` é do Guardi e não serve).
3. **`NO_REPLY` junto de conteúdo: entrega o conteúdo** (regra do repo desde 20/08,
   quando o `NO_REPLY` veio colado a uma resposta real). Silêncio só quando o
   bloco final da resposta é **exatamente** `NO_REPLY`; a narração entre
   ferramentas não conta. A instrução do turno manda, no dia sem novidade,
   responder **só** `NO_REPLY`, sem narrar. Se na primeira semana vier "nada
   relevante" com texto, aperta-se a instrução, não a regra.
4. **A cópia ao Erick gera push**, como qualquer mensagem do agente. É a
   conferência diária dele nas primeiras semanas; tirar o push depois é trocar
   `copias`.
5. `radar_*` entram nas exclusões de `SQL_RODANDO`/`SQL_FECHAR` como os tipos
   sem registro (`quadro`, `financeiro`).

## Fica para quem executa

Nome exato das chaves de horário; formato do bloco "já avisado"; se o cabeçalho
entra em `CABECALHOS_VARREDURA` (`regras_base.py`), que é onde os agentes aprendem
a reconhecer disparo automático.
