"""Point d'entrée du service IA : uvicorn app.main:app --reload --port 8000"""
from fastapi import FastAPI

from app.api.routes import ask, documents, health, study

app = FastAPI(title="Sup'Buddy AI service")
app.include_router(health.router)
app.include_router(documents.router, prefix="/documents", tags=["documents"])
app.include_router(ask.router, prefix="/ask", tags=["ask"])
app.include_router(study.router, prefix="/study", tags=["study"])
