"""Génération de QCM et de flashcards à partir des passages envoyés par l'API NestJS."""
from __future__ import annotations

import logging

import httpx
from fastapi import APIRouter, HTTPException

from app import config, ollama
from app.generation.flashcards import generate_flashcards
from app.generation.quiz import generate_quiz
from app.schemas.study import GenerateRequest, GenerateResponse

router = APIRouter()
logger = logging.getLogger("uvicorn.error")


@router.post("/generate")
async def generate(request: GenerateRequest) -> GenerateResponse:
    if not await ollama.is_up():
        raise HTTPException(503, "Ollama n'est pas démarré : la génération a besoin du modèle d'IA.")
    try:
        if request.kind == "quiz":
            result = GenerateResponse(questions=await generate_quiz(request))
        else:
            result = GenerateResponse(cards=await generate_flashcards(request))
    except httpx.HTTPStatusError as error:
        logger.warning("Génération impossible : %s", error)
        if error.response.status_code == 404:
            raise HTTPException(503, f"Le modèle « {config.LLM_MODEL} » n'est pas installé dans Ollama.") from error
        raise HTTPException(503, "Le modèle d'IA a rencontré une erreur. Réessayez.") from error
    except httpx.HTTPError as error:
        logger.warning("Génération interrompue : %r", error)
        raise HTTPException(503, "Le modèle d'IA ne répond plus. Réessayez.") from error

    if not result.questions and not result.cards:
        raise HTTPException(422, "Ces passages n'ont pas donné d'exercice fiable. Essayez un autre cours ou une autre notion.")
    return result
