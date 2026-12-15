# Service IA — Python / FastAPI

Chaîne complète : **Angular → API NestJS → ce service → Ollama** (ou un fournisseur en ligne).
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
| `POST /documents/extract?extension=.pdf` | Fichier PDF, DOCX ou PPTX (corps brut) → passages avec leur page, et liste des pages scannées |
| `POST /documents/ocr?page=4` | PDF (corps brut) → passages d'une page scannée, lue par le modèle (503 si Ollama ou le modèle manque) |
| `POST /documents/classify` | Titre, début du cours et matières connues → matière, existante ou nouvelle (vide si inconnue) |
| `GET /llm/models` · `POST /llm/check` | Modèles d'un fournisseur en ligne · essai du modèle choisi, avec et sans image |
| `POST /study/generate` | Passages → QCM ou flashcards vérifiés, avec leur page |
| `POST /ask` | Question + passages (+ réglages, image) → réponse JSON, ou flux SSE si `"stream": true` |
| `GET /llm/local-models` | Modèles installés dans Ollama, pour le choix du modèle local |
| `POST /python/run` · `POST /python/fix` | Exécute un code approuvé par un administrateur (sortie, erreur, figures) · version corrigée d'un code qui a échoué |

Le flux SSE utilise les mêmes événements que l'API NestJS : `status`, `sources`,
`token`, `done`, `error`.

## Réponse à une question

1. Une question de suivi (« quels sont ses avantages ? ») est d'abord réécrite pour se comprendre seule (désactivable).
2. Les passages sont reclassés par similarité (`bge-m3`) et les `MAX_PASSAGES` meilleurs donnés au modèle.
3. Si aucun n'aide à répondre, le modèle écrit `HORS_COURS`. Un seuil de similarité ne suffit pas : « la photosynthèse »
   ressemble plus aux cours d'optique (0,55) que « la borne de Cramér-Rao » à son propre cours (0,50).
   Selon les réglages (`options` de la requête, choisis dans l'administration), comme dans ASK :
   - recherche sur **Wikipédia** (`app/web.py`, API publique, sans clé ; seule la question part) puis réponse qui cite les articles ;
   - sinon réponse de **culture générale** ;
   - les deux désactivés : message clair, sans source.
   La réponse hors cours commence par « Vos cours ne traitent pas cette question », sans aucune page de cours ;
   `done.kind` vaut `web` (avec les seuls articles cités dans `done.web`) ou `general`. « /web question » interroge
   Wikipédia directement. Avec une image, aucune recherche : la question seule ne dit pas quoi chercher.
4. Une fois la réponse écrite, seules les pages qu'elle cite restent affichées comme sources.
5. Une image jointe (`images`, JPEG en base64) est donnée au modèle avec les extraits ; un modèle local qui ne lit pas
   les images (capacité « vision » d'Ollama) répond qu'il ne peut pas la lire.
6. `options.thinking` laisse raisonner les modèles qui le font (plus lent) ; `options.python` ajoute au prompt les règles
   d'écriture du code Python d'ASK (l'API ne le met que pour un administrateur, si l'exécution est permise).

Le modèle local et la durée de chargement choisis dans l'administration arrivent dans les en-têtes `X-Local-Model`
et `X-Keep-Alive`, comme la clé d'un fournisseur en ligne : un changement vaut dès la question suivante.

## Exécution du code Python

Adaptée d'ASK (`src/python_sandbox.py`) : un processus neuf par exécution (`python -I`, dossier temporaire), arrêté
au bout du temps choisi, sortie limitée, figures matplotlib renvoyées en PNG. Ce n'est **pas** un bac à sable : le code
a les droits du service sur le PC. L'API NestJS ne l'appelle que pour un administrateur, si l'exécution est permise,
après son accord sur le code affiché.

La qualité se mesure avec [evaluation/](../evaluation/README.md).

## Génération d'exercices

Le modèle rédige par lots de 5 à partir de 6 passages. Un élément n'est renvoyé que si :

1. sa forme est correcte (4 options différentes, un passage source existant, pas de renvoi à « l'extrait ») ;
2. ses formules figurent telles quelles dans le passage cité ;
3. le modèle, relisant la question sans connaître la réponse prévue, trouve cette seule réponse
   (pour une flashcard : confirme que le verso est exact) ;
4. il ne répète pas une question déjà posée.

Les éléments écartés sont remplacés par d'autres lots (deux au plus).

## Pages scannées

`/documents/extract` les repère sans les lire. L'API les demande ensuite une par une à `/documents/ocr`, en arrière-plan,
et garde les numéros de celles qui restent : la lecture reprend après un arrêt.

La page devient une image donnée au modèle de rédaction, qui sait lire les images : rien de plus à installer, et le
manuscrit est lu aussi. Sur un gribouillis, le modèle peut répéter le même signe sans fin : sa réponse est alors coupée.

## Matière d'un cours

Le modèle nomme d'abord le thème, puis la matière idéale, et dit enfin si une matière existante convient. Sans texte lisible, aucune
matière n'est créée : un titre seul ne suffit pas. Mesuré sur 90 vrais documents : environ 2 s chacun.

## Fournisseur en ligne

L'API NestJS joint `X-LLM-Url`, `X-LLM-Key` et `X-LLM-Model` à ses requêtes ; sans ces en-têtes, Ollama répond. La clé n'est ni
enregistrée ni journalisée ici. Le format est celui d'OpenAI (`/chat/completions`), repris par la plupart des fournisseurs.

Les modèles n'acceptent pas tous les mêmes réglages (raisonnement désactivé, schéma JSON, température) : celui qu'un refus désigne est
assoupli, et la combinaison acceptée est retenue. Le JSON reçu est toujours revérifié. Les passages sont reclassés par mots communs,
sans `bge-m3` : Ollama n'est pas nécessaire.

## Configuration

Ces variables se règlent dans le `.env` à la racine du dépôt (voir `.env.example`).
Les modèles s'installent avec `ollama pull qwen3.5:9b` et `ollama pull bge-m3`.

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `OLLAMA_URL` | `http://localhost:11434` | Adresse d'Ollama |
| `LLM_MODEL` | `qwen3.5:9b` | Modèle de rédaction par défaut ; l'administration peut en choisir un autre parmi ceux installés |
| `OCR_MODEL` | le modèle de rédaction | Lecture des pages scannées ; doit accepter les images |
| `EMBED_MODEL` | `bge-m3` | Modèle de similarité pour le reclassement |
| `MAX_PASSAGES` | `4` | Passages conservés après reclassement |
| `API_MAX_PASSAGES` | `10` | Passages donnés à un modèle en ligne |
| `LLM_TIMEOUT` | `60` | Silence maximal du modèle avant abandon (secondes) |
| `NUM_CTX` | `4096` | Taille du contexte envoyé au modèle |
| `KEEP_ALIVE` | `30m` | Durée pendant laquelle Ollama garde les modèles chargés |

Si Ollama est absent et qu'aucune clé n'est jointe, `POST /ask` répond 503 et l'API NestJS prend le relais avec sa recherche locale.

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
