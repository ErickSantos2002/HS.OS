"""Regras puras da varredura do Guardi: dias úteis, horários, tetos e novidade.

Sem banco e sem relógio próprio: quem chama passa o "agora". A aritmética é em
hora local (America/Sao_Paulo); só o retorno de `horario` vai para UTC, que é
como o banco guarda o agendamento.
"""
import re
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

FUSO = ZoneInfo("America/Sao_Paulo")

TETO_RESUMO = 4000
TETO_PEDIDAS_DIA = 2
# Varreduras rodando ao mesmo tempo (por worker; ver SQL_RESERVAR).
TETO_SIMULTANEO = 3
INTERVALO_PEDIDAS = timedelta(minutes=30)
ADIAMENTO = timedelta(minutes=2)
ADIAMENTO_MAX = timedelta(minutes=30)
# Passou deste horário local sem rodar, a varredura é pulada: manhã velha à
# tarde mostraria número de manhã como se fosse de agora.
# A semana financeira do Midas é para a manhã do primeiro dia útil: chegando à
# tarde, o caixa "dos próximos 7 dias" já é outro.
# As pendências do Financeiro (30/11/2026): o turno do Midas até as 11:00, como a
# situação do dia; o repasse ao Guardi do setor até o meio-dia — depois disso o
# "vencido desde o último dia útil" já não é o da manhã de quem vai dar baixa.
LIMITE = {"manha": time(12), "tarde": time(17), "quadro": time(11),
          "financeiro": time(11), "financeiro_setor": time(11),
          "financeiro_repasse": time(12),
          # Vigia do Radar (07/12/2026): "o que saiu desde ontem" das 07:30
          # chegando ao meio-dia já é outra coisa.
          "radar_diario": time(10), "radar_semanal": time(10)}
SISTEMAS = {"taskhs", "hsgrowth", "email"}
# Saíram da varredura; o Guardi de sessão antiga ainda pode mandá-los, e a chave
# é descartada em silêncio (`sem_aposentados`). ⚠️ GestorHS (23/11/2026): a OS
# lá não tem responsável, então "minhas OS" não existe — cada Guardi inventava
# um número ou declarava falha. Ver `test_gestorhs_saiu_da_varredura`.
APOSENTADOS = {"gestorhs"}

# 08:10, não 08:00: às 08:00 o Midas está no resumo do Erick, que é a MESMA
# sessão do turno do setor (spec 2026-11-30).
_PADRAO = {"manha": time(7, 30), "tarde": time(13, 30), "quadro": time(8, 30),
           "financeiro": time(8), "financeiro_setor": time(8, 10),
           "radar": time(7, 30)}
_HORA = re.compile(r"^([0-9]{1,2}):([0-9]{2})\Z")
_CHAVE = re.compile(r"^[a-z0-9_]{1,30}\Z")
_MAX_CHAVES = 8
# O formato que o Guardi copia. Vai na descrição da ferramenta e na recusa.
EXEMPLO_NUMEROS = ('{"taskhs": {"abertas": 4, "atrasadas": 0, "sem_prazo": 4}, '
                   '"hsgrowth": {"tarefas_atrasadas": 1, "cards_parados": 1}, '
                   '"email": {"nao_lidos_3d": 4}, "falhas": []}')


def _pascoa(ano: int) -> date:
    """Algoritmo de Meeus/Jones/Butcher (calendário gregoriano)."""
    a, b, c = ano % 19, ano // 100, ano % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    mes = (h + l - 7 * m + 114) // 31
    dia = (h + l - 7 * m + 114) % 31 + 1
    return date(ano, mes, dia)


def feriados(ano: int) -> set[date]:
    """Feriados nacionais: fixos mais os que andam com a Páscoa."""
    fixos = {(1, 1), (4, 21), (5, 1), (9, 7), (10, 12), (11, 2), (11, 15),
             (11, 20), (12, 25)}
    r = {date(ano, m, d) for m, d in fixos}
    p = _pascoa(ano)
    for dias in (-48, -47, -2, 60):  # Carnaval seg/ter, Sexta Santa, Corpus Christi
        r.add(p + timedelta(days=dias))
    return r


def dia_util(d: date) -> bool:
    return d.weekday() < 5 and d not in feriados(d.year)


def primeiro_dia_util_da_semana(d: date) -> bool:
    """É útil e nenhum dia antes dele na mesma semana ISO é útil.

    Semana de Carnaval: segunda e terça são feriado, o primeiro é a quarta.
    """
    if not dia_util(d):
        return False
    return not any(dia_util(d - timedelta(days=k)) for k in range(1, d.weekday() + 1))


# Dia do mês a partir do qual o mês anterior está lançado o bastante para fechar.
# Medido em 19/11/2026 (do que hoje está lançado, quanto já existia): no dia 15 do
# mês seguinte, setembro 1,1% e outubro 82,7%; no dia 25, 91,6% e 100%. O "tudo
# até o dia 15" do Financeiro não se cumpre — por isso 25, não 16.
DIA_DO_FECHAMENTO = 25


def dia_do_fechamento(d: date) -> bool:
    """É o 1º dia útil a partir do dia 25 do mês: o dia do fechamento do mês anterior."""
    if d.day < DIA_DO_FECHAMENTO or not dia_util(d):
        return False
    return not any(dia_util(date(d.year, d.month, k)) for k in range(DIA_DO_FECHAMENTO, d.day))


@dataclass(frozen=True)
class Config:
    ligada: bool
    manha: time
    tarde: time
    quadro: time
    financeiro: time = _PADRAO["financeiro"]
    financeiro_setor: time = _PADRAO["financeiro_setor"]
    radar: time = _PADRAO["radar"]
    # user_id → data ISO em que a pessoa pediu para sair (04/12/2026, ver `a_pedido`).
    a_pedido: dict = field(default_factory=dict)


_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def a_pedido(valor) -> dict:
    """Quem pediu para não receber a varredura: `{user_id: "AAAA-MM-DD"}`.

    ⚠️ 04/12/2026: a Lara pediu ao Guardi (26/11) para parar. Ele obedecia
    respondendo `NO_REPLY` a todo disparo, sem registrar, e o quadro da Nina a
    dava como "o Guardi não registrou" seis dias úteis seguidos — o CEO pediu
    investigação de uma falha que era vontade dela. Quem está aqui não tem
    varredura semeada nem disparada, e o quadro diz o motivo. Chave que não é
    UUID é descartada; data ruim vira "" (o quadro omite o "desde")."""
    if not isinstance(valor, dict):
        return {}
    saida = {}
    for k, v in valor.items():
        if isinstance(k, str) and _UUID.match(k.lower()):
            try:
                saida[k.lower()] = date.fromisoformat(v).isoformat()
            except (TypeError, ValueError):
                saida[k.lower()] = ""
    return saida


def _parse(valor, padrao: time) -> time:
    m = _HORA.match(valor) if isinstance(valor, str) else None
    if not m or int(m.group(1)) > 23 or int(m.group(2)) > 59:
        return padrao
    return time(int(m.group(1)), int(m.group(2)))


def config(valor) -> Config:
    """Lê a chave `varredura` de app_settings; ausente ou ruim = desligada."""
    v = valor if isinstance(valor, dict) else {}
    return Config(
        ligada=v.get("ligada") is True,
        manha=_parse(v.get("manha"), _PADRAO["manha"]),
        tarde=_parse(v.get("tarde"), _PADRAO["tarde"]),
        quadro=_parse(v.get("quadro"), _PADRAO["quadro"]),
        financeiro=_parse(v.get("financeiro"), _PADRAO["financeiro"]),
        financeiro_setor=_parse(v.get("financeiro_setor"), _PADRAO["financeiro_setor"]),
        radar=_parse(v.get("radar"), _PADRAO["radar"]),
        a_pedido=a_pedido(v.get("a_pedido")),
    )


def horario(cfg: Config, tipo: str, dia: date) -> datetime:
    """Hora agendada do tipo (manha/tarde/quadro/financeiro) naquele dia, em UTC."""
    if tipo not in _PADRAO:
        raise ValueError(f"tipo sem horário: {tipo!r}")
    h = getattr(cfg, tipo)
    return datetime.combine(dia, h, tzinfo=FUSO).astimezone(timezone.utc)


def velha(tipo: str, proximo_em: datetime, agora: datetime) -> bool:
    """Já passou do limite local daquele dia? A pedida nunca envelhece."""
    limite = LIMITE.get(tipo)
    if limite is None:
        return False
    dia = proximo_em.astimezone(FUSO).date()
    return agora >= datetime.combine(dia, limite, tzinfo=FUSO)


def pode_pedir(pedidas_hoje: list[datetime], agora: datetime) -> tuple[bool, str]:
    if len(pedidas_hoje) >= TETO_PEDIDAS_DIA:
        return False, f"Já foram {TETO_PEDIDAS_DIA} varreduras pedidas hoje para essa pessoa."
    if pedidas_hoje and agora - max(pedidas_hoje) < INTERVALO_PEDIDAS:
        min_ = int(INTERVALO_PEDIDAS.total_seconds() // 60)
        return False, f"A última pedida foi há menos de {min_} minutos."
    return True, ""


def validar_numeros(n: dict) -> dict:
    """Recusa o que foge da forma, com o exemplo — nunca descarta em silêncio.

    ⚠️ Até 16/11/2026 chave desconhecida era descartada: na 1ª varredura real o
    Guardi mandou outro formato e gravou `{}`, sem aviso. Recusando, ele corrige.
    """
    exemplo = f" Exemplo: {EXEMPLO_NUMEROS}"
    if not isinstance(n, dict):
        raise ValueError("`numeros` deve ser um objeto com um item por sistema." + exemplo)
    desconhecidos = sorted(k for k in n if k != "falhas" and k not in SISTEMAS)
    if desconhecidos:
        raise ValueError(f"`numeros` só aceita {sorted(SISTEMAS)} e `falhas`; veio "
                         f"{desconhecidos}." + exemplo)
    saida: dict = {}
    for sis, val in n.items():
        if sis == "falhas":
            if not isinstance(val, list) or not all(isinstance(s, str) and s in SISTEMAS for s in val):
                raise ValueError(f"`falhas` deve listar só sistemas conhecidos: {sorted(SISTEMAS)}.")
            saida["falhas"] = list(val)
        elif sis in SISTEMAS:
            if not isinstance(val, dict):
                raise ValueError(f"`{sis}` deve ser um objeto de contagens.")
            if len(val) > _MAX_CHAVES:
                raise ValueError(f"`{sis}` aceita no máximo {_MAX_CHAVES} contagens.")
            for k, c in val.items():
                if not isinstance(k, str) or not _CHAVE.match(k):
                    raise ValueError(f"Nome de contagem inválido em `{sis}`: {k!r} (use a-z, 0-9 e _, até 30).")
                if isinstance(c, bool) or not isinstance(c, int) or c < 0:
                    raise ValueError(f"`{sis}.{k}` deve ser um inteiro maior ou igual a zero.")
            saida[sis] = dict(val)
    if not any(k in SISTEMAS for k in saida) and not saida.get("falhas"):
        raise ValueError("`numeros` veio vazio: informe as contagens de cada sistema que você "
                         "leu (ou o sistema em `falhas`)." + exemplo)
    return saida


def novidade(manha: dict | None, tarde: dict) -> tuple[bool, list[str]]:
    """A tarde trouxe algo que a manhã não tinha?

    Sistema que falhou à tarde não gera novidade (não sabemos). Sistema que
    falhou de manhã e voltou só conta se voltou com pendência: voltar com zero
    não é fato novo, é só a manhã que faltou.
    """
    if manha is None:
        return True, ["primeira do dia"]
    falhou_manha = set(manha.get("falhas") or [])
    falhou_tarde = set(tarde.get("falhas") or [])
    frases: list[str] = []
    for sis in sorted(SISTEMAS):
        if sis in falhou_tarde or sis not in tarde:
            continue
        novas = tarde[sis]
        if sis in falhou_manha:
            if any(v > 0 for v in novas.values()):
                frases.append(f"{sis}: voltou a responder, com pendências")
            continue
        antigas = manha.get(sis) or {}
        for k, v in sorted(novas.items()):
            antes = antigas.get(k, 0)
            if v > antes:
                frases.append(f"{sis}.{k}: {antes} → {v}")
    return bool(frases), frases


# Sistema ligado no Guardi (`agent_profiles.sistemas_ligados`) → chave em `numeros`.
_LIGADO_PARA_CHAVE = {"taskhs": "taskhs",
                      "hsgrowth": "hsgrowth", "hsgrowth_servicos": "hsgrowth"}


def chaves_ligadas(ligados: list[str] | None, email_ligado: bool) -> list[str]:
    """As chaves de `numeros` que este Guardi alcança (o resto é "não ligado")."""
    chaves = {_LIGADO_PARA_CHAVE[s] for s in (ligados or []) if s in _LIGADO_PARA_CHAVE}
    if email_ligado:
        chaves.add("email")
    return sorted(chaves)


def sistemas_faltando(numeros: dict, ligados: list[str], email_ligado: bool) -> list[str]:
    """Os sistemas da varredura que o Guardi tem e não contou nem pôs em `falhas`.

    ⚠️ Na 2ª varredura real (16/11/2026) o Guardi pulou CRM e GestorHS em
    silêncio; o quadro da Nina mostraria a pessoa "sem pendência" ali.
    """
    esperados = set(chaves_ligadas(ligados, email_ligado))
    vieram = {k for k in numeros if k in SISTEMAS} | set(numeros.get("falhas") or [])
    return sorted(esperados - vieram)


def sem_aposentados(numeros: dict) -> dict:
    """Tira de `numeros` (contagens e `falhas`) os sistemas que saíram da
    varredura. Devolve cópia; forma ruim segue para `validar_numeros`."""
    if not isinstance(numeros, dict):
        return numeros
    limpo = {k: v for k, v in numeros.items() if k not in APOSENTADOS}
    if isinstance(limpo.get("falhas"), list):
        limpo["falhas"] = [s for s in limpo["falhas"] if s not in APOSENTADOS]
    return limpo


def separar_nao_ligados(numeros: dict, ligados: list[str] | None,
                        email_ligado: bool) -> tuple[dict, list[str]]:
    """Tira de `numeros` (contagens e `falhas`) os sistemas que este Guardi NÃO
    alcança; devolve o que sobrou e o que foi tirado.

    ⚠️ 1º dia automático (17–18/11/2026): 14 de 19 Guardis puseram `hsgrowth`
    em `falhas` sem ter o HSGrowth ligado, e o quadro da Nina lia "CRM fora"
    para 14 pessoas. Dois mandaram contagem do HSGrowth, que ferramenta deles
    nenhuma devolve. A instrução já dizia para não tentar — não adiantou, então
    quem decide é o servidor. Forma ruim (chave desconhecida, `falhas` que não é
    lista) segue intacta para `validar_numeros` recusar com o exemplo.
    """
    alcance = set(chaves_ligadas(ligados, email_ligado))
    falhas = numeros.get("falhas")
    fora = {k for k in numeros if k in SISTEMAS and k not in alcance}
    if isinstance(falhas, list):
        fora |= {s for s in falhas if isinstance(s, str) and s in SISTEMAS and s not in alcance}
    if not fora:
        return numeros, []
    limpo = {k: v for k, v in numeros.items() if k not in fora}
    if isinstance(falhas, list):
        limpo["falhas"] = [s for s in falhas if s not in fora]
    return limpo, sorted(fora)


# Como o turno autônomo da varredura começa (ver `disparo.mensagem`). O
# `/recuperar` usa para reconhecer a janela no histórico do gateway.
CABECALHOS_VARREDURA = ("[Varredura da manhã — ", "[Conferência da tarde — ",
                        "[Varredura pedida pela Nina — ", "[Quadro da equipe para ",
                        "[Semana financeira — ", "[Situação financeira — ",
                        "[Pendências do Financeiro — ", "[Repasse do Midas — ",
                        "[Resposta ao seu pedido — ", "[Registro da varredura — ",
                        "[Vigia do Radar — ", "[Recado de ", "[Resposta ao recado — ")
