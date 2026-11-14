# API Sup'Buddy — NestJS

```bash
npm install
npm run start:dev    # http://localhost:3000/api, rechargement automatique
npm test             # tests unitaires et tests d'API (Jest + Supertest)
```

Au premier démarrage, `data/db.json` est créé avec les données de démonstration (`src/storage/seed.ts`).
Supprimez `data/` pour revenir à cet état.

## Organisation de `src`

| Dossier | Rôle |
|---|---|
| `modules/auth` | inscription, connexion, émission du JWT |
| `modules/users` | profil, série de jours d'activité |
| `modules/subjects` | matières |
| `modules/documents` | import, découpage en passages, suppression |
| `modules/chats` | conversations, export Markdown |
| `modules/study` | QCM, examens blancs, flashcards (SM-2), fiches, résolution guidée |
| `modules/progress` | statistiques, carte du cours, journal d'activité |
| `modules/admin`, `contact`, `search` | console d'administration, formulaire de contact, recherche globale |
| `rag-client/` | recherche BM25 locale, ou relais vers le service IA si `RAG_MODE=live` |
| `storage/` | base JSON (`DbService`) et données de démonstration |
| `common/` | guard JWT + rôles, décorateurs `@CurrentUser` et `@Roles` |
