"""Lecture des cours importés : extraction du texte et découpage en passages.

Le fichier arrive tel quel dans le corps de la requête. Rien n'est conservé ici :
l'API NestJS stocke le fichier et les passages.
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from app.rag.chunking import split_text
from app.rag.ingest import SUPPORTED_EXTENSIONS, UnreadableDocument, extract
from app.schemas.documents import ExtractedPassage, ExtractResponse

router = APIRouter()
logger = logging.getLogger("uvicorn.error")

# Même limite que l'import côté NestJS
MAX_BYTES = 25 * 1024 * 1024


def _process(data: bytes, extension: str) -> ExtractResponse:
    result = extract(data, extension)
    passages = [ExtractedPassage(page=page, text=chunk) for page, text in result.pages for chunk in split_text(text)]
    return ExtractResponse(pageCount=result.page_count, passages=passages, scannedPages=result.scanned_pages)


@router.post("/extract")
async def extract_document(request: Request, extension: str) -> ExtractResponse:
    if extension not in SUPPORTED_EXTENSIONS:
        raise HTTPException(415, "Format non pris en charge.")

    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "Fichier trop volumineux.")

    try:
        # La lecture d'un gros PDF prend quelques secondes : hors de la boucle d'événements
        return await run_in_threadpool(_process, bytes(data), extension)
    except UnreadableDocument as error:
        logger.warning("Document illisible (%s) : %r", extension, error.__cause__ or error)
        raise HTTPException(422, str(error)) from error
