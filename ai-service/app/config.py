"""Configuration du service IA (lue depuis les variables d'environnement)."""
import os

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
LLM_MODEL = os.getenv("LLM_MODEL", "qwen3.5:9b")
EMBED_MODEL = os.getenv("EMBED_MODEL", "bge-m3")
DATA_DIR = os.getenv("DATA_DIR", "data")

# Durée maximale d'une génération, en secondes
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "60"))
# Créativité du modèle : basse pour rester fidèle aux extraits
LLM_TEMPERATURE = float(os.getenv("LLM_TEMPERATURE", "0.2"))
# Nombre de passages conservés après reclassement
MAX_PASSAGES = int(os.getenv("MAX_PASSAGES", "4"))
# Taille du contexte envoyé à Ollama
NUM_CTX = int(os.getenv("NUM_CTX", "4096"))
