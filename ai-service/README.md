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
| `POST /documents/extract?extension=.pdf` | Fichier PDF, DOCX ou PPTX (corps brut) → passages avec leur page, et pages scannées non lues |
| `POST /study/generate` | Passages → QCM ou flashcards vérifiés, avec leur page |
| `POST /ask` | Question + passages → réponse JSON, ou flux SSE si `"stream": true` |

Le flux SSE utilise les mêmes événements que l'API NestJS : `status`, `sources`,
`token`, `done`, `error`.

## Réponse à une question

1. Une question de suivi (« quels sont ses avantages ? ») est d'abord réécrite pour se comprendre seule.
2. Les passages sont reclassés par similarité (`bge-m3`) et les `MAX_PASSAGES` meilleurs donnés au modèle.
3. Si aucun n'aide à répondre, le modèle écrit `HORS_COURS` : l'étudiant reçoit un message clair, sans source.
   Un seuil de similarité ne suffit pas : « la photosynthèse » ressemble plus aux cours d'optique (0,55) que
   « la borne de Cramér-Rao » à son propre cours (0,50).
4. Une fois la réponse écrite, seules les pages qu'elle cite restent affichées comme sources.

La qualité se mesure avec [evaluation/](../evaluation/README.md).

## Génération d'exercices

Le modèle rédige par lots de 5 à partir de 6 passages. Un élément n'est renvoyé que si :

1. sa forme est correcte (4 options différentes, un passage source existant, pas de renvoi à « l'extrait ») ;
2. ses formules figurent telles quelles dans le passage cité ;
3. le modèle, relisant la question sans connaître la réponse prévue, trouve cette seule réponse
   (pour une flashcard : confirme que le verso est exact) ;
4. il ne répète pas une question déjà posée.

Les éléments écartés sont remplacés par d'autres lots (deux au plus).

## Configuration

Ces variables se règlent dans le `.env` à la racine du dépôt (voir `.env.example`).
Les modèles s'installent avec `ollama pull qwen3.5:9b` et `ollama pull bge-m3`.

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `OLLAMA_URL` | `http://localhost:11434` | Adresse d'Ollama |
| `LLM_MODEL` | `qwen3.5:9b` | Modèle de rédaction |
| `EMBED_MODEL` | `bge-m3` | Modèle de similarité pour le reclassement |
| `MAX_PASSAGES` | `4` | Passages conservés après reclassement |
| `LLM_TIMEOUT` | `60` | Silence maximal du modèle avant abandon (secondes) |
| `NUM_CTX` | `4096` | Taille du contexte envoyé au modèle |
| `KEEP_ALIVE` | `30m` | Durée pendant laquelle Ollama garde les modèles chargés |

Si Ollama est absent, `POST /ask` répond 503 et l'API NestJS prend le relais avec sa recherche locale.

## Vérifier

```bash
curl http://localhost:8000/health
# {"status":"ok","ollama":true,"model":"qwen3.5:9b","embedModel":"bge-m3"}
```

Côté API NestJS, activer le service avec `RAG_MODE=live` et
`AI_SERVICE_URL=http://localhost:8000`.

```bash
pip install -r requirements-dev.txt
python -m pytest
```

`data/` (cours importés, index, cache OCR) n'est pas versionné.
