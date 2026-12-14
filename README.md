# Sup'Buddy

Assistant de révision pour les étudiants de SUP'COM : on importe ses cours, on pose des questions dont
les réponses **citent le document et la page**, puis on s'entraîne avec des QCM, des flashcards à
répétition espacée et des examens blancs.

Sup'Buddy est la version web d'**ASK**, notre application de bureau (Python / Tkinter) de RAG local.
Les matières, les cours et les fonctionnalités de démonstration reprennent ceux d'ASK.

> Projet Web — Objectif 4 : finalisation du frontend et optimisation du site
> (voir [Finalisation et optimisation](#finalisation-et-optimisation-objectif-4)).

---

## Lancer le projet

Prérequis : **Node.js 22+** et npm. Aucune base de données ni service externe n'est nécessaire.

```bash
npm run setup        # installe les dépendances du site et de l'API
npm run api          # terminal 1 : API NestJS sur http://localhost:3000/api
npm start            # terminal 2 : site Angular sur http://localhost:4200
```

Sous Windows, `scripts\start-dev.ps1` ouvre les deux terminaux d'un coup.
En développement, Angular relaie `/api` vers le port 3000 (`proxy.conf.json`).

**Comptes de démonstration** (créés au premier démarrage de l'API) :

| Rôle | E-mail | Mot de passe |
|---|---|---|
| Étudiant | `demo@supbuddy.tn` | `demo1234` |
| Administrateur | `admin@supbuddy.tn` | `admin1234` |

La page de connexion propose aussi deux boutons qui remplissent ces comptes. On peut également créer un compte depuis `/register`.

Les données sont enregistrées dans `backend/data/db.json` (avec les fichiers importés). Pour repartir des
données de démonstration, arrêtez l'API et supprimez `backend/data/`.

| Commande | Rôle |
|---|---|
| `npm test` | tests du site (Vitest) puis de l'API (Jest + Supertest) |
| `npm run build` | build de production du site (SSR) et de l'API |
| `npm run serve:ssr:supbuddy-frontend` | sert le build SSR sur le port 4000 (relaie `/api` vers `API_URL`) |

Les variables d'environnement facultatives sont décrites dans `.env.example`.

---

## Choix techniques

| Couche | Choix | Pourquoi |
|---|---|---|
| Site | **Angular 22** (composants autonomes, signals, SSR) | Cadre complet : routage, formulaires réactifs, client HTTP et intercepteurs intégrés, typage strict. Les pages publiques sont pré-rendues côté serveur. |
| État | **Signals Angular** dans des services | État partagé simple et réactif, sans bibliothèque supplémentaire. |
| API | **NestJS 11** | Même organisation qu'Angular (modules, services, injection de dépendances, guards), validation déclarative des données (`class-validator`), structure prête pour grandir. |
| Authentification | JWT + bcrypt | Sessions sans état ; mots de passe hachés ; rôles étudiant / administrateur vérifiés côté API. |
| Stockage | Fichier JSON (`DbService`) | « Backend minimal » demandé par l'objectif : aucune installation. Seul ce service changera lors du passage à PostgreSQL. |
| Recherche | BM25 dans `rag-client`, puis `ai-service` en mode live | Réponses extractives, sourcées et déterministes sans modèle ; avec `RAG_MODE=live`, les passages sont reclassés et la réponse rédigée par Ollama, en flux. |

### Chaîne de réponse

```
Navigateur ──► Angular ──/api──► NestJS ──rag-client──► ai-service (FastAPI) ──► Ollama
                                   │                    reclassement + rédaction
                                   └── data/db.json     repli automatique sur la recherche BM25
```

L'API NestJS reste la seule à connaître les documents : `rag-client` retrouve les passages
(et les affiche comme sources), puis les transmet à `ai-service`, qui les reclasse avec
`bge-m3`, rédige avec le modèle et diffuse les mots au fil de l'eau (SSE).
`RAG_MODE=live` (avec `AI_SERVICE_URL`) active le modèle ; par défaut, tout fonctionne sans
IA grâce à des réponses extractives. Si le service tombe avant le premier mot, `rag-client`
bascule sur ce repli ; s'il tombe en cours de rédaction, la réponse partielle est conservée.

---

## Fonctionnalités développées

**Site public**
- **Accueil** : présentation et parcours « comment ça marche ».
- **Inscription** : formulaire réactif validé (nom, e-mail, mot de passe ≥ 8 caractères avec un chiffre, confirmation, indicateur de robustesse, consentement), erreurs de l'API affichées (e-mail déjà utilisé).
- **Connexion** : validation, affichage du mot de passe, retour à la page demandée après connexion.
- **Contact** : objet, compteur de caractères ; les messages arrivent dans la console d'administration.

**Espace étudiant** (protégé par JWT)
- **Tableau de bord** : cours indexés, cartes à réviser, taux de réussite, minutes d'étude des 7 derniers jours, notions à retravailler, activité récente.
- **Assistant** : questions sur tous les cours, une matière ou un document ; réponse affichée au fil de la rédaction, bouton d'arrêt, badge indiquant le service IA ou la recherche locale ; réponses citant document et page ; panneau affichant le passage cité ; historique des conversations, suppression, export Markdown.
- **Mes cours** : import par glisser-déposer (PDF, TXT, MD, DOCX, PPTX ; 25 Mo max), indexation suivie en direct, filtres par titre et par matière ; les fichiers texte deviennent immédiatement interrogeables.
- **S'entraîner** :
  - QCM corrigés par l'API (la bonne réponse n'est jamais envoyée avant la réponse de l'étudiant) ;
  - flashcards avec planification **SM-2** et création de cartes ;
  - examen blanc chronométré (copie ramassée à la fin du temps, note sur 20, corrigé détaillé) ;
  - fiche de synthèse par document ;
  - résolution guidée d'un énoncé d'exercice.
- **Progression** : indicateurs et carte du cours (maîtrise par notion et par matière).
- **Historique** : activité regroupée par jour, filtres et recherche, accès aux conversations.
- **Recherche globale** (barre du haut, `Ctrl K`) : cours, passages, conversations et flashcards.

**Administration** (rôle admin) : gestion des comptes (rôle, suppression), des matières, lecture des
messages de contact, état des services (API, service IA, index).

**Transversal** : navigation par menu latéral (tiroir sur tablette et mobile), mise en page adaptée du
mobile au bureau, notifications (toasts), états vides et de chargement, titres de page, balises sémantiques
et attributs ARIA, thème « cahier de révision » défini par variables CSS.

---

## Finalisation et optimisation (Objectif 4)

**Pages et composants**
- Toutes les pages du sitemap sont routées (11 routes chargées à la demande) ; composants partagés
  réutilisés partout : gabarit public, barre du haut, menu latéral, bascule jour/nuit (`ThemeToggle`),
  états vides, toasts.
- **Film « Comment ça marche »** sur l'accueil : salle animée en 3D isométrique, lignes de rappel,
  loupe « rayons X », lecteur de cartes perforées et QCM jouable.

**UX / UI**
- **Mode sombre** (« tableau noir ») sur toutes les pages : suit le réglage du système tant que
  l'utilisateur n'a rien choisi, choix mémorisé, appliqué avant l'affichage (pas de flash blanc).
- **Sons d'interface** discrets dans l'espace étudiant, avec interrupteur et volume ; le film reste muet
  tant qu'on ne l'active pas.
- Animations légères (surligneur du menu, transitions, film) désactivées si l'utilisateur demande
  moins d'animations (`prefers-reduced-motion`) ; navigation adaptée au mobile et à la tablette.
- Accessibilité : libellés ARIA explicites, couleurs du thème sombre choisies pour garder le contraste, police lisible
  (Atkinson Hyperlegible).

**Performances**
- Routes chargées à la demande et pages publiques pré-rendues (SSR).
- Le film de l'accueil est chargé seulement à l'approche (`@defer (on viewport)`) : le code propre à
  l'accueil passe à ~7 kB, le film (45 kB gzip) arrive ensuite.
- Le film se met en pause hors de l'écran ; un seul moteur audio partagé.
- Budgets de taille respectés au build de production (styles du film répartis par fonction).

**Qualité du code** : Prettier, TypeScript strict, tests unitaires (Vitest) sur les services de thème,
de sons et la géométrie du film, tests d'API (Jest + Supertest).

---

## Organisation du code

```
src/app/                      Site Angular
  core/                       services API (auth, documents, chat, study, progress, admin), modèles,
                              guards, intercepteur JWT
  shared/components/          gabarits et composants réutilisables (menu, barre de recherche, toasts…)
  features/<rubrique>/        une rubrique du sitemap = pages/ + components/
backend/src/                  API NestJS
  modules/                    auth, users, subjects, documents, chats, study, progress, admin, contact, search
  rag-client/                 recherche BM25 et client du service IA
  storage/                    base JSON et données de démonstration
  common/                     guard JWT et rôles, décorateurs
backend/test/                 tests unitaires et tests d'API
ai-service/                   squelette du futur service IA (FastAPI)
docs/                         livrables des objectifs 1 et 2
prototypes/                   maquettes HTML de l'objectif 2
```

### Principales routes de l'API (`/api`)

| Méthode et route | Accès | Rôle |
|---|---|---|
| `POST /auth/register`, `POST /auth/login` | public | inscription, connexion (JWT) |
| `GET, PATCH /users/me` | connecté | profil |
| `GET /subjects` · `POST, DELETE /subjects/:id` | public · admin | matières |
| `GET, POST /documents` · `DELETE /documents/:id` | connecté · admin | bibliothèque de cours |
| `POST /chats/ask` · `GET /chats` · `GET /chats/:id/export` | connecté | assistant et historique |
| `GET /study/quiz` · `POST /study/quiz/answer` | connecté | QCM corrigé côté serveur |
| `GET /study/exam` · `POST /study/exam/submit` | connecté | examen blanc |
| `GET, POST /study/flashcards` · `POST /study/flashcards/:id/review` | connecté | flashcards SM-2 |
| `GET /study/summary/:documentId` · `POST /study/solve` | connecté | fiche, résolution guidée |
| `GET /progress/stats`, `/progress/course-map`, `/progress/history` | connecté | progression |
| `GET /search?q=` | connecté | recherche globale |
| `POST /contact` | public | formulaire de contact |
| `GET /admin/users`, `/admin/status`, `/admin/contact-messages` | admin | console d'administration |

---

## Tests

- **API** (`backend/test`, 18 tests) : algorithme SM-2, découpage et classement de la recherche,
  inscription et connexion, protection des routes et des rôles, isolement des conversations entre utilisateurs,
  QCM qui ne divulgue pas la réponse, formulaire de contact.
- **Site** (`src/app/**/*.spec.ts`, 12 tests) : session et intercepteur JWT (dont l'expiration),
  gardes de navigation, messages d'erreur de l'API.

## Limites connues

- Sans le service IA, les réponses sont **extractives** (passages les plus pertinents, cités) et non rédigées.
- Le texte des PDF n'est pas encore extrait côté API : un PDF importé est listé et compté, mais seuls les
  fichiers texte (et les cours de démonstration) sont interrogeables. L'extraction et l'OCR d'ASK
  arriveront avec le service IA.
