"""O que a tela pergunta sobre o HS.Estúdio (#2801).

⚠️ O link assinado abre o projeto sem login até vencer. Só peça ao motor depois
de `pode_ver`: ele assina para qualquer um que tenha a chave da API.

⚠️ O motor demora (disco, fila) e o banco tem 10 conexões por processo: nenhuma
rota chama um com a conexão do outro aberta.
"""
from __future__ import annotations

import json
import re
import uuid
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.database import sessao
from app.dependencies import Usuario, exige_papel, usuario_atual
from app.estudio import copia, pastas, servico, turnos
from app.estudio.acesso import exige_estudio, novo_id, pode_usar, pode_ver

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

SQL_ORGANIZACAO = """
    SELECT p.projeto_id, p.dono_id::text AS dono_id, p.arquivado,
           COALESCE(NULLIF(d.full_name, ''), d.email) AS dono,
           CASE WHEN public.estudio_ve_pasta(p.pasta_id, $1::uuid) THEN p.pasta_id::text END AS pasta_id,
           public.estudio_ve_linha(p.dono_id, p.pasta_id, $1::uuid) AS ve
      FROM public.estudio_projetos p LEFT JOIN public.profiles d ON d.id = p.dono_id
"""
SQL_CRIAR = """
    INSERT INTO public.estudio_projetos (projeto_id, dono_id, pasta_id, atualizado_por)
    VALUES ($1, $2::uuid, $3::uuid, $2::uuid)
"""
SQL_TIRAR = "DELETE FROM public.estudio_projetos WHERE projeto_id = $1"
SQL_GUARDADO = "SELECT pasta_id::text AS pasta_id, arquivado FROM public.estudio_projetos WHERE projeto_id = $1"
SQL_E_DONO = "SELECT EXISTS (SELECT 1 FROM public.estudio_projetos WHERE projeto_id = $1 AND dono_id = $2::uuid)"
SQL_NOME = "SELECT COALESCE(NULLIF(btrim(full_name), ''), email) FROM public.profiles WHERE id = $1::uuid"
SQL_LOOKS = "SELECT id::text AS id, nome, grade::text AS grade FROM public.estudio_looks ORDER BY criado_em"
SQL_GRAVAR_LOOK = """
    INSERT INTO public.estudio_looks (nome, grade, criado_por) VALUES ($1, $2::text::jsonb, $3::uuid)
    RETURNING id::text AS id, nome, grade::text AS grade
"""
SQL_QUEM_USA = """
    SELECT p.id::text AS id, COALESCE(NULLIF(p.full_name, ''), p.email) AS nome,
           public.estudio_pode_usar(p.id) AS usa, public.has_role(p.id, 'administrador') AS admin
      FROM public.profiles p WHERE p.status = 'active' ORDER BY 2
"""
_ITEM = re.compile(r"([a-z0-9-]{3,64})--\d{10,15}")


def _sem_video() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "Este vídeo não existe.")


async def _motor(acao: str, corpo: dict, *, espera: float = 20) -> dict:
    try:
        return await servico.chamar(acao, corpo, espera=espera)
    except servico.EstudioRecusou as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    except servico.EstudioFora as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "O estúdio de vídeo está fora do ar.") from e


async def _autor(conn, user_id: str) -> str:
    """O primeiro nome, como o histórico do projeto guarda."""
    return (str(await conn.fetchval(SQL_NOME, user_id) or "").split() or ["pessoa"])[0].lower()[:40]


async def _avisar() -> None:
    async with sessao(role="service_role") as conn:
        await pastas.avisar(conn)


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
        await pastas.avisar(conn)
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


@router.get("/pessoas")
async def pessoas(todas: bool = False, usuario: Usuario = Depends(exige_estudio)):
    """Com quem dá para dividir uma pasta; `todas`, para a lista de acesso."""
    if todas and usuario.papel != "administrador":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Só o administrador vê esta lista.")
    async with sessao(role="service_role") as conn:
        linhas = [dict(l) for l in await conn.fetch(SQL_QUEM_USA)]
    if not todas:
        linhas = [{"id": l["id"], "nome": l["nome"]} for l in linhas if l["usa"]]
    return {"pessoas": linhas, "eu": usuario.id}


# ── Projetos ────────────────────────────────────────────────────────────────

class ProjetoNovo(BaseModel):
    nome: str = Field(min_length=1, max_length=80)
    bytes: int = Field(default=0, ge=0)
    pasta_id: uuid.UUID | None = None


class ProjetoMudanca(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nome: str | None = Field(default=None, min_length=1, max_length=60)
    pasta_id: uuid.UUID | None = None
    arquivado: bool | None = None


def _texto(v):
    return str(v) if v is not None else None


@router.get("/projetos")
async def projetos(usuario: Usuario = Depends(exige_estudio)):
    r = await _motor("listar", {})
    async with sessao(role="service_role") as conn:
        linhas = {l["projeto_id"]: l for l in await conn.fetch(SQL_ORGANIZACAO, usuario.id)}
    lista = []
    for p in r.get("projetos") or []:
        linha = linhas.get(p.get("projeto"))
        # Projeto que o banco não conhece: só o administrador, como em `estudio_pode_ver`.
        if not (linha["ve"] if linha else usuario.papel == "administrador"):
            continue
        # ⚠️ O link de edição não vai na lista: é uma chave de escrita por vídeo.
        lista.append({**{k: v for k, v in p.items() if k != "editor"},
                      **{k: linha[k] if linha else None for k in ("dono_id", "dono", "pasta_id")},
                      "arquivado": bool(linha and linha["arquivado"])})
    return {"projetos": lista, "guardar_dias": r.get("guardar_dias")}


@router.post("/projetos", status_code=status.HTTP_201_CREATED)
async def criar_projeto(dados: ProjetoNovo, usuario: Usuario = Depends(exige_estudio)):
    projeto = novo_id(dados.nome)
    async with pastas.da_pessoa(usuario.id) as conn:
        await pastas.exigir(conn, _texto(dados.pasta_id))
        autor = await _autor(conn, usuario.id)
        # Antes de o motor saber: vídeo sem dono só o administrador vê.
        await conn.execute(SQL_CRIAR, projeto, usuario.id, _texto(dados.pasta_id))
    try:
        r = await _motor("rascunho", {"projeto": projeto, "nome": dados.nome, "bytes": dados.bytes, "autor": autor})
    except HTTPException:
        async with sessao(role="service_role") as conn:
            await conn.execute(SQL_TIRAR, projeto)
        raise
    return {"projeto": projeto, "base": r["base"]}


@router.post("/projetos/{projeto}/retomar")
async def retomar_envio(projeto: str, usuario: Usuario = Depends(exige_estudio)):
    """O endereço de envio de um vídeo que parou no meio. ⚠️ É chave de escrita: só
    para quem criou, e só enquanto a análise não começou. O `/link` é de leitura."""
    async with sessao(role="service_role") as conn:
        if not await conn.fetchval(SQL_E_DONO, projeto, usuario.id):
            raise _sem_video()
    try:
        r = await servico.chamar("retomar", {"projeto": projeto})
    except servico.EstudioRecusou as e:
        raise _sem_video() from e
    except servico.EstudioFora as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "O estúdio de vídeo está fora do ar.") from e
    return {"base": r.get("base"), "comecou": bool(r.get("comecou"))}


@router.post("/projetos/{projeto}/editar")
async def abrir_edicao(projeto: str, usuario: Usuario = Depends(exige_estudio)):
    """O endereço de escrita, para o editor. ⚠️ Escreve sem login por 7 dias: sai só
    daqui, a cada abertura, e a tela não o põe na barra de endereço."""
    async with sessao(role="service_role") as conn:
        if not await pode_ver(conn, usuario.id, projeto):
            raise _sem_video()
        autor = await _autor(conn, usuario.id)
    try:
        r = await servico.chamar("abrir_edicao", {"projeto": projeto})
    except servico.EstudioRecusou as e:
        raise _sem_video() from e
    except servico.EstudioFora as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "O estúdio de vídeo está fora do ar.") from e
    # Envio em curso: a chave também serve para enviar arquivo e começar a análise, e isso é só de quem criou (`/retomar`).
    if not r.get("base"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Este vídeo ainda está sendo enviado.")
    return {"base": r["base"], "autor": autor}


@router.patch("/projetos/{projeto}")
async def mudar_projeto(projeto: str, dados: ProjetoMudanca, usuario: Usuario = Depends(exige_estudio)):
    mudou = dados.model_dump(exclude_unset=True)
    organiza = {c: mudou[c] for c in ("pasta_id", "arquivado") if c in mudou and (c == "pasta_id" or mudou[c] is not None)}
    if organiza.get("pasta_id"):
        organiza["pasta_id"] = str(organiza["pasta_id"])
    async with pastas.da_pessoa(usuario.id) as conn:
        if not await pode_ver(conn, usuario.id, projeto):
            raise _sem_video()
        await pastas.exigir(conn, organiza.get("pasta_id"))
        autor = await _autor(conn, usuario.id)
    if mudou.get("nome"):
        await _motor("operar", {"projeto": projeto, "autor": autor,
                                "operacoes": [{"tipo": "renomear", "nome": mudou["nome"]}]})
    async with pastas.da_pessoa(usuario.id) as conn:
        if organiza:
            sets = ", ".join(f"{c} = ${i}{'::uuid' if c == 'pasta_id' else ''}" for i, c in enumerate(organiza, 3))
            feito = await conn.fetchval(
                f"UPDATE public.estudio_projetos SET {sets}, atualizado_por = $2::uuid, atualizado_em = now() "
                "WHERE projeto_id = $1 RETURNING projeto_id", projeto, usuario.id, *organiza.values())
            if not feito:
                raise _sem_video()
        await pastas.avisar(conn)
    return {"ok": True}


@router.delete("/projetos/{projeto}")
async def apagar_projeto(projeto: str, so_rascunho: bool = False, usuario: Usuario = Depends(exige_estudio)):
    """Vai para a lixeira do motor. `so_rascunho` é o "Cancelar envio": o motor
    recusa se a análise já começou (outra aba pode ter terminado o envio). ⚠️ A linha daqui fica: é ela que diz de quem
    é o vídeo enquanto ele está lá, e em que pasta ele volta."""
    async with sessao(role="service_role") as conn:
        if not await pode_ver(conn, usuario.id, projeto):
            raise _sem_video()
        linha = await conn.fetchrow(SQL_GUARDADO, projeto)
        autor = await _autor(conn, usuario.id)
    r = await _motor("apagar", {"projeto": projeto, "pela_tela": True, "autor": autor,
                                "pasta_id": linha["pasta_id"] if linha else None,
                                "arquivado": bool(linha and linha["arquivado"]),
                                **({"so_rascunho": True} if so_rascunho else {})})
    await _avisar()
    return {"lixeira_dias": r.get("lixeira_dias")}


class Exportar(BaseModel):
    model_config = ConfigDict(extra="forbid")
    qualidade: Literal["alta", "leve"] = "alta"


@router.post("/projetos/{projeto}/exportar")
async def exportar(projeto: str, dados: Exportar, usuario: Usuario = Depends(exige_estudio)):
    """O final pedido pela tela. Passa por aqui, e não pelo link de edição, para
    a lista nunca precisar de uma chave que também muda o vídeo."""
    async with sessao(role="service_role") as conn:
        if not await pode_ver(conn, usuario.id, projeto):
            raise _sem_video()
        autor = await _autor(conn, usuario.id)
    r = await _motor("gerar", {"projeto": projeto, "modo": "final", "da_tela": True,
                               "qualidade": dados.qualidade, "autor": autor})
    if r.get("pendente"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Este vídeo ainda está numa etapa anterior. Peça à Cora para seguir.")
    return {"ja_estava": bool(r.get("ja_estava"))}


@router.get("/projetos/{projeto}/final")
async def final(projeto: str, usuario: Usuario = Depends(exige_estudio)):
    """Link de baixar o final: o da VPS de vídeo ou, depois que a limpeza de 14
    dias o tirou de lá, o da cópia no R2."""
    async with sessao(role="service_role") as conn:
        if not await pode_ver(conn, usuario.id, projeto):
            raise _sem_video()
    r = await _motor("final", {"projeto": projeto})
    nome = " ".join(re.sub(r"[^\w .,()-]", " ", str(r.get("nome") or "")).split())[:100] or "video"
    nome += ".mp4"
    if r.get("url"):
        return {"url": f"{r['url']}?baixar={quote(nome)}", "de": "estudio"}
    if url := await copia.url_do_final(r.get("copia"), nome):
        return {"url": url, "de": "copia"}
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Este vídeo não tem um final guardado. Exporte de novo.")


# ── Lixeira ─────────────────────────────────────────────────────────────────

@router.get("/lixeira")
async def lixeira(usuario: Usuario = Depends(exige_estudio)):
    r = await _motor("lixeira", {"pela_tela": True})
    async with sessao(role="service_role") as conn:
        ve = {l["projeto_id"]: l["ve"] for l in await conn.fetch(SQL_ORGANIZACAO, usuario.id)}
    admin = usuario.papel == "administrador"
    return {"lixeira_dias": r.get("lixeira_dias"),
            "itens": [{k: v for k, v in i.items() if k != "pasta_id"}
                      for i in r.get("itens") or [] if ve.get(i.get("projeto"), admin)]}


async def _item_visivel(item: str, usuario: Usuario) -> tuple[str, str]:
    """`(projeto, autor)` de um item da lixeira que a pessoa pode mexer."""
    m = _ITEM.fullmatch(item)
    async with sessao(role="service_role") as conn:
        if not m or not await pode_ver(conn, usuario.id, m.group(1)):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Este vídeo não está mais na lixeira.")
        return m.group(1), await _autor(conn, usuario.id)


@router.post("/lixeira/{item}/restaurar")
async def restaurar(item: str, usuario: Usuario = Depends(exige_estudio)):
    projeto, autor = await _item_visivel(item, usuario)
    await _motor("restaurar", {"item": item, "pela_tela": True, "autor": autor})
    await _avisar()
    return {"projeto": projeto}


@router.delete("/lixeira/{item}")
async def apagar_de_vez(item: str, usuario: Usuario = Depends(exige_estudio)):
    """Só o administrador (decisão do Erick, 23/12/2026); para os outros, o item sai em 15 dias."""
    projeto, autor = await _item_visivel(item, usuario)
    if usuario.papel != "administrador":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Só o administrador apaga de vez. O vídeo sai sozinho da Lixeira no fim do prazo.")
    await _motor("apagar_de_vez", {"item": item, "pela_tela": True, "autor": autor})
    async with sessao(role="service_role") as conn:
        await conn.execute(SQL_TIRAR, projeto)
        await pastas.avisar(conn)
    return {"ok": True}


# ── Pastas ──────────────────────────────────────────────────────────────────

class PastaMudanca(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nome: str = Field(default=None, min_length=1, max_length=60)
    cor: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    ordem: int = Field(default=None, ge=0, le=100_000)
    pai_id: uuid.UUID | None = None
    visibilidade: Literal["equipe", "so_eu", "pessoas"] = None
    pessoas: list[uuid.UUID] = Field(default=None, max_length=200)

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Dê um nome à pasta.")
        return v.strip()

    def campos(self) -> dict:
        d = self.model_dump(exclude_unset=True)
        if "pessoas" in d:
            d["pessoas"] = [str(p) for p in d["pessoas"]]
        if d.get("pai_id"):
            d["pai_id"] = str(d["pai_id"])
        return d


class PastaNova(PastaMudanca):
    nome: str = Field(min_length=1, max_length=60)


@router.get("/pastas")
async def listar_pastas(usuario: Usuario = Depends(exige_estudio)):
    return {"pastas": await pastas.listar(usuario.id)}


@router.post("/pastas", status_code=status.HTTP_201_CREATED)
async def criar_pasta(dados: PastaNova, usuario: Usuario = Depends(exige_estudio)):
    return await pastas.criar(usuario.id, dados.campos())


@router.patch("/pastas/{pasta}")
async def mudar_pasta(pasta: uuid.UUID, dados: PastaMudanca, usuario: Usuario = Depends(exige_estudio)):
    campos = dados.campos()
    if not campos:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Nada para mudar.")
    return await pastas.mudar(usuario.id, str(pasta), campos)


@router.delete("/pastas/{pasta}")
async def apagar_pasta(pasta: uuid.UUID, usuario: Usuario = Depends(exige_estudio)):
    await pastas.apagar(usuario.id, str(pasta))
    return {"ok": True}

# ── Looks de cor da equipe ──────────────────────────────────────────────────

class LookNovo(BaseModel):
    nome: str = Field(max_length=60)
    grade: dict

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("dê um nome ao look")
        return v.strip()

    @field_validator("grade")
    @classmethod
    def _tamanho(cls, v: dict) -> dict:
        if len(json.dumps(v)) > 4096:
            raise ValueError("look grande demais")
        return v


def _look(linha) -> dict:
    return {"id": linha["id"], "nome": linha["nome"], "grade": json.loads(linha["grade"])}


@router.get("/looks")
async def looks(usuario: Usuario = Depends(exige_estudio)):
    async with pastas.da_pessoa(usuario.id) as conn:
        return {"looks": [_look(l) for l in await conn.fetch(SQL_LOOKS)]}


@router.post("/looks", status_code=status.HTTP_201_CREATED)
async def criar_look(dados: LookNovo, usuario: Usuario = Depends(exige_estudio)):
    async with pastas.da_pessoa(usuario.id) as conn:
        return _look(await conn.fetchrow(SQL_GRAVAR_LOOK, dados.nome, json.dumps(dados.grade), usuario.id))
