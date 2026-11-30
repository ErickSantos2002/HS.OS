# Pendências do Financeiro — o Midas avisa o setor pelo Guardi

30/11/2026 · decisão do Erick na conversa · escopo do conteúdo escolhido por ele
("só pendências").

## Por quê

O Midas manda todo dia útil, às 08:00, a situação financeira ao Nicholson e ao
Erick. Metade do que ela aponta é trabalho do **Financeiro** — contas a pagar sem
baixa, vencidos novos a conferir, cobrança fora do padrão — e quem está no
Financeiro hoje é o **Leandro** e a **Lidisay**. Eles não falam com o Midas; leem o
próprio Guardi. Nas palavras do Erick: *"se eles não receberem isso do Midas, é
como se eles não fossem avisados."*

Sucesso: todo dia útil de manhã, Leandro e Lidisay recebem no Guardi (com push) as
pendências do setor, com os mesmos números que o Midas mostra ao CEO, e podem
responder ao Guardi pedindo o detalhe ("me mostra as 37 contas").

## O que entra e o que não entra (escolha do Erick)

**Entra — só pendência operacional do setor:**

- alertas da skill `alertas-financeiros` dos tipos `pagar_vencido_sem_baixa`,
  `cliente_virou_inadimplente` e `faturamento_recorrente_nao_emitido`;
- vencidos novos a receber desde o último dia útil (consulta "Situação do dia",
  skill `contas-receber`), com o lembrete de que a baixa é manual;
- às segundas (1º dia útil da semana), o que o `calendario-financeiro` marca para a
  semana — **sem** dividendos/retirada de sócios.

**Não entra:** faturamento, meta e projeção; caixa (`caixa_apertado`, tabela de 7
dias, `importacao_lancada`, `projecao_desatualizada`); resultado do mês, DRE,
margem, fechamento (`mes_fechou_em_prejuizo`); dívida e dividendos.

## Restrições que moldam o desenho

- **O Midas tem trava nominal**: dado financeiro só ao Nicholson e ao Erick, pelo
  `id` da sessão (`app/pessoas_chave.py`). Turno do Midas na sessão do Leandro seria
  recusado — e deve continuar sendo. O Midas não passa a atender ninguém novo.
- **Guardi não fala com agente** (`sessions_send` negado, de propósito). Quem leva o
  texto de um ao outro é o servidor.
- **Porta única** do trabalho autônomo: `disparador_lembretes` → etapa da
  varredura → `disparar_turno`. Nada de laço novo nem `chat.send` paralelo.
- Os três limites do Erick: não atrapalhar o que funciona (o resumo do CEO não muda),
  não piorar eficiência, gastar o mínimo.

## Abordagens

1. **Midas escreve, servidor repassa ao Guardi (escolhida).** Um turno do Midas por
   dia, com instrução própria do setor; o servidor grava o texto como recado na
   conversa de cada destinatário com o Guardi dele (push pelo trigger) e abre um
   turno curto do Guardi só para ele ter o texto na sessão e conseguir detalhar
   depois. Números saem das consultas prontas do Midas — mesma régua do CEO.
2. **Cada Guardi monta as pendências sozinho pelo DataCore.** Sem tocar no Midas,
   mas com régua diferente: os números do Financeiro divergiriam dos do CEO, e
   Guardi fazendo conta é o defeito que já custou caro aqui. Descartada.
3. **Recortar a mensagem do CEO** (bloco marcado que o servidor separa). Mexe no
   resumo que funciona e depende de o modelo marcar o bloco certo. Descartada.

## Desenho

### Dois tipos novos na fila `varreduras`

| tipo | agente | user_id | quando |
|---|---|---|---|
| `financeiro_setor` | `midas` | o Erick (`ERICK_ID`) | dia útil, 08:10, limite 11:00 |
| `financeiro_repasse` | Guardi do destinatário | o destinatário | semeado quando o setor é entregue |

- **Migração `048`** amplia o `varreduras_tipo_check` com os dois tipos (aplicada
  ANTES do deploy; a semeadura do setor roda em savepoint, como a `040`).
- **Por que a sessão do Erick:** o Midas só fala com Nicholson e Erick, e o Erick é
  quem confere o Midas. A resposta fica na conversa dele com o Midas — é a cópia de
  conferência do que foi ao Financeiro. Não abre a trava a ninguém.
- **08:10, não 08:00:** às 08:00 o Midas está no resumo do Erick, na mesma sessão;
  o adiamento por turno aberto resolveria, mas 08:10 evita a espera.

### O turno do Midas (`financeiro_setor`)

- Zera a sessão antes (como o `financeiro`, mesma razão: não copiar o resumo de
  outro dia — aqui, nem o do CEO de minutos antes).
- Cabeçalho `[Pendências do Financeiro — para o Guardi do setor]` e instrução fixa
  (`_SETOR` em `disparo.py`): rodar `alertas-financeiros` e usar SÓ as linhas dos três
  tipos permitidos; vencidos novos da "Situação do dia"; às segundas, o calendário
  sem dividendos; "o texto vai para quem dá baixa e cobra: diga o que fazer, não o
  que significa para o caixa"; nenhum número fora das consultas; nada de faturamento,
  caixa, resultado, dívida, dividendos; sem página pública.
- Ponteiro curto no `AGENTS.md` do Midas (template `app/agentes/midas.py`) dizendo
  que esse turno é do sistema, decidido pelo Erick, e o que pode entrar — sem ele o
  Midas pode ler "vai para outras pessoas" como tentativa de abrir a trava. **Medir o
  teto antes** de gravar.
- Coleta: quando a resposta é gravada (`_quadro_entregue`), a linha vira `entregue`,
  o texto vai **cifrado** para `resumo_cifrado` (`app/email/cifra.py`, como o resumo
  do Guardi) e o servidor semeia um `financeiro_repasse` por destinatário, com
  `proximo_em = agora`. Resposta vazia não semeia nada.

### O repasse (`financeiro_repasse`)

Disparado pela mesma etapa, com a mesma posse por carimbo e o mesmo adiamento por
turno aberto. Válido só se: destinatário ativo, ainda em `destinatarios`, e
`agent_id` ainda é o Guardi dele. Então:

1. **Recado** na conversa destinatário × Guardi:
   `💰 Pendências do Financeiro — do Midas` + o texto do Midas, verbatim. É o recado
   que leva o push (trigger `trg_push_pendente`). Gravado e marcado `entregue` na
   mesma transação — o aviso chega mesmo com o gateway fora.
2. **Turno do Guardi**, prefixo `hsos-varredura-`, com o mesmo texto como dado
   externo e a instrução: *"seu dono acabou de receber isto do Midas; não repita;
   responda só `NO_REPLY`; se ele perguntar depois, detalhe pelo DataCore"*. O
   `NO_REPLY` de run de varredura já não grava nada. Falha do turno é log: o
   recado já foi.

Por que recado verbatim + turno mudo, e não o Guardi reescrevendo: o número chega
exato (o Guardi não reescreve conta) e o Guardi ainda fica sabendo do que se trata.

### Configuração

Chave `app_settings` `pendencias_financeiro` = `{ligado, destinatarios: [user_id]}`;
ausente = desligado. Script `backend/scripts/pendencias-financeiro.py --mostrar |
--ligar <email>... | --desligar` (ensaio sem `--aplicar`), no padrão do
`avisos-ausencia.py`. Liga com Leandro e Lidisay. Destinatário sem Guardi é recusado
pelo script.

## Custo

+1 turno do Midas por dia útil (do tamanho do resumo de hoje) e +1 turno curto
(`NO_REPLY`) por destinatário. Nenhum chamado novo a sistema externo.

## Fora do escopo

- Leandro e Lidisay falarem com o Midas.
- Repasse da tarde ou de alertas ao longo do dia.
- Confirmação de leitura/"feito" pelo destinatário.

## Conferência

- Testes puros: mensagem do setor (sem as palavras proibidas da instrução, com os
  três tipos), semeadura só em dia útil, repasse válido/ inválido.
- Em produção, depois do deploy: ligar Leandro e Lidisay e **conferir a 1ª manhã**: linha
  `financeiro_setor` `entregue`, dois `financeiro_repasse` `entregue`, o texto na
  conversa do Erick com o Midas sem faturamento/caixa, e perguntar ao Guardi de um
  deles algo que só o texto responde.
- ⚠️ O DataCore do Leandro e da Lidisay aplica o papel deles: se o login deles não
  vê contas a pagar, o detalhe pelo Guardi falha — conferir no primeiro dia.

## Decisões minhas (o Erick pode corrigir)

- Sessão do Erick para o turno do Midas; 08:10; texto verbatim + turno mudo; chave
  em `app_settings`; calendário sem dividendos.
