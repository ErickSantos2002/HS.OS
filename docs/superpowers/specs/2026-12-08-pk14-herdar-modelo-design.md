# PK-14 — "Herdar o modelo" que funciona (design curto)

08/12/2026. Cartão TaskHS 2805 (Onda 1 · Confiança nos agentes). Item 08-37 da
análise de 23/11 (`~/projetos/analise-dnos-2026-11/`).

## Por quê

Na edição do agente, escolher **"Padrão do Gateway"** não faz nada: o front zera
`form.model` e então não manda `model` no PATCH; a tela diz "Agente atualizado"
e nem o banco nem o gateway mudam. Hoje todos os agentes têm o mesmo modelo do
padrão, então ninguém está preso — mas numa troca de padrão (como a ida para a
DeepSeek) cada agente teria de ser trocado um a um, e quem o admin "desfixou"
continuaria fixo sem ninguém saber.

## Escopo

- Escolher "Padrão do Gateway" desfixa de verdade: o gateway perde a chave
  `model` do agente (passa a herdar `agents.defaults.model`) e o banco grava
  `model = NULL`.
- **Fora:** cadeia de reservas (primário + fallbacks). Decisão do Erick na
  análise (item 04-7, ❌): "sem modelo reserva: só alerta de saldo e o motivo da
  falha na tela" — a reserva só protege com um segundo provedor, que é custo e
  LGPD. Fora também: normalizar os 30 agentes de uma vez e o Guardi nascer sem
  modelo fixo (o template do Guardi é o PK-17).

## Abordagens

1. **`config.patch` removendo a chave (escolhida).** O `agents.update` recusa
   `null` e `""` (`model` é `NonEmptyString`), então só o patch limpa. O caminho
   já existe: `_trocar_modelo` reescreve a lista por `agentes_config.patch_da_lista`,
   que na 10.34 vira merge patch — chave ausente sai como `model: null`, que o
   RFC 7396 apaga. Confere na releitura (`aplicar_patch(conferir=...)`).
2. Gravar o modelo do padrão no agente. Parece herdar, mas fixa de novo: na
   próxima troca de padrão o agente fica para trás. Recusada.

## O desenho

- Front (`AgentEditDrawer`): quando o modelo muda para "Padrão do Gateway",
  manda `model: null` no PATCH; sem mudança, continua sem mandar.
- Back (`PATCH /agents/{id}`): `model` presente e vazio (`null`/`""`) →
  `_desfixar_modelo(oid)` em vez de `agents.update` — **gateway primeiro**,
  502 se recusar e nada muda; depois `agent_profiles.model = NULL`. Agente já
  sem chave = nada a fazer no gateway. Nome no mesmo PATCH continua indo pelo
  `agents.update`.
- Teste: o patch montado tira a chave do agente e só dele; o conferir exige a
  chave ausente; o PATCH com `model: null` não chama `agents.update` com model.
- Changelog: correção (patch).

## Produção

Deploy (fim do dia, junto). Sem migração, sem escrita no gateway fora da tela.
Conferência: desfixar um agente de teste? Não — conferir com um agente real
pela tela só com o Erick, e reler `agents.entries.<id>` sem `model`.
