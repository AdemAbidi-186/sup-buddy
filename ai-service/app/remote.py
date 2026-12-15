"""Fournisseur d'IA en ligne, joint avec une clé API à la place d'Ollama.

Presque tous proposent le même format que l'API d'OpenAI (`/chat/completions`) : un seul
client suffit. La clé n'est jamais gardée ici : l'API NestJS la joint à chaque requête.
"""
from __future__ import annotations

import asyncio
import json
from contextvars import ContextVar
from dataclasses import dataclass
from typing import AsyncIterator, Sequence

import httpx


@dataclass(frozen=True)
class Remote:
    url: str
    key: str
    model: str = ""

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.key}"}


_current: ContextVar[Remote | None] = ContextVar("remote", default=None)

# Attentes après un « trop de requêtes », fréquent avec les offres gratuites
RETRY_DELAYS = (5.0, 15.0, 30.0)
# Mots d'un refus qui désignent le réglage en cause
_BLAME = {
    "reasoning": ("reasoning", "thinking", "effort"),
    "format": ("response_format", "json", "schema"),
    "temperature": ("temperature",),
}
# Réglages acceptés par chaque modèle, retenus pour ne pas les rechercher à chaque demande
_accepted: dict[tuple[str, str, bool, bool], dict[str, int]] = {}


def current() -> Remote | None:
    """Fournisseur demandé par la requête en cours, ou None pour le modèle local."""
    return _current.get()


class RemoteMiddleware:
    """Lit le fournisseur dans les en-têtes X-LLM-*, pour la durée de la requête (flux compris)."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = {k.decode("latin-1"): v.decode("latin-1") for k, v in scope["headers"] if k.startswith(b"x-llm-")}
        url, key = headers.get("x-llm-url", "").rstrip("/"), headers.get("x-llm-key", "")
        token = _current.set(Remote(url, key, headers.get("x-llm-model", "")) if url and key else None)
        try:
            await self.app(scope, receive, send)
        finally:
            _current.reset(token)


def explain(error: httpx.HTTPError) -> str:
    """Cause d'un refus, en clair."""
    if not isinstance(error, httpx.HTTPStatusError):
        return "Le fournisseur d'IA ne répond pas. Vérifiez la connexion à internet."
    status = error.response.status_code
    if status in (401, 403) or "api key" in _body(error).lower():
        return "Le fournisseur d'IA refuse la clé API."
    if status in (402, 429):
        return "Le quota de la clé API est épuisé, ou les requêtes sont trop rapprochées. Réessayez plus tard."
    if status == 404:
        return "Le fournisseur d'IA ne connaît pas ce modèle."
    if status >= 500:
        return "Le fournisseur d'IA a rencontré une erreur. Réessayez."
    return "Le modèle choisi ne convient pas à cette demande."


def _body(error: httpx.HTTPStatusError) -> str:
    try:
        return error.response.text
    except httpx.ResponseNotRead:
        return ""


async def list_models(remote: Remote) -> list[str]:
    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.get(f"{remote.url}/models", headers=remote.headers)
        response.raise_for_status()
    # Gemini préfixe ses modèles par « models/ »
    return sorted({str(m["id"]).removeprefix("models/") for m in response.json().get("data", []) if m.get("id")})


def _message(message: dict) -> dict:
    """Message au format d'Ollama → format d'OpenAI (images jointes au texte)."""
    images = message.get("images")
    if not images:
        return message
    parts = [{"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image}"}} for image in images]
    return {"role": message["role"], "content": [{"type": "text", "text": message["content"]}, *parts]}


def _choices(schema: dict | None, temperature: float | None) -> dict[str, list[dict]]:
    """Réglages, du préféré à l'absence de réglage : tous les modèles n'acceptent pas tout."""
    formats: list[dict] = [{}]
    if schema:
        formats = [
            {"response_format": {"type": "json_schema", "json_schema": {"name": "reponse", "schema": schema}}},
            {"response_format": {"type": "json_object"}},
            {},
        ]
    return {
        # Sans cela, un modèle qui raisonne peut réfléchir plusieurs minutes avant le premier mot
        "reasoning": [{"reasoning_effort": "none"}, {"reasoning_effort": "low"}, {}],
        "format": formats,
        "temperature": [{}] if temperature is None else [{"temperature": temperature}, {}],
    }


def _simplify(level: dict[str, int], choices: dict[str, list[dict]], refusal: str) -> bool:
    """Assouplit le réglage que le refus désigne, sinon le premier possible. Faux s'il n'en reste aucun."""
    left = [name for name in choices if level[name] + 1 < len(choices[name])]
    if not left:
        return False
    blamed = [name for name in left if any(word in refusal.lower() for word in _BLAME[name])]
    level[(blamed or left)[0]] += 1
    return True


async def stream_chat(
    messages: Sequence[dict],
    timeout: httpx.Timeout,
    schema: dict | None = None,
    temperature: float | None = None,
    think: bool = False,
) -> AsyncIterator[str]:
    remote = current()
    assert remote
    base = {"model": remote.model, "messages": [_message(m) for m in messages], "stream": True}
    if schema:
        # Répété dans la consigne : certains fournisseurs ignorent `response_format`
        rule = f"\n\nRéponds uniquement avec un objet JSON conforme à ce schéma :\n{json.dumps(schema, ensure_ascii=False)}"
        base["messages"][-1] = {**base["messages"][-1], "content": base["messages"][-1]["content"] + rule}
    choices = _choices(schema, temperature)
    if think:
        # Le modèle raisonne à sa façon : aucun réglage imposé
        choices["reasoning"] = [{}]
    known = (remote.url, remote.model, bool(schema), think)
    level = dict(_accepted.get(known) or dict.fromkeys(choices, 0))
    waits = 0

    async with httpx.AsyncClient(timeout=timeout) as client:
        while True:
            payload = dict(base)
            for name, options in choices.items():
                payload |= options[min(level[name], len(options) - 1)]
            async with client.stream(
                "POST", f"{remote.url}/chat/completions", json=payload, headers=remote.headers
            ) as response:
                if response.is_success:
                    _accepted[known] = level
                    async for text in _tokens(response):
                        yield text
                    return
                await response.aread()
                refused = response.status_code in (400, 422) and "api key" not in response.text.lower()
                busy = response.status_code in (429, 503) and waits < len(RETRY_DELAYS)
                if not busy and not (refused and _simplify(level, choices, response.text)):
                    response.raise_for_status()
                retry_after = response.headers.get("retry-after", "")
            if busy:
                delay = float(retry_after) if retry_after.replace(".", "", 1).isdigit() else RETRY_DELAYS[waits]
                await asyncio.sleep(min(delay, RETRY_DELAYS[-1]))
                waits += 1


async def _tokens(response: httpx.Response) -> AsyncIterator[str]:
    async for line in response.aiter_lines():
        data = line.removeprefix("data:").strip()
        if not line.startswith("data:") or not data:
            continue
        if data == "[DONE]":
            return
        chunk = json.loads(data)
        if chunk.get("error"):
            raise httpx.ReadError("flux interrompu par le fournisseur")
        for choice in chunk.get("choices") or []:
            if text := (choice.get("delta") or {}).get("content"):
                yield text
