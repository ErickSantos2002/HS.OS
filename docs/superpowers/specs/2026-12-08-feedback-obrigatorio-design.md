# Feedback obrigatório dos colaboradores (HS.OS e Guardi) — design

08/12/2026. Cartão TaskHS 2873. Pedido do Erick.

> ⚠️ **Mudou na véspera da abertura (08/12, à tarde):** a nota única de 0 a 10
> virou **cinco afirmações por pesquisa, de 1 a 5**, mais o comentário
> obrigatório como "O que mais melhoraria?". Motivo, do Erick: uma nota só não
> diz *o que* foi bom ou ruim. Migração `055` (`nota` → `notas smallint[5]`),
> textos e ordem em `PERGUNTAS` (`frontend/src/lib/feedback.ts`), médias por
> pergunta em Configurações → Feedback. Onde este documento fala em "nota 0–10",
> leia as cinco notas.

## Por quê

Não há registro do que os colaboradores acham do HS.OS e do Guardi. Uma rodada
de pesquisa, obrigatória, dá a nota de todo mundo e um comentário que explica a
nota — o ponto de partida para decidir o que melhorar.

## Decisões do Erick (08/12)

- Duas pesquisas separadas: **HS.OS** e **Guardi**. Cada uma: nota **0 a 10** e
  comentário **obrigatório, mínimo 20 caracteres**.
- **Uma rodada só** (nova rodada = nova chave de rodada, à mão).
- **2 dias de aviso, depois bloqueio.** HS.OS: o sistema inteiro trava até
  responder a do HS.OS. Guardi: a conversa com o Guardi trava até responder a do
  Guardi.
- **Identificado**: o admin vê quem deu cada nota.
- **Fora da obrigação: Nicholson e Erick.**

## Decisões do Claude (revisáveis)

- **O Guardi bloqueado só deixa de RECEBER mensagem da pessoa.** Lembretes,
  varreduras, recados e repasses continuam chegando — bloquear o trabalho
  automático faria a pessoa perder aviso por não ter respondido pesquisa.
- **A trava do Guardi é no servidor também** (423 em `POST /conversations/{id}`,
  `/send` e `/comando` quando o agente é o Guardi DELA); a do HS.OS é só na tela
  (um modal sem fechar). Fechar o sistema inteiro no servidor exigiria tocar
  todas as rotas, e quem burlar a tela de propósito não é o caso a proteger.
- Quem não tem Guardi recebe só a do HS.OS.
- O aviso dos 2 dias: faixa no topo (HS.OS) e faixa acima da caixa de mensagem
  na conversa com o Guardi, ambas com "Responder agora".
- A rodada é ligada por `app_settings.feedback` = `{rodada, inicio, aviso_dias,
  isentos}`. Ausente = desligado. O `inicio` é gravado quando o Erick mandar
  ligar (depois do deploy), não no deploy.
- Resultado: aba **Feedback** em Configurações, só admin — média por pesquisa,
  cada resposta (nome, nota, comentário, data) e quem ainda não respondeu.

## Abordagens

1. **Estado calculado no servidor, um endpoint `GET /feedback/estado`
   (escolhida).** A tela só desenha `ok | aviso | bloqueado` por pesquisa; a
   regra (isento, respondido, prazo) mora num lugar testável.
2. Regra no front com a config inteira. Duplicaria a regra do servidor (que
   precisa dela para o 423 do Guardi) e expõe a lista de isentos.

## Anti-objetivos

- Bloquear o Nicholson ou o Erick.
- Comentário de 20 espaços passar (conta depois do `strip`).
- Responder duas vezes a mesma pesquisa (único por pessoa, pesquisa e rodada).
- O Guardi parar de mandar lembrete por causa da pesquisa.
