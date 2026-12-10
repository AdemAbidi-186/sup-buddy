"""Questions-réponses sourcées (streaming SSE).

Le service ne relit pas les documents : l'API NestJS lui envoie les passages
retrouvés par sa recherche. Il ne fait que reclasser, rédiger et citer — ce qui
garde une seule source de vérité pour la bibliothèque de cours.
"""
from __future__ import annotations

import json
import time
from typing import AsyncIterator, Sequence

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app import config, ollama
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


def chunk_words(text: str, size: int = 4) -> list[str]:
    """Découpe en petits fragments pour que la réponse s'affiche progressivement."""
    words = text.split(" ")
    return [" ".join(words[i : i + size]) + (" " if i + size < len(words) else "") for i in range(0, len(words), size)]


def extractive(passages: Sequence[Passage]) -> str:
    """Réponse de repli : les meilleurs extraits, sans modèle."""
    if not passages:
        return (
            "Je n'ai trouvé aucun passage pertinent dans les cours sélectionnés. "
            "Essayez de reformuler la question avec les termes du cours, ou élargissez la portée "
            "à « Tous les cours »."
        )

    best = passages[0]
    answer = f"D'après « {best.documentName} » (p. {best.pageNumber}) : {best.text}"
    if len(passages) > 1:
        second = passages[1]
        answer += f"\n\nÀ compléter avec « {second.documentName} » (p. {second.pageNumber}) : {second.text}"
    return answer


async def _local_tokens(passages: Sequence[Passage]) -> AsyncIterator[str]:
    for fragment in chunk_words(extractive(passages)):
        yield fragment


async def _answer_stream(payload: AskRequest) -> AsyncIterator[str]:
    started = time.monotonic()

    ranked = await rerank(payload.question, payload.passages, config.MAX_PASSAGES)
    sources = [to_source(p) for p in ranked]

    up = await ollama.is_up()
    mode = "live" if up else "mock"

    yield sse("status", {"phase": "reranking", "label": "Classement des passages…", "mode": mode})
    yield sse("sources", {"sources": [s.model_dump() for s in sources], "mode": mode})
    yield sse("status", {"phase": "writing", "label": "Rédaction de la réponse…", "mode": mode})

    produced = False

    if up:
        try:
            messages = build_messages(payload.question, ranked, payload.history)
            async for token in ollama.stream_chat(messages):
                produced = True
                yield sse("token", {"text": token})
        except Exception:  # noqa: BLE001 — Ollama peut tomber en cours de génération
            if produced:
                yield sse("error", {"message": "La génération s'est interrompue ; la réponse est partielle."})

    if not produced:
        mode = "mock"
        async for token in _local_tokens(ranked):
            yield sse("token", {"text": token})

    yield sse("done", {"mode": mode, "usedMs": int((time.monotonic() - started) * 1000)})


async def _complete(payload: AskRequest) -> AskResponse:
    """Variante d'un seul bloc, pour les appels qui n'utilisent pas le flux."""
    ranked = await rerank(payload.question, payload.passages, config.MAX_PASSAGES)
    sources = [to_source(p) for p in ranked]

    if await ollama.is_up():
        try:
            messages = build_messages(payload.question, ranked, payload.history)
            parts = [token async for token in ollama.stream_chat(messages)]
            text = "".join(parts).strip()
            if text:
                return AskResponse(content=text, sources=sources, mode="live")
        except Exception:  # noqa: BLE001
            pass

    return AskResponse(content=extractive(ranked), sources=sources, mode="mock")


@router.post("")
async def ask(payload: AskRequest):
    if not payload.stream:
        return await _complete(payload)

    return StreamingResponse(
        _answer_stream(payload),
        media_type="text/event-stream; charset=utf-8",
        headers=_SSE_HEADERS,
    )
