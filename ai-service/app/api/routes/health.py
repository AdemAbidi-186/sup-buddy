from fastapi import APIRouter

from app import config, ollama

router = APIRouter()


@router.get("/health")
async def health():
    """État du service : l'API NestJS s'en sert pour savoir si le modèle est disponible."""
    up = await ollama.is_up()
    return {
        "status": "ok",
        "ollama": up,
        "model": config.LLM_MODEL,
        "embedModel": config.EMBED_MODEL,
    }
