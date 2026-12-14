"""Configuration du service IA (variables d'environnement, puis .env à la racine du dépôt)."""
import os
from pathlib import Path

from dotenv import load_dotenv

# Même fichier que l'API NestJS ; les variables déjà définies restent prioritaires
load_dotenv(Path(__file__).resolve().parents[2] / ".env")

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
# Durée pendant laquelle Ollama garde les modèles chargés (le premier chargement est lent)
KEEP_ALIVE = os.getenv("KEEP_ALIVE", "30m")
