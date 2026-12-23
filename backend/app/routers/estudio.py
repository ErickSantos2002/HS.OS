"""O que a tela pergunta sobre o HS.Estúdio (#2801).

⚠️ O link assinado abre o projeto sem login até vencer. Só peça ao motor depois
de `pode_ver`: ele assina para qualquer um que tenha a chave da API.
"""
from __future__ import annotations

import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.database import sessao
from app.dependencies import Usuario, exige_papel, usuario_atual
from app.estudio import servico, turnos
from app.estudio.acesso import pode_usar, pode_ver

router = APIRouter(prefix="/estudio", tags=["estudio"])

SQL_EM_ANDAMENTO = """
    SELECT projeto_id FROM public.estudio_turnos
     WHERE user_id = $1::uuid AND projeto_id IS NOT NULL
       AND GREATEST(criado_em, visto_em) > now() - interval '2 hours'
     ORDER BY GREATEST(criado_em, visto_em) DESC LIMIT 1
"""
SQL_PESSOAS = "SELECT id::text AS id FROM public.profiles WHERE id = ANY($1::uuid[])"
SQL_GRAVAR_ACESSO = """
    INSERT INTO public.app_settings (key, value, updated_at)
    VALUES ('estudio_acesso', $1::text::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
"""
SQL_ACESSO_DA_CORA = """
    UPDATE public.agent_profiles
       SET access_type = 'specific_users', allowed_user_ids = $2::uuid[], updated_at = now()
     WHERE regexp_replace(lower(btrim(agent_id)), '^openclaw:', '') = $1
"""


@router.get("/acesso")
async def acesso(usuario: Usuario = Depends(usuario_atual)):
    instalado = await servico.instalado()
    async with sessao(role="service_role") as conn:
        pode = instalado and await pode_usar(conn, usuario.id)
    return {"pode": pode, "admin": usuario.papel == "administrador", "instalado": instalado}


class AcessoIn(BaseModel):
    usuarios: list[uuid.UUID] = Field(max_length=200)


@router.put("/acesso")
async def definir_acesso(dados: AcessoIn, _: Usuario = Depends(exige_papel("administrador"))):
    """Quem usa o estúdio enxerga a Cora, e só: os dois mudam na mesma transação."""
    ids = list(dict.fromkeys(str(u) for u in dados.usuarios))
    async with sessao(role="service_role") as conn:
        existem = {l["id"] for l in await conn.fetch(SQL_PESSOAS, ids)}
        if set(ids) - existem:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "A lista tem uma pessoa que não existe.")
        await conn.execute(SQL_GRAVAR_ACESSO, json.dumps({"usuarios": ids}))
        await conn.execute(SQL_ACESSO_DA_CORA, turnos.AGENTE, ids)
    return {"usuarios": ids}


@router.get("/em-andamento")
async def em_andamento(usuario: Usuario = Depends(usuario_atual)):
    """O projeto em que a Cora mexeu por último a pedido desta pessoa."""
    async with sessao(role="service_role") as conn:
        projeto = await conn.fetchval(SQL_EM_ANDAMENTO, usuario.id)
        if projeto and not await pode_ver(conn, usuario.id, projeto):
            projeto = None
    return {"projeto": projeto}


@router.get("/projetos/{projeto}/link")
async def link(projeto: str, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        if not await pode_ver(conn, usuario.id, projeto):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Você não tem acesso a este vídeo.")
    try:
        r = await servico.chamar("link", {"projeto": projeto}, espera=15)
        return {"url": r["base"], "expira_em": r["expira_em"]}
    except servico.EstudioRecusou as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Este vídeo não está mais no estúdio.") from e
    except (servico.EstudioFora, KeyError) as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "O estúdio de vídeo está fora do ar.") from e
