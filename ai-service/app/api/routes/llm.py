"""Vérification d'une clé API, avant que l'API NestJS ne l'enregistre."""
from __future__ import annotations

import base64

import httpx
import pymupdf
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app import ollama, remote

router = APIRouter()


class ModelsResponse(BaseModel):
    models: list[str]


class CheckResponse(BaseModel):
    # Vrai si le modèle accepte les images : nécessaire pour les pages scannées
    vision: bool


def _remote() -> remote.Remote:
    if not (found := remote.current()):
        raise HTTPException(400, "Fournisseur ou clé API manquants.")
    return found


@router.get("/local-models")
async def local_models() -> ModelsResponse:
    """Modèles installés dans Ollama, pour le choix du modèle local."""
    try:
        return ModelsResponse(models=await ollama.installed())
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(503, "Ollama n'est pas démarré.") from error


@router.get("/models")
async def models() -> ModelsResponse:
    try:
        return ModelsResponse(models=await remote.list_models(_remote()))
    except httpx.HTTPError as error:
        raise HTTPException(422, remote.explain(error)) from error
    except (ValueError, TypeError, AttributeError) as error:
        raise HTTPException(422, "Ce fournisseur ne donne pas la liste de ses modèles : écrivez son nom.") from error


async def _answers(**message) -> None:
    timeout = httpx.Timeout(40.0, connect=8.0)
    async for _ in remote.stream_chat([{"role": "user", **message}], timeout):
        pass


@router.post("/check")
async def check() -> CheckResponse:
    """Pose une vraie question : la liste des modèles est parfois publique et n'éprouve pas la clé."""
    _remote()
    try:
        await _answers(content="Réponds seulement : ok")
    except (httpx.HTTPError, httpx.InvalidURL, ValueError) as error:
        raise HTTPException(422, remote.explain(error) if isinstance(error, httpx.HTTPError) else "Réponse inattendue du fournisseur.") from error

    blank = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 64, 64))
    blank.clear_with(255)
    try:
        await _answers(content="Réponds seulement : ok", images=[base64.b64encode(blank.tobytes("jpeg")).decode("ascii")])
    except (httpx.HTTPError, ValueError):
        return CheckResponse(vision=False)
    return CheckResponse(vision=True)
