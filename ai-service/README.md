# Service IA — Python / FastAPI

Chaîne complète : **Angular → API NestJS → ce service → Ollama**.
L'API NestJS reste la seule à connaître les documents : elle envoie les passages
retrouvés par sa recherche, ce service les reclasse, rédige la réponse et la
renvoie en flux.

```bash
cd ai-service
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Endpoints

| Route | Rôle |
| --- | --- |
| `GET /health` | État du service et disponibilité d'Ollama |
| `POST /ask` | Question + passages → réponse JSON, ou flux SSE si `"stream": true` |

Le flux SSE utilise les mêmes événements que l'API NestJS : `status`, `sources`,
`token`, `done`, `error`.

## Configuration

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `OLLAMA_URL` | `http://localhost:11434` | Adresse d'Ollama |
| `LLM_MODEL` | `qwen3.5:9b` | Modèle de rédaction |
| `EMBED_MODEL` | `bge-m3` | Modèle de similarité pour le reclassement |
| `MAX_PASSAGES` | `4` | Passages conservés après reclassement |
| `LLM_TIMEOUT` | `60` | Durée maximale d'une génération (secondes) |
| `NUM_CTX` | `4096` | Taille du contexte envoyé au modèle |

Si Ollama est absent, le service répond quand même : il reclasse les passages et
renvoie une réponse extractive, avec `mode: "mock"`.

## Vérifier

```bash
curl http://localhost:8000/health
# {"status":"ok","ollama":true,"model":"qwen3.5:9b","embedModel":"bge-m3"}
```

Côté API NestJS, activer le service avec `RAG_MODE=live` et
`AI_SERVICE_URL=http://localhost:8000`.

`data/` (cours importés, index, cache OCR) n'est pas versionné.
