# Backend — API NestJS

Pour générer le projet NestJS **dans ce dossier** :

```bash
cd backend
npx @nestjs/cli@latest new . --skip-git --package-manager npm
```

## Organisation de `src`
| Dossier | Rôle |
|---|---|
| `modules/auth` | inscription, connexion, JWT |
| `modules/users` | profils, rôles (étudiant / admin) |
| `modules/subjects` | matières |
| `modules/documents` | import et liste des cours (fichiers transmis au service IA) |
| `modules/chats` | conversations, historique, export |
| `modules/study` | quiz, flashcards (SM-2), examens blancs |
| `modules/progress` | statistiques, points faibles, carte de cours |
| `modules/admin` | console d'administration |
| `rag-client/` | client HTTP vers le service IA (FastAPI), relais du streaming SSE |
| `common/` | guards, décorateurs, filtres d'erreurs, DTO partagés |
| `database/` | migrations PostgreSQL |
