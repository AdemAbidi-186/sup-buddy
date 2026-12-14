"""Résultat de la lecture d'un cours, renvoyé à l'API NestJS."""
from __future__ import annotations

from pydantic import BaseModel


class ExtractedPassage(BaseModel):
    page: int
    text: str


class ExtractResponse(BaseModel):
    pageCount: int
    passages: list[ExtractedPassage]
    # Pages scannées, dont le texte n'a pas pu être lu
    scannedPages: list[int]
