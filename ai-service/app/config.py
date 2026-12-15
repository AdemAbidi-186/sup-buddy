"""Configuration du service IA (variables d'environnement, puis .env à la racine du dépôt)."""
import os
from pathlib import Path

from dotenv import load_dotenv

# Même fichier que l'API NestJS ; les variables déjà définies restent prioritaires
load_dotenv(Path(__file__).resolve().parents[2] / ".env")

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
LLM_MODEL = os.getenv("LLM_MODEL", "qwen3.5:9b")
# Lecture des pages scannées : le modèle doit accepter les images (Qwen 3.5 le fait)
# vide : le modèle de rédaction choisi dans l'administration
OCR_MODEL = os.getenv("OCR_MODEL") or None
EMBED_MODEL = os.getenv("EMBED_MODEL", "bge-m3")
DATA_DIR = os.getenv("DATA_DIR", "data")

# Durée maximale d'une génération, en secondes
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "60"))
# Créativité du modèle : basse pour rester fidèle aux extraits
LLM_TEMPERATURE = float(os.getenv("LLM_TEMPERATURE", "0.2"))
# Nombre de passages conservés après reclassement
MAX_PASSAGES = int(os.getenv("MAX_PASSAGES", "4"))
# Un fournisseur en ligne accepte un contexte bien plus grand que le modèle local
API_MAX_PASSAGES = int(os.getenv("API_MAX_PASSAGES", "10"))
# Taille du contexte envoyé à Ollama
NUM_CTX = int(os.getenv("NUM_CTX", "4096"))
# Durée pendant laquelle Ollama garde les modèles chargés (le premier chargement est lent)
KEEP_ALIVE = os.getenv("KEEP_ALIVE", "30m")
