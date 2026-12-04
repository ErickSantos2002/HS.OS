# Plano — upgrade do OpenClaw para a 2026.10.34

Spec: `docs/superpowers/specs/2026-12-04-upgrade-openclaw-design.md`.
Branch: `upgrade-openclaw-2026-10`. Regra de ordem: **tudo que vai ao ar antes do
upgrade tem que funcionar na 2026.7.1 também** — o código muda primeiro, o
gateway depois.

## Fase A — código compatível com as duas versões (antes do upgrade)

1. **`app/gateway/agentes_config.py`** — um lugar só que sabe que a config tem
   `agents.list` (7.1) ou `agents.entries` (10.34):
   - `agentes(cfg) -> list[dict]` (sempre com `id`), `agente(cfg, id)`.
   - `patch_da_lista(cfg, nova_lista) -> dict`: no formato `list` devolve
     `{"agents": {"list": ...}}` como hoje; no `entries`, um patch por agente
     com `null` para chave removida (merge patch apaga com `null` — conferido no
     ensaio) e `null` para agente que saiu.
   - Testes: as duas formas, remoção de chave, agente novo, agente removido.
2. Trocar as leituras/escritas diretas de `agents.list` por esse módulo:
   `routers/agents.py`, `routers/integracoes.py`, `routers/skills.py`,
   `routers/bots_pessoais.py`, `routers/llm.py`, `gateway/client.py`
   (`teto_do_agente`).
3. **Arquivos dos agentes** (`gateway/client.py` é onde mora o protocolo):
   - teto do `USER.md` = 4.000 em `excede_o_teto` (vale nas duas versões: na
     7.1 é só ficar abaixo).
   - `TOOLS.md`/`HEARTBEAT.md`: quem grava passa a gravar a seção no
     `AGENTS.md` (template do Guardi, Midas); o `PUT /agents/{id}/arquivos/{nome}`
     e a exportação toleram a ausência.
   - Bloco `hsos:time` sai do `USER.md` e vai para o `AGENTS.md`
     (`time_da_empresa.py`), removendo do `USER.md` na mesma gravação.
4. Scripts de gateway (`scripts/*.py`) usando o mesmo módulo.
5. Suíte do backend verde; conferidor contra o ensaio 10.34 **e** 7.1.

## Fase B — texto dos agentes (antes do upgrade, na 7.1)

1. Regravar o bloco do time (sai do `USER.md`, entra no `AGENTS.md`) nos 28.
2. `USER.md` da nina e do atlas ainda passa de 4.000 sem o bloco: mover a seção
   excedente para o `AGENTS.md`.
3. HEARTBEAT do Midas → seção no `AGENTS.md`.
4. Conferir perguntando (regra dos sete).

## Fase C — janela do upgrade (produção, com o Erick avisado)

Script `vps-gateway/upgrade/` com ensaio e `--aplicar`:
1. parar o gateway; `tar` de `/root/.openclaw` + snapshot restic;
2. Node 24.22+; `npm i -g openclaw@2026.10.34`;
3. `openclaw doctor --fix --non-interactive` (com rede — plugin DeepSeek);
4. patch pós-upgrade: `deny` das ferramentas novas (lista do ensaio),
   dreaming desligado, `agents.defaults.bootstrapMaxChars` 40.000;
5. subir; `conferir-contrato-gateway.py` só leitura; `tools.effective` de midas,
   nina e um Guardi; perguntar a um agente;
6. volta documentada: `npm i -g openclaw@2026.7.1-2` + restaurar o `tar`.

## Fase D — documentação

`CLAUDE.md` (regra dos sete vira regra dos cinco; teto do `USER.md`),
`docs/claude/gateway-operacao.md`, changelog.
