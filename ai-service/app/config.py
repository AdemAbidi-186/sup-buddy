"""Configuration du service IA (lue depuis les variables d'environnement)."""
import os

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
LLM_MODEL = os.getenv("LLM_MODEL", "qwen3.5:9b")
EMBED_MODEL = os.getenv("EMBED_MODEL", "bge-m3")
DATA_DIR = os.getenv("DATA_DIR", "data")
