"""Questions-réponses sourcées (streaming SSE).

Le service ne relit pas les documents : l'API NestJS lui envoie les passages
retrouvés par sa recherche. Il ne fait que reclasser, rédiger et citer — ce qui
garde une seule source de vérité pour la bibliothèque de cours.
"""
from __future__ import annotations

import json
import time
from typing import AsyncIterator

import httpx
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app import config, ollama
from app.generation.answer import NOT_FOUND_MESSAGE, cited, drafted, standalone_question
from app.generation.prompts import build_messages
from app.rag.rerank import rerank
from app.schemas.ask import AskRequest, AskResponse, Passage, Source

router = APIRouter()

_SSE_HEADERS = {
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


def sse(event: str, data: dict) -> str:
    """Un événement SSE, au format attendu par l'API NestJS."""
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def to_source(passage: Passage) -> Source:
    return Source(
        documentId=passage.documentId,
        documentName=passage.documentName,
        pageNumber=passage.pageNumber,
        highlightedText=passage.text,
    )


async def _events(payload: AskRequest) -> AsyncIterator[tuple[str, dict]]:
    """Étapes de la réponse. Sans aucun mot produit, l'API NestJS répond avec sa recherche locale."""
    started = time.monotonic()

    def sources(passages: list[Passage]) -> tuple[str, dict]:
        # Une page découpée en plusieurs passages n'est listée qu'une fois, avec le mieux classé
        pages = {(p.documentId, p.pageNumber): p for p in reversed(passages)}
        unique = [p for p in passages if pages[p.documentId, p.pageNumber] is p]
        return "sources", {"sources": [to_source(p).model_dump() for p in unique], "mode": "live"}

    yield "status", {"phase": "reranking", "label": "Classement des passages…", "mode": "live"}
    question = await standalone_question(payload.question, payload.history)
    ranked = await rerank(question, payload.passages, config.MAX_PASSAGES)
    messages = build_messages(payload.question, ranked, payload.history, payload.acronyms)
    yield "status", {"phase": "writing", "label": "Rédaction de la réponse…", "mode": "live"}

    text = ""
    try:
        async for fragment in drafted(ollama.stream_chat(messages)):
            if fragment is None:
                yield "token", {"text": NOT_FOUND_MESSAGE}
                yield sources([])
                break
            if not text:
                yield sources(ranked)
            text += fragment
            yield "token", {"text": fragment}
        else:
            # Ne restent que les pages réellement citées
            if text:
                yield sources(cited(text, ranked))
    except (httpx.HTTPError, ValueError):
        if text:
            yield "error", {"message": "La génération s'est interrompue ; la réponse est partielle."}

    yield "done", {"mode": "live", "usedMs": int((time.monotonic() - started) * 1000)}


@router.post("")
async def ask(payload: AskRequest):
    if not await ollama.is_up():
        raise HTTPException(503, "Ollama n'est pas démarré : le modèle de rédaction est indisponible.")

    if payload.stream:
        return StreamingResponse(
            (sse(event, data) async for event, data in _events(payload)),
            media_type="text/event-stream; charset=utf-8",
            headers=_SSE_HEADERS,
        )

    text, sources = "", []
    async for event, data in _events(payload):
        if event == "token":
            text += data["text"]
        elif event == "sources":
            sources = data["sources"]
    if not text.strip():
        raise HTTPException(503, "Le modèle de rédaction n'a pas répondu.")
    return AskResponse(content=text.strip(), sources=sources, mode="live")
