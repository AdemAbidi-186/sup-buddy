"""Client Ollama minimal : génération en flux et calcul d'embeddings.

Aucune dépendance au SDK officiel : l'API HTTP d'Ollama (`/api/chat`,
`/api/embed`, `/api/tags`) suffit et évite une dépendance de plus.
"""
from __future__ import annotations

import json
from contextvars import ContextVar
from typing import AsyncIterator, Sequence

import httpx

from app import config

_TIMEOUT = httpx.Timeout(config.LLM_TIMEOUT, connect=5.0)

# Choix de l'administration (modèle local, durée de chargement), joints par l'API NestJS à chaque requête
_choice: ContextVar[dict[str, str]] = ContextVar("local_choice", default={})


def model() -> str:
    return _choice.get().get("model") or config.LLM_MODEL


def keep_alive() -> str:
    return _choice.get().get("keep_alive") or config.KEEP_ALIVE


class ChoiceMiddleware:
    """Lit X-Local-Model et X-Keep-Alive pour la durée de la requête."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = {k.decode("latin-1"): v.decode("latin-1").strip() for k, v in scope["headers"]}
        choice = {"model": headers.get("x-local-model", ""), "keep_alive": headers.get("x-keep-alive", "")}
        token = _choice.set({k: v for k, v in choice.items() if v and v.isprintable() and len(v) < 120})
        try:
            await self.app(scope, receive, send)
        finally:
            _choice.reset(token)


async def is_up() -> bool:
    """Vrai si Ollama répond (et donc si le modèle peut être utilisé)."""
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            response = await client.get(f"{config.OLLAMA_URL}/api/tags")
        return response.is_success
    except httpx.HTTPError:
        return False


async def stream_chat(messages: Sequence[dict], timeout: httpx.Timeout = _TIMEOUT, **overrides) -> AsyncIterator[str]:
    """Diffuse la réponse du modèle, fragment par fragment.

    `overrides` complète la requête : `format` (schéma JSON imposé), `model`, `options` ou `think`.
    """
    options = {"temperature": config.LLM_TEMPERATURE, "num_ctx": config.NUM_CTX, **overrides.pop("options", {})}
    payload = {
        "model": model(),
        "messages": list(messages),
        "stream": True,
        # Sans raisonnement préalable, le premier mot arrive tout de suite ; l'administration peut l'autoriser
        "think": bool(overrides.pop("think", False)),
        "keep_alive": keep_alive(),
        "options": options,
        **overrides,
    }

    async with httpx.AsyncClient(timeout=timeout) as client:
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


async def embed(texts: Sequence[str]) -> list[list[float]] | None:
    """Embeddings des textes, ou None si le modèle d'embedding est indisponible."""
    if not texts:
        return []

    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            response = await client.post(
                f"{config.OLLAMA_URL}/api/embed",
                json={"model": config.EMBED_MODEL, "input": list(texts), "keep_alive": keep_alive()},
            )
            response.raise_for_status()
            return response.json().get("embeddings")
    except (httpx.HTTPError, KeyError, ValueError):
        return None


async def installed() -> list[str]:
    """Modèles installés dans Ollama, sauf ceux d'embedding (ils ne rédigent pas)."""
    async with httpx.AsyncClient(timeout=5.0) as client:
        response = await client.get(f"{config.OLLAMA_URL}/api/tags")
        response.raise_for_status()
    names = [m.get("name", "") for m in response.json().get("models", [])]
    return sorted(n for n in names if n and "embed" not in n and not n.startswith("bge-"))


async def reads_images(name: str | None = None) -> bool:
    """Vrai si le modèle déclare savoir lire les images (capacité « vision » d'Ollama)."""
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.post(f"{config.OLLAMA_URL}/api/show", json={"model": name or model()})
            response.raise_for_status()
        return "vision" in (response.json().get("capabilities") or [])
    except (httpx.HTTPError, ValueError):
        return False
