"""Exécution du code Python approuvé par un administrateur (l'API NestJS vérifie le rôle et le réglage)."""
from __future__ import annotations

import re

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import llm, python_runner

router = APIRouter()

FIX_PROMPT = (
    "Tu corriges un programme Python qui a échoué. Réponds uniquement avec la version corrigée, complète, "
    "dans un seul bloc ```python, sans explication. Garde le même objectif. "
    "N'écris jamais de code qui accède au réseau, ouvre un navigateur, ou supprime ou modifie des fichiers. "
    "Pour un graphique, utilise matplotlib : les figures sont récupérées automatiquement."
)
_BLOCK = re.compile(r"```(?:python|py)?\s*\n(.*?)```", re.DOTALL)


class RunRequest(BaseModel):
    code: str = Field(min_length=1, max_length=50_000)
    timeout: float = Field(default=30, ge=1, le=300)


class RunResponse(BaseModel):
    ok: bool
    output: str
    error: str
    timedOut: bool
    ms: int
    # Figures matplotlib, PNG en base64
    figures: list[str]


class FixRequest(BaseModel):
    code: str = Field(min_length=1, max_length=50_000)
    error: str = Field(max_length=20_000)
    question: str = Field(default="", max_length=2000)


class FixResponse(BaseModel):
    code: str


@router.post("/run")
async def run(payload: RunRequest) -> RunResponse:
    result = await python_runner.run(payload.code, payload.timeout)
    return RunResponse(**result.__dict__)


@router.post("/fix")
async def fix(payload: FixRequest) -> FixResponse:
    """Version corrigée proposée par le modèle ; l'administrateur l'approuve à nouveau avant qu'elle tourne."""
    asked = f"Demande de l'étudiant : {payload.question}\n\n" if payload.question else ""
    messages = [
        {"role": "system", "content": FIX_PROMPT},
        {"role": "user", "content": f"{asked}Code :\n```python\n{payload.code}\n```\n\nErreur :\n```\n{payload.error[-4000:]}\n```"},
    ]
    text = ""
    try:
        async for fragment in llm.stream_chat(messages):
            text += fragment
    except httpx.HTTPError as error:
        raise HTTPException(503, llm.explain(error)) from error
    found = _BLOCK.search(text)
    code = (found.group(1) if found else text).strip()
    if not code:
        raise HTTPException(503, "Le modèle n'a pas proposé de correction.")
    return FixResponse(code=code)
