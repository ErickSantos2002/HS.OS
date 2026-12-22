"""O "Sobre você" do Guardi (PK-35, #2826): o que a pessoa conta, a hora do
resumo da manhã e o silêncio das notificações.

O texto vai para o `USER.md` do Guardi dela, entre marcas, só quando a pessoa
salva. ⚠️ Não muda o que ele pode fazer sozinho: escrever em sistema continua
saindo por cartão, garantido no servidor.

⚠️ Tudo aqui tolera a falta da migração 063: sem a tabela, ninguém tem
combinado e o sistema segue no horário padrão.
"""
import logging
from datetime import datetime, time

import asyncpg

from app.bots_pessoais import _linha, _primeiro_nome
from app.varredura.regras import FUSO

logger = logging.getLogger(__name__)

INICIO = "<!-- hsos:combinado -->"
FIM = "<!-- hsos:combinado:fim -->"
CAMPOS = {"chamar_de": 40, "carteira": 200, "estilo": 200}
RESUMO_DE, RESUMO_ATE = time(6), time(8)

SUGESTAO = (
    " **Só nesta mensagem**, depois do cardápio, acrescente uma linha contando que ele pode dizer como "
    "prefere ser atendido (como chamá-lo, a carteira dele, o estilo de resposta e o horário deste resumo) "
    "em Configurações → Perfil → \"Sobre você\". Não conta como a sua oferta do dia, e não repita depois."
)

SQL_LER = "SELECT * FROM public.guardi_combinado WHERE user_id = $1::uuid"

SQL_SALVAR = """
    INSERT INTO public.guardi_combinado
           (user_id, chamar_de, carteira, estilo, resumo_hora, silencio_de, silencio_ate)
    VALUES ($1::uuid, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (user_id) DO UPDATE SET
           chamar_de = EXCLUDED.chamar_de, carteira = EXCLUDED.carteira, estilo = EXCLUDED.estilo,
           resumo_hora = EXCLUDED.resumo_hora, silencio_de = EXCLUDED.silencio_de,
           silencio_ate = EXCLUDED.silencio_ate, atualizado_em = now()
"""

# A linha já semeada anda para a hora da pessoa. Só a que ninguém tocou ainda:
# em disparo ou adiada por turno aberto, a hora já é outra coisa.
SQL_ACERTAR_HORA = """
    UPDATE public.varreduras v
       SET proximo_em = ($1::date + g.resumo_hora) AT TIME ZONE 'America/Sao_Paulo'
      FROM public.guardi_combinado g
     WHERE g.user_id = v.user_id AND g.resumo_hora IS NOT NULL
       AND v.dia = $1::date AND v.tipo = 'manha' AND v.status = 'agendada'
       AND v.disparando_em IS NULL AND v.turno_pendente_desde IS NULL
       AND v.proximo_em <> ($1::date + g.resumo_hora) AT TIME ZONE 'America/Sao_Paulo'
"""

SQL_SUGERIR = """
    INSERT INTO public.guardi_combinado (user_id, sugerido_em) VALUES ($1::uuid, now())
    ON CONFLICT DO NOTHING RETURNING true
"""


def limpar(campos: dict) -> dict:
    """Cada campo vira UMA linha curta: ele entra no prompt de sistema do bot."""
    return {c: _linha(campos.get(c), teto) for c, teto in CAMPOS.items()}


def bloco(c: dict, nome: str) -> str:
    """O trecho do `USER.md`, ou "" se a pessoa não contou nada."""
    linhas = [f"- **{rotulo}:** {c[campo]}" for campo, rotulo in (
        ("chamar_de", "Como me chamar"), ("carteira", "Minha carteira e região"),
        ("estilo", "Como prefiro as respostas")) if c.get(campo)]
    if not linhas:
        return ""
    return "\n".join([
        INICIO, "## Sobre você", "",
        f"{_primeiro_nome(nome)} escreveu isto em Configurações → Perfil. Sigo sem comentar; quem muda é "
        "a própria pessoa, lá. Não altera o que precisa de cartão.", "", *linhas, FIM])


def aplicar_bloco(arquivo: str, novo: str) -> str:
    """Troca (ou tira, com `novo=""`) o bloco, sem mexer no resto do arquivo."""
    i, f = arquivo.find(INICIO), arquivo.find(FIM)
    if i != -1 and f > i:
        antes, depois = arquivo[:i].rstrip(), arquivo[f + len(FIM):].lstrip()
    else:
        antes, depois = arquivo.rstrip(), ""
    return "\n\n".join(p for p in (antes, novo, depois.rstrip()) if p) + "\n"


def do_arquivo(arquivo: str) -> str:
    """O bloco como está no arquivo, para quem regrava o `USER.md` do modelo."""
    i, f = arquivo.find(INICIO), arquivo.find(FIM)
    return arquivo[i:f + len(FIM)] if i != -1 and f > i else ""


def em_silencio(de: time | None, ate: time | None, agora: datetime) -> bool:
    """A janela pode virar a noite (20:00–07:00). Início igual ao fim = sem silêncio."""
    if de is None or ate is None or de == ate:
        return False
    h = agora.astimezone(FUSO).time()
    return de <= h < ate if de < ate else h >= de or h < ate


async def ler(conn, user_id: str) -> dict | None:
    """A linha da pessoa. ⚠️ Savepoint: sem a 063, o erro não derruba a transação."""
    try:
        async with conn.transaction():
            r = await conn.fetchrow(SQL_LER, user_id)
    except asyncpg.UndefinedTableError:
        logger.debug("guardi_combinado não existe: aplicar a migração 063.")
        return None
    return dict(r) if r else None


async def acertar_horas(conn, dia) -> None:
    try:
        async with conn.transaction():
            await conn.execute(SQL_ACERTAR_HORA, dia)
    except asyncpg.UndefinedTableError:
        logger.debug("guardi_combinado não existe: aplicar a migração 063.")


async def reservar_sugestao(conn, user_id: str) -> bool:
    """`True` uma única vez por pessoa, e nunca para quem já preencheu."""
    try:
        async with conn.transaction():
            return bool(await conn.fetchval(SQL_SUGERIR, user_id))
    except asyncpg.PostgresError:      # a sugestão nunca segura o resumo do dia
        return False
