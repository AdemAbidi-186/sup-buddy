"""Le modèle de rédaction, où qu'il soit : Ollama sur ce PC, ou un fournisseur en ligne.

Le reste du service passe par ici et n'a pas à savoir lequel répond.
"""
from __future__ import annotations

import json
import re
from typing import Any, AsyncIterator, Sequence

import httpx

from app import config, ollama, remote

_TIMEOUT = httpx.Timeout(config.LLM_TIMEOUT, connect=5.0)


async def is_up() -> bool:
    return bool(remote.current()) or await ollama.is_up()


async def reads_images() -> bool:
    """En ligne, l'API NestJS sait si le modèle lit les images (vérifié avec la clé) et ne les envoie qu'alors."""
    return bool(remote.current()) or await ollama.reads_images()


def explain(error: httpx.HTTPError) -> str:
    """Message destiné à l'étudiant."""
    if remote.current():
        return remote.explain(error)
    if isinstance(error, httpx.ConnectError):
        return "Ollama n'est pas démarré : le modèle d'IA est indisponible."
    if isinstance(error, httpx.HTTPStatusError):
        if error.response.status_code == 404:
            return f"Le modèle « {ollama.model()} » n'est pas installé dans Ollama."
        return "Le modèle d'IA a rencontré une erreur. Réessayez."
    return "Le modèle d'IA ne répond plus. Réessayez."


def stream_chat(
    messages: Sequence[dict],
    timeout: httpx.Timeout = _TIMEOUT,
    schema: dict | None = None,
    temperature: float = config.LLM_TEMPERATURE,
    max_tokens: int | None = None,
    local_model: str | None = None,
    think: bool = False,
) -> AsyncIterator[str]:
    """Réponse du modèle, fragment par fragment. `max_tokens` et `local_model` ne concernent qu'Ollama :
    les fournisseurs en ligne ne s'accordent pas sur le nom de la limite, et n'en ont pas besoin.
    `think` laisse un modèle qui raisonne le faire avant de répondre : plus juste, mais plus lent."""
    if remote.current():
        return remote.stream_chat(messages, timeout, schema, temperature, think)
    overrides: dict[str, Any] = {"options": {"temperature": temperature, **({"num_predict": max_tokens} if max_tokens else {})}}
    if schema:
        overrides["format"] = schema
    if local_model:
        overrides["model"] = local_model
    if think:
        overrides["think"] = True
    return ollama.stream_chat(messages, timeout, **overrides)


async def ask_json(messages: Sequence[dict], schema: dict, temperature: float) -> dict | None:
    """Réponse du modèle conforme au schéma JSON, ou None si elle est incomplète.

    Lue en flux : LLM_TIMEOUT s'applique alors au silence du modèle, pas à la durée totale.
    """
    text = "".join([t async for t in stream_chat(messages, schema=schema, temperature=temperature, max_tokens=1800)])
    # Un fournisseur peut entourer le JSON d'une phrase ou d'un bloc de code
    found = re.search(r"\{.*\}", text, re.DOTALL)
    try:
        reply = conform(json.loads(found[0]), schema) if found else None
    except ValueError:
        return None
    return reply if isinstance(reply, dict) else None


_TYPES = {"object": dict, "array": list, "string": str, "integer": int, "boolean": bool, "number": (int, float)}


def conform(value: Any, schema: dict) -> Any:
    """`value` sans les éléments de liste hors schéma, ou None si elle n'y répond pas.

    Ollama impose le schéma au modèle, pas tous les fournisseurs en ligne.
    """
    kind = schema.get("type", "object")
    if not isinstance(value, _TYPES[kind]) or (kind == "integer" and isinstance(value, bool)):
        return None
    if "enum" in schema and value not in schema["enum"]:
        return None
    if kind == "array":
        items = [conform(v, schema["items"]) for v in value]
        return [v for v in items if v is not None]
    if kind == "object":
        properties = schema.get("properties", {})
        result = {k: conform(v, properties[k]) for k, v in value.items() if k in properties}
        return None if any(result.get(k) is None for k in schema.get("required", [])) else result
    return value
