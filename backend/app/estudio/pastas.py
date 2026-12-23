"""As pastas do HS.Estúdio (#2801). Quem decide é o banco: RLS e gatilhos da
`068_estudio.sql`; aqui a recusa dele vira resposta que a pessoa entende.

⚠️ Sempre na sessão da pessoa (`authenticated`). Com `service_role` a pasta
"só eu" de um apareceria para todos.
"""
from __future__ import annotations

import json
from contextlib import asynccontextmanager

import asyncpg
from fastapi import HTTPException, status

from app.database import sessao

CAMPOS = ("nome", "cor", "ordem", "pai_id", "visibilidade", "pessoas")
_COLUNAS = ("id::text AS id, nome, cor, ordem, visibilidade, pessoas::text[] AS pessoas, "
            "pai_id::text AS pai_id, criado_por::text AS criado_por")
_TIPOS = {"pai_id": "::uuid", "pessoas": "::uuid[]"}

SQL_LISTAR = f"SELECT {_COLUNAS} FROM public.estudio_pastas ORDER BY ordem, nome"
SQL_VE = "SELECT EXISTS (SELECT 1 FROM public.estudio_pastas WHERE id = $1::uuid)"
SQL_APAGAR = "DELETE FROM public.estudio_pastas WHERE id = $1::uuid RETURNING id::text"
# ⚠️ Pelo banco, e não por `hub.publicar`: a API roda em 2 processos, e quem está
# ligado ao outro não saberia. A `escuta_banco` republica nos dois. Sem id: o
# tópico chega a qualquer pessoa logada.
SQL_AVISAR = "SELECT pg_notify('hsos_mudancas', $1)"
AVISO = json.dumps({"tabela": "estudio", "op": "UPDATE"})


class SemPasta(HTTPException):
    def __init__(self):
        super().__init__(status.HTTP_404_NOT_FOUND, "Esta pasta não existe.")


async def avisar(conn) -> None:
    await conn.execute(SQL_AVISAR, AVISO)


@asynccontextmanager
async def da_pessoa(user_id: str):
    """A sessão da pessoa, com as recusas do banco já traduzidas."""
    try:
        async with sessao(role="authenticated", user_id=user_id) as conn:
            yield conn
    except asyncpg.RaiseError as e:  # as frases dos gatilhos são para a tela
        raise HTTPException(status.HTTP_409_CONFLICT, f"{e.message}.") from e
    except asyncpg.InsufficientPrivilegeError as e:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Você não pode fazer esta mudança.") from e


async def exigir(conn, pasta: str | None) -> None:
    """⚠️ O dono sempre vê o próprio vídeo, então a RLS do projeto o deixaria
    guardá-lo numa pasta que ele não enxerga. A conferência é daqui."""
    if pasta and not await conn.fetchval(SQL_VE, pasta):
        raise SemPasta


async def listar(user_id: str) -> list[dict]:
    async with da_pessoa(user_id) as conn:
        return [dict(l) for l in await conn.fetch(SQL_LISTAR)]


def _sql_criar(campos) -> str:
    nomes = [*campos, "criado_por"]
    valores = [f"${i}{_TIPOS.get(c, '::uuid' if c == 'criado_por' else '')}" for i, c in enumerate(nomes, 1)]
    return (f"INSERT INTO public.estudio_pastas ({', '.join(nomes)}) "
            f"VALUES ({', '.join(valores)}) RETURNING {_COLUNAS}")


def _sql_mudar(campos) -> str:
    sets = [f"{c} = ${i}{_TIPOS.get(c, '')}" for i, c in enumerate(campos, 2)]
    return (f"UPDATE public.estudio_pastas SET {', '.join(sets)}, atualizado_em = now() "
            f"WHERE id = $1::uuid RETURNING {_COLUNAS}")


async def criar(user_id: str, dados: dict) -> dict:
    campos = [c for c in CAMPOS if c in dados]
    async with da_pessoa(user_id) as conn:
        await exigir(conn, dados.get("pai_id"))
        linha = await conn.fetchrow(_sql_criar(campos), *(dados[c] for c in campos), user_id)
        await avisar(conn)
        return dict(linha)


async def mudar(user_id: str, pasta: str, dados: dict) -> dict:
    campos = [c for c in CAMPOS if c in dados]
    async with da_pessoa(user_id) as conn:
        await exigir(conn, pasta)
        await exigir(conn, dados.get("pai_id"))
        linha = await conn.fetchrow(_sql_mudar(campos), pasta, *(dados[c] for c in campos))
        if linha is None:
            raise SemPasta
        await avisar(conn)
        return dict(linha)


async def apagar(user_id: str, pasta: str) -> None:
    """Os vídeos e as subpastas sobem um nível (gatilho); nada é apagado junto."""
    async with da_pessoa(user_id) as conn:
        if not await conn.fetchval(SQL_APAGAR, pasta):
            await exigir(conn, pasta)
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Só quem criou a pasta pode apagá-la.")
        await avisar(conn)
