# Autorização, papéis e senha

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

**Dois papéis: `administrador` e `colaborador`**, guardados em `user_roles` e checados no banco por
`has_role` (usada nas policies de RLS). Eram três com os nomes herdados (`super_admin`, `member`,
`user`); a `005_papeis_e_pessoas.sql` renomeou e fundiu — `member` e `user` não se distinguiam na
prática. No back o guard é `exige_papel`; no front, `allowedRoles` do `ProtectedRoute`.

⚠️ **Os papéis são acesso ao sistema, não hierarquia da empresa.** O CEO é `colaborador`. Ler
`colaborador` como "menos importante" leva a decisão errada — inclusive nos arquivos dos agentes,
onde isso está escrito de propósito.

Uma pessoa pode ter mais de uma linha em `user_roles`; vale o papel mais forte, resolvido por
`ORDER BY CASE ... LIMIT 1` em `profiles.py`.

Instalação zerada não tem usuário e não há cadastro público — a tela de login detecta isso e oferece criar
o primeiro admin (modo `bootstrap` da `LoginPage`), que já devolve o token e cai no `/chat` — o wizard de `/setup` foi aposentado (`frontend/src/_legado/setup/`).

#### `/agents` é administração, e é só do administrador

⚠️ **A página "Super agentes" ficou aberta ao `colaborador` até 14/08/2026, e com ela a leitura dos
sete arquivos** — ou seja, o prompt de sistema do agente, que o próprio agente recusa mostrar quando
alguém pede. O `SOUL.md` manda não revelar o contexto de sistema e a tela entregava em dois cliques.

Pior que a leitura: **`POST/PATCH/DELETE /agents/{id}/crons` estavam em "só logado"** — qualquer
pessoa autenticada criava, editava e apagava agendamento de qualquer agente. Escrita, não leitura.

Hoje são `exige_papel("administrador")`: `arquivos`, `arquivos/{nome}`, `arquivos-espelhados`,
`consumo`, `estatisticas`, `guardrails`, `log-criacao`, `agendamentos-do-gateway`, `integracoes`,
`atividade-recente` e os quatro verbos de `crons` — além das escritas que já eram.

**Continuam abertas ao colaborador, e não devem ser fechadas sem quebrar o chat:**

| rota | quem usa |
|---|---|
| `GET /agents` | a lista, **já filtrada por `_pode_ver`** — ele só enxerga os agentes dele |
| `GET /agents/{id}` | idem |
| `GET /agents/{id}/contexto` | `ContextWindowIndicator`, dentro do `ChatPage` |
| `GET /agents/{id}/atividades` | `AgentActivityCard`, dentro do `ChatPage` |

**No front a divisão é entre a página e o painel, não entre as duas rotas.** `/agents` fica aberta
ao colaborador — o mapa da frota é visão do time (quem existe, quem lidera, quem fala com quem) e
foi pedido assim. `/agents/:agentId` é `allowedRoles={["administrador"]}`.

O que separa é o **overlay**: clicar num agente abre o `AgentDetailPanel` para o admin e o
`AgentResumoPanel` para o colaborador.

⚠️ **O `AgentResumoPanel` existe para NÃO reusar o `AgentDetailPanel` com condicionais.** Aquele
tem ~1700 linhas e ~15 seções soltas (custo, crons, integrações, guardrails, sessões, usuários
recentes) — esconder seção por seção é onde se esquece uma. O painel novo só mostra o que já veio
no `GET /agents`. Se um dia precisar de mais um dado, o dado tem que vir de endpoint aberto ao
colaborador, não de um `exige_papel` afrouxado.

No roster, o clique navega para `/agents/:id` só para o admin; para o colaborador ele seleciona no
mapa. A busca global manda o colaborador para `/chat?agent=<id>` em vez de `/agents/<id>`, senão ele
clicaria num agente e seria devolvido ao chat pelo `ProtectedRoute`, o que parece defeito.

⚠️ `GET /agents` devolve `workspace`, `model` e `allowedUserIds` a quem pode ver o agente.
`systemPrompt` volta **vazio** e `tokensUsed` zerado — conferido com token de colaborador. Se algum
dia o `systemPrompt` passar a vir preenchido ali, o mapa vira vazamento.

#### Configuração em `app_settings` é global

⚠️ **`PUT`/`DELETE /configuracoes/{chave}` estavam em "só logado".** A tabela guarda **uma linha por
chave para a instalação inteira**, não por pessoa: hoje a posição do mapa neural e do mapa de times,
amanhã o que mais migrar do `localStorage`. Qualquer colaborador reescrevia qualquer chave, e o que
ele arrastasse e salvasse mudaria a tela de todo mundo.

Hoje são `administrador`; o `GET` continua aberto, porque todo mundo precisa carregar o layout. Na
tela, os botões "Salvar layout" do `NeuralMap` e do `TeamsPage` só aparecem para admin — **arrastar
continua livre**, porque é local e some ao recarregar.

⚠️ **Esconder no menu não é fechar.** Cada uma dessas rotas foi conferida com um token de
`colaborador` emitido na mão (`emitir_token(...)`), batendo na API direto — a tela some para quem
não deve ver, mas quem fecha é o `exige_papel`.

#### Senha: quem define é o administrador

⚠️ **Colaborador não troca a própria senha.** `POST /auth/trocar-senha` recusa quem não é
`administrador`, com mensagem própria em vez do "permissão insuficiente" genérico — quem esbarra
nisso está diante de um campo de senha e precisa saber para onde ir. Quem define senha de outra
pessoa é o admin, por `POST /profiles/{user_id}/senha`, que **não pede a senha atual**: quem troca
não a conhece, e exigi-la tornaria a rota inútil. O que autoriza é o papel, e por isso ele é a
defesa inteira.

Não é regra genérica de segurança, é o desenho de acesso desta empresa (decisão do Erick,
14/08/2026): a HS é fechada e as pessoas entram pelo **FortiPAM**, que guarda a credencial. Troca
por fora do cofre o deixa guardando uma senha que não abre mais nada. **Numa instalação sem cofre,
soltar a rota para todo mundo seria o certo** — não copie esta restrição sem o FortiPAM junto.

Na tela: o cartão "Alterar Senha" em Configurações → Perfil só aparece para admin; o colaborador vê
no lugar uma linha dizendo onde a senha mora. Em Usuários há o botão **Senha** por pessoa.

`needsPasswordSetup` em `use-auth.ts` é **sempre `false`** e o redirecionamento para
`/reset-password` no `ProtectedRoute` nunca dispara; `profiles.status` nasce `'active'` por default
da coluna. Ou seja, ninguém fica preso numa tela de definir senha que agora recusaria — mas se
alguém reativar aquele fluxo, precisa reativá-lo **para admin apenas**.

#### Desativar ou excluir a pessoa leva o Guardi junto (PK-15, 22/12/2026)

`app/guardi_ciclo.py`. **Desativar** barra o login primeiro (banco) e depois tira o Guardi
do gateway; a falha do gateway volta em `guardi_aviso`, nunca segura o bloqueio.
**Reativar** o traz de volta por `criar_bot`, sem regravar memória nem acesso.
**Excluir** é tudo ou nada, com o gateway por último na transação.

⚠️ **`agents.delete` apaga os arquivos por padrão** (`deleteFiles ?? true`, 2026.10.34).
Guardi que sai com a conta passa por `tirar_do_gateway`, que manda `false`.
⚠️ **`agents.create` tira o id do `name`**: crie com o id e ponha o nome por `agents.update`.

## Login com Microsoft (Entra ID)

Além de e-mail e senha, há "Entrar com Microsoft": `GET /auth/microsoft` → callback
`/auth/microsoft/callback` → front `/auth/callback` → `POST /auth/sso/exchange`, que devolve o
mesmo token do `/login`. Código em `backend/app/auth/microsoft.py` e `backend/app/auth/router.py`
(desenho copiado do DataCoreHS); variáveis `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`,
`MS_REDIRECT_URI`. ⚠️ **Não cria conta no primeiro acesso**: entra só quem já tem usuário aqui com
o mesmo e-mail. Desativar no HS.OS corta o acesso; desativar no Entra só impede logins novos.
Spec da conta admin por SSO: `docs/superpowers/specs/2026-11-25-pk04-admin-por-sso-e-limite-de-login-design.md`.

## Registro de mudanças (22/12/2026, PK-43, #2834, migração 066)

`app/registro.py` é um middleware ASGI: toda escrita de administrador que deu certo e está em `REGRAS`
vira uma linha em `registro_admin` (quem, o quê, em quem, antes e depois), lida em Analytics → Registro.
- Rota nova de administrador entra em `REGRAS` ou em `DISPENSADAS`, com o motivo: há teste que reprova.
- ⚠️ Só entram os campos declarados. Senha, chave e credencial ficam em `segredos` e saem como "alterado".
- A tabela só aceita INSERT e SELECT pela aplicação, de propósito.
- Script no gateway e banco direto não passam por aqui.

## Credencial no endereço e o registro do uvicorn (23/12/2026)

⚠️ **O que vai na URL vai para o log.** O navegador não deixa o WebSocket mandar cabeçalho, então o
token de login viaja em `/ws?token=`, e o uvicorn gravava o endereço inteiro: o log da API guardava o
token (7 dias) de quem abria o sistema. `app/log_sem_credencial.py` troca o valor por `…`; cobre também
o token da TV (`?t=`), `code`/`state` do OAuth e a assinatura de `/mcp/<nome>/{agente}/{assinatura}`,
que é fixa e não vence.
- ⚠️ O WebSocket sai em `uvicorn.error`, não em `uvicorn.access`: o filtro está nos **dois**.
- Parâmetro novo com credencial entra em `_PARAMETRO`. Quem registra `request.url.path` por conta
  própria passa por `sem_credencial()`.
- Conferir em produção sem imprimir token: `docker logs <container> 2>&1 | grep -cE 'token=[^…&" ]'` dá 0
  nas linhas posteriores ao deploy.
- Tirar o token da URL é possível (primeira mensagem do socket, ou bilhete de uso único trocado por
  `POST`), mas exige aceitar os dois jeitos enquanto houver aba antiga aberta. Não foi feito.

## Trocar a `EMAIL_CHAVE_CIFRA`

Ela fecha o refresh token do e-mail (`email_contas`), os resumos das varreduras e,
por uma chave derivada, as credenciais dos conectores (`app/credenciais.py`). Troca
sem reconectar ninguém (`app/recifra.py`, 23/12/2026):

1. Gerar a chave e guardar no cofre de senhas. ⚠️ Perdida, todo mundo reconecta o
   e-mail e as credenciais dos conectores são redigitadas.
2. No EasyPanel (`hsos-api`): a chave atual passa a `EMAIL_CHAVE_CIFRA_ANTERIOR`, a
   nova entra em `EMAIL_CHAVE_CIFRA`. Deploy.
3. Como administrador, `POST /cifra/recifrar` com `{"aplicar": false}` (só conta) e
   depois `{"aplicar": true}`. Repetir até `pode_tirar_a_anterior: true`.
4. Conferir um e-mail pelo Guardi e uma consulta a banco. Tirar a
   `EMAIL_CHAVE_CIFRA_ANTERIOR` e fazer o deploy de novo.

⚠️ `nao_abrem` maior que zero **antes** da troca é dado já perdido; se aparecer só
**depois**, a chave anterior foi colada errada: não tire nada, corrija a variável.
⚠️ Backup do banco de antes da troca só abre com a chave velha. O `.env` de quem
desenvolve também precisa da nova.
