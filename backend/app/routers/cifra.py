"""Troca da chave de cifra, só para administrador (`app/recifra.py`)."""
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.database import sessao
from app.dependencies import Usuario, exige_papel
from app.email import cifra
from app.recifra import recifrar

router = APIRouter(prefix="/cifra", tags=["cifra"])


class RecifrarIn(BaseModel):
    aplicar: bool = False


@router.post("/recifrar")
async def recifrar_guardados(dados: RecifrarIn, _: Usuario = Depends(exige_papel("administrador"))) -> dict:
    """Sem `aplicar`, só conta o que falta passar para a chave atual."""
    try:
        cifra.conferir_chaves()
    except cifra.ErroCifra as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    async with sessao(role="service_role") as conn:
        return await recifrar(conn, aplicar=dados.aplicar)
