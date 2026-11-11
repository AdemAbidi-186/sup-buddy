# Sup'Buddy — version web

Projet Web, Sup'Com Tunis — ABIDI Adem · CHAKCHOUK Mohamed.

## Architecture
```
Navigateur (Angular :4200) ⇄ API NestJS (:3000) ⇄ Service IA FastAPI (:8000) ⇄ Ollama (:11434)
                                  │                       │
                             PostgreSQL            Index vectoriel + BM25
```

## Arborescence
```
SupBuddy/
├─ frontend/      Angular : pages, composants, charte graphique (src/styles/_tokens.scss)
├─ backend/       NestJS : comptes, chats, étude, progression, admin
├─ ai-service/    FastAPI : indexation des cours, recherche, génération (quiz, examens)
├─ prototypes/    maquettes HTML/CSS de l'objectif 2
├─ docs/          livrables (objectif-1, objectif-2)
├─ scripts/       start-dev.ps1 : lance les 3 services
└─ .env.example   variables d'environnement
```

## Démarrage
1. Générer les projets : voir `frontend/README.md` et `backend/README.md`.
2. Installer le service IA : voir `ai-service/README.md`.
3. Copier `.env.example` en `.env`.
4. Lancer Ollama, puis `scripts/start-dev.ps1`.
