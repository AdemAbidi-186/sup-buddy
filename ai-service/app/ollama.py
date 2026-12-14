"""Client Ollama minimal : génération en flux et calcul d'embeddings.

Aucune dépendance au SDK officiel : l'API HTTP d'Ollama (`/api/chat`,
`/api/embed`, `/api/tags`) suffit et évite une dépendance de plus.
"""
from __future__ import annotations

import json
from typing import AsyncIterator, Sequence

import httpx

from app import config

_TIMEOUT = httpx.Timeout(config.LLM_TIMEOUT, connect=5.0)


async def is_up() -> bool:
    """Vrai si Ollama répond (et donc si le modèle peut être utilisé)."""
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            response = await client.get(f"{config.OLLAMA_URL}/api/tags")
        return response.is_success
    except httpx.HTTPError:
        return False


async def stream_chat(messages: Sequence[dict], **overrides) -> AsyncIterator[str]:
    """Diffuse la réponse du modèle, fragment par fragment.

    `overrides` complète la requête : `format` (schéma JSON imposé) ou `options`.
    """
    options = {"temperature": config.LLM_TEMPERATURE, "num_ctx": config.NUM_CTX, **overrides.pop("options", {})}
    payload = {
        "model": config.LLM_MODEL,
        "messages": list(messages),
        "stream": True,
        # Sans raisonnement préalable : le premier mot arrive tout de suite
        "think": False,
        "keep_alive": config.KEEP_ALIVE,
        "options": options,
        **overrides,
    }

    async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
        async with client.stream("POST", f"{config.OLLAMA_URL}/api/chat", json=payload) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.strip():
                    continue
                chunk = json.loads(line)
                text = chunk.get("message", {}).get("content", "")
                if text:
                    yield text
                if chunk.get("done"):
                    break


async def ask_json(messages: Sequence[dict], schema: dict, temperature: float) -> dict | None:
    """Réponse du modèle contrainte par un schéma JSON, ou None si elle est incomplète.

    Lue en flux : LLM_TIMEOUT s'applique alors au silence du modèle, pas à la durée totale.
    """
    options = {"temperature": temperature, "num_predict": 1800}
    text = "".join([token async for token in stream_chat(messages, format=schema, options=options)])
    try:
        return json.loads(text)
    except ValueError:
        return None


async def embed(texts: Sequence[str]) -> list[list[float]] | None:
    """Embeddings des textes, ou None si le modèle d'embedding est indisponible."""
    if not texts:
        return []

    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            response = await client.post(
                f"{config.OLLAMA_URL}/api/embed",
                json={"model": config.EMBED_MODEL, "input": list(texts), "keep_alive": config.KEEP_ALIVE},
            )
            response.raise_for_status()
            return response.json().get("embeddings")
    except (httpx.HTTPError, KeyError, ValueError):
        return None
