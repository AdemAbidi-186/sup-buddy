"""Schémas échangés avec l'API NestJS.

Les noms de champs sont identiques côté TypeScript
(`backend/src/rag-client/rag-events.ts`) pour éviter toute traduction.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class Passage(BaseModel):
    documentId: str
    documentName: str
    pageNumber: int
    text: str


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AskOptions(BaseModel):
    """Réglages de l'assistant (Administration, Système), envoyés par l'API à chaque question."""

    # Hors des cours : culture générale, ou recherche sur le web
    generalKnowledge: bool = False
    webSearch: bool = False
    # Laisser un modèle qui raisonne le faire avant de répondre
    thinking: bool = False
    rewriteFollowUps: bool = True
    # Code Python à faire exécuter : seulement pour un administrateur, si c'est permis
    python: bool = False


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    scope: str = "all"
    passages: list[Passage] = Field(default_factory=list)
    # Par cours (documentId) : sigle → signification, relevées par l'API dans tout le cours
    acronyms: dict[str, dict[str, str]] = Field(default_factory=dict)
    history: list[ChatTurn] = Field(default_factory=list)
    # true : flux SSE ; false : réponse JSON d'un seul bloc
    stream: bool = True
    options: AskOptions = Field(default_factory=AskOptions)
    # Images jointes à la question, en JPEG encodé en base64
    images: list[str] = Field(default_factory=list, max_length=1)


class Source(BaseModel):
    documentId: str
    documentName: str
    pageNumber: int
    highlightedText: str


class WebSource(BaseModel):
    title: str
    url: str


# course : d'après les cours ; general : culture générale ; web : sites trouvés ; chat : sans recherche
Kind = Literal["course", "general", "web", "chat"]


class AskResponse(BaseModel):
    content: str
    sources: list[Source]
    mode: Literal["live", "mock"]
    kind: Kind = "course"
    web: list[WebSource] = Field(default_factory=list)
