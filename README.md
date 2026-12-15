# Sup'Buddy

Assistant de révision pour les étudiants de SUP'COM : on importe ses cours, on pose des questions dont
les réponses **citent le document et la page**, puis on s'entraîne avec des QCM, des flashcards à
répétition espacée et des examens blancs.

Sup'Buddy est la version web d'**ASK**, notre application de bureau (Python / Tkinter) de RAG local.
Les matières, les cours et les fonctionnalités de démonstration reprennent ceux d'ASK.

![Réponse de l'assistant avec sa formule et sa source](docs/rapport-final/captures/05-suivi.png)

> Projet Web, Sup'Com 2026 — ABIDI Adem et CHAKCHOUK Mohamed.
> [Rapport final (PDF)](docs/rapport-final/Groupe5_Projet_Web_Rapport_Final.pdf) ·
> [Déroulé de la démonstration](docs/rapport-final/deroule-demo.md) · [Captures](docs/rapport-final/captures/)

---

## Lancer le projet

Prérequis : **Node.js 22+** et npm. Aucune base de données n'est nécessaire. Le service IA (Python,
voir `ai-service/README.md`) est facultatif : il lit les PDF, DOCX et PPTX importés et rédige les réponses.

**Sous Windows : double-cliquer sur `run.bat`.** Il installe les dépendances au premier lancement, lance le service IA
s'il est installé, puis ouvre le site. À la main :

```bash
npm run setup        # installe les dépendances du site et de l'API
npm run api          # terminal 1 : API NestJS sur http://localhost:3000/api
npm start            # terminal 2 : site Angular sur http://localhost:4200
```

**Avec l'IA** : installer [Ollama](https://ollama.com) et le service IA (`ai-service/README.md`), télécharger les modèles
(`ollama pull qwen3.5:9b` et `ollama pull bge-m3`, 8 Go de mémoire graphique conseillés), puis lancer Ollama avant `run.bat`.
La première réponse prend une vingtaine de secondes, le temps de charger le modèle.

**Sans Ollama, avec une clé API** : le service IA suffit. Dans Administration, Système, « Modèle d'IA », choisir un fournisseur
(Google Gemini, OpenAI, Mistral, Groq ou OpenRouter), coller la clé et choisir un modèle ; il est essayé avant d'être enregistré.
Les questions, les passages de cours utiles et les pages scannées partent alors chez ce fournisseur, pour tous les comptes : certaines
offres gratuites l'autorisent à les réutiliser. La clé reste dans `backend/data/ai-settings.json` (non versionné) et n'est jamais réaffichée.

En développement, Angular relaie `/api` vers le port 3000 (`proxy.conf.json`).

**Comptes de démonstration** (créés au premier démarrage de l'API) :

| Rôle | E-mail | Mot de passe |
|---|---|---|
| Étudiant | `demo@supbuddy.tn` | `demo1234` |
| Administrateur | `admin@supbuddy.tn` | `admin1234` |

La page de connexion propose aussi deux boutons qui remplissent ces comptes. On peut également créer un compte depuis `/register`.
Ces mots de passe sont publics : supprimer les deux comptes avant toute mise en ligne.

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
| Recherche | BM25 dans `rag-client`, puis `ai-service` en mode live | Réponses extractives, sourcées et déterministes sans modèle ; avec `RAG_MODE=live`, les passages sont reclassés et la réponse rédigée par Ollama ou par un fournisseur en ligne, en flux. |

### Chaîne de réponse

```
Navigateur ──► Angular ──/api──► NestJS ──rag-client──► ai-service (FastAPI) ──► Ollama, ou un fournisseur en ligne
                                   │                    reclassement + rédaction
                                   └── data/db.json     repli automatique sur la recherche BM25
```

L'API NestJS reste la seule à connaître les documents : `rag-client` retrouve les passages
et les transmet à `ai-service`, qui les reclasse avec `bge-m3`, rédige avec le modèle et
diffuse les mots au fil de l'eau (SSE). Seules les pages citées par la réponse sont affichées
comme sources. Comme dans ASK, une question que les cours ne traitent pas reçoit une réponse de culture générale ou
d'après Wikipédia, annoncée dès la première phrase et marquée « Hors cours », jamais présentée comme venant du cours
(désactivable dans l'administration : l'assistant refuse alors). Les salutations reçoivent une réponse immédiate.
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
- **Assistant** : questions sur tous les cours, une matière ou un document ; réponse affichée au fil de la rédaction, bouton d'arrêt, badge indiquant le service IA ou la recherche locale, avec la raison quand le modèle n'a pas pu répondre (Ollama arrêté, clé refusée, quota épuisé) ; réponses citant document et page ; panneau affichant le passage cité ; formules LaTeX composées (KaTeX) ; graphiques tracés dans la page (courbes, surfaces 3D, constellations de points, curseurs), sans exécuter de code ; historique des conversations, suppression, export Markdown.
  Comme dans ASK : réponse immédiate aux salutations ; hors des cours, réponse de culture générale ou d'après Wikipédia (articles cités et cliquables, badge « Hors cours »), « /web question » pour chercher directement sur Wikipédia ; **image jointe** à la question (bouton, coller ou glisser : énoncé photographié, figure, courbe) ; blocs de code affichés tels quels.
  Pour un administrateur, si l'administration le permet : **exécution du code Python** proposé par l'assistant, après relecture du code complet et accord à chaque fois, avec sa sortie et ses figures, et une version corrigée proposée en cas d'erreur.
- **Mes cours** : import par glisser-déposer (PDF, TXT, MD, DOCX, PPTX ; 25 Mo max), indexation suivie en direct, filtres par titre et par matière ; les cours deviennent interrogeables avec leurs vraies pages (numéro de diapositive pour un PPTX) ; en cas d'échec, la raison est affichée et la lecture peut être relancée. Les pages scannées ou manuscrites sont lues ensuite par le modèle, une par une, avec leur avancement.
- **Matières** : par défaut, l'IA lit le début du cours et le range dans la bonne matière, ou en crée une si aucune ne convient ; l'étudiant peut aussi choisir ou créer la matière lui-même. Le classement proposé est signalé et se corrige sur la carte du cours. Sans IA, le cours est comparé à ceux déjà rangés ; dans le doute, il reste « À classer » et sera repris quand l'IA sera disponible.
- **Cours à la page citée** : chaque source (réponse, correction de QCM ou d'examen, flashcard, fiche, recherche) ouvre le cours à la
  bonne page, par-dessus l'écran en cours ; un PDF s'affiche tel quel (pdf.js) avec le passage surligné, les autres formats et les
  cours de démonstration affichent le texte de la page.
- **S'entraîner** :
  - **questions et flashcards générées depuis les cours** (un cours, une matière ou une notion), chacune avec sa page source ; la rédaction continue en arrière-plan et une question fausse peut être retirée ;
  - QCM corrigés par l'API (la bonne réponse n'est jamais envoyée avant la réponse de l'étudiant) ;
  - flashcards avec planification **SM-2** et création de cartes ;
  - examen blanc chronométré (copie ramassée à la fin du temps, note sur 20, corrigé détaillé) ;
  - fiche de synthèse par document ;
  - résolution guidée d'un énoncé d'exercice.
- **Progression** : indicateurs et carte du cours (maîtrise par notion et par matière).
- **Historique** : activité regroupée par jour, filtres et recherche, accès aux conversations.
- **Mon profil** (carte en bas du menu) : nom, chiffres clés, changement de mot de passe (déconnecte les autres appareils), suppression du compte.
- **Recherche globale** (barre du haut, `Ctrl K`) : cours, passages, conversations et flashcards.

**Administration** (rôle admin) : gestion des comptes (rôle, suppression), des matières (ajout, renommage, fusion, suppression), lecture des
messages de contact, état des services (API, service IA, index), choix du modèle d'IA (Ollama ou clé API), et réglages de l'assistant,
comme la fenêtre Settings d'ASK : culture générale et Wikipédia hors des cours, réflexion des modèles qui raisonnent, réécriture des
questions de suivi, modèle local parmi ceux installés dans Ollama et durée de chargement, lecture des pages scannées, exécution du code Python.

**Transversal** : navigation par menu latéral (tiroir sur tablette et mobile), mise en page adaptée du
mobile au bureau, notifications (toasts), états vides et de chargement, titres de page, balises sémantiques
et attributs ARIA, thème « cahier de révision » défini par variables CSS.

---

## Finalisation et optimisation (Objectif 4)

**Pages et composants**
- Toutes les pages du sitemap sont routées (12 routes chargées à la demande) ; composants partagés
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
- pdf.js et KaTeX ne sont téléchargés qu'à l'ouverture d'un PDF ou à la première formule.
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
evaluation/                   questions de référence et mesure des réponses de l'assistant
ai-service/                   service IA (FastAPI) : lecture des cours, reclassement, rédaction
docs/                         livrables : objectifs 1 et 2, rapport final, captures, déroulé de la démonstration
prototypes/                   maquettes HTML de l'objectif 2
```

### Principales routes de l'API (`/api`)

| Méthode et route | Accès | Rôle |
|---|---|---|
| `POST /auth/register`, `POST /auth/login` | public | inscription, connexion (JWT ; 5 essais ratés par quart d'heure) |
| `GET, PATCH /users/me` | connecté | profil |
| `POST /auth/password` · `DELETE /auth/account` | connecté | mot de passe, suppression du compte |
| `GET /subjects` · `POST /subjects`, `PATCH, DELETE /subjects/:id` | public · admin | matières ; renommer vers un nom existant fusionne |
| `PATCH /documents/:id` | auteur de l'import ou admin | change la matière d'un cours, existante ou nouvelle |
| `GET, POST /documents` · `POST /documents/:id/retry` · `DELETE /documents/:id` | connecté · connecté · admin | bibliothèque de cours, relance d'une lecture en échec ou des pages scannées restantes |
| `GET /documents/:id/pages/:page` · `GET /documents/:id/file` | connecté | texte d'une page, fichier d'origine |
| `POST /chats/ask` · `GET /chats` · `GET /chats/:id/export` | connecté | assistant et historique |
| `GET /study/quiz` · `POST /study/quiz/answer` | connecté | QCM corrigé côté serveur |
| `POST /study/generate` · `GET /study/generate/:id` | connecté | génération de QCM ou de flashcards, suivi |
| `DELETE /study/quiz/:id` | auteur ou admin | retire une question générée |
| `GET /study/exam` · `POST /study/exam/submit` | connecté | examen blanc |
| `GET, POST /study/flashcards` · `POST /study/flashcards/:id/review` | connecté | flashcards SM-2 |
| `GET /study/summary/:documentId` · `POST /study/solve` | connecté | fiche, résolution guidée |
| `GET /progress/stats`, `/progress/course-map`, `/progress/history` | connecté | progression |
| `GET /search?q=` | connecté | recherche globale |
| `POST /contact` | public | formulaire de contact |
| `GET /admin/users`, `/admin/status`, `/admin/contact-messages` | admin | console d'administration |
| `GET, PUT, DELETE /admin/ai` · `POST /admin/ai/models` | admin | modèle d'IA en ligne : réglages, retour à Ollama, modèles proposés |

---

## Tests

- **API** (`backend/test`, 76 tests) : algorithme SM-2, découpage et classement de la recherche,
  inscription et connexion, protection des routes et des rôles, isolement des conversations entre utilisateurs,
  QCM qui ne divulgue pas la réponse, formulaire de contact, import de cours, lecture des pages scannées en arrière-plan, génération d'exercices, réponses en flux,
  classement et fusion des matières, réglages de l'IA et secret de la clé,
  mot de passe et suppression de compte, limite des essais de connexion, pages et fichiers des cours,
  salutations, réglages de l'assistant (réservés à l'administration), image jointe visible par son seul auteur, exécution du code réservée aux administrateurs.
- **Service IA** (`ai-service/tests`, 107 tests) : lecture des PDF, DOCX et PPTX, pages scannées, accents et lettres
  grecques, découpage en passages, contrôles des questions générées (forme, doublons, formules, relecture),
  refus hors cours, sources citées, questions de suivi, classement par matière, fournisseurs en ligne (faux serveur),
  réponses hors cours annoncées (culture générale, Wikipédia, articles cités seulement), image jointe, exécution du code (sortie, erreur, temps limite, figures).
- **Site** (`src/app/**/*.spec.ts`, 68 tests) : session et intercepteur JWT (dont l'expiration),
  gardes de navigation, messages d'erreur de l'API, suivi d'une génération et du classement d'un cours, formules et mise en forme,
  surlignage du passage cité, formulaire du profil, blocs de code.
- **Qualité des réponses** ([evaluation/](evaluation/README.md)) : 30 questions posées au vrai modèle sur six cours réels,
  dont 8 hors sujet, 3 enchaînements et un exercice.

## Limites connues

- 19 à 21 des 22 questions de référence sur le cours sont réussies selon les essais (variabilité du modèle) ; l'échec connu
  est décrit dans [evaluation/](evaluation/README.md). Les 8 questions hors sujet reçoivent une réponse annoncée hors cours.
- Les exercices générés sont relus par le modèle, pas par un enseignant : une erreur reste possible, d'où la page source
  et le bouton de retrait. Compter environ une minute pour 5 questions sur un PC portable avec carte graphique.
- La matière proposée peut être trop large ou discutable : elle reste modifiable, et l'administration peut fusionner deux matières.
- Le mode en ligne a été vérifié de bout en bout sur un serveur local au même format ; chez les vrais fournisseurs, seul le refus
  d'une fausse clé a été vérifié.
- La génération demande le service IA et un modèle (Ollama ou clé API) ; sans eux, les questions déjà enregistrées restent disponibles.
- Sans le service IA, les réponses sont **extractives** (passages les plus pertinents, cités) et non rédigées.
- L'import de PDF, DOCX et PPTX demande le service IA démarré (sans Ollama) ; les fichiers texte sont lus par l'API.
- Les pages scannées sont lues par le modèle : il faut Ollama (environ 10 s par page sur un PC portable avec
  carte graphique) ou un modèle en ligne qui accepte les images. Une écriture difficile ou une formule peut être mal lue : la page d'origine reste la référence.
- La recherche hors cours utilise l'API de Wikipédia (le début des articles). ASK interroge DuckDuckGo, mais ce site répond à un
  serveur par une vérification anti-robot. Une information très récente (dernière version d'un logiciel) peut manquer : le modèle
  le dit, puis répond avec ses propres connaissances, qui peuvent dater.
- L'exécution du code Python n'est pas un bac à sable, comme dans ASK : le code a les droits du service IA sur le PC (fichiers, réseau).
  Elle est donc désactivée par défaut, réservée aux administrateurs, et demande un accord à chaque exécution. Les variables ne sont
  pas gardées d'une exécution à l'autre.
- Les formules complexes des PDF (fractions, sommes) perdent leur mise en page à l'extraction ; les questions
  qui en reconstituent une sont écartées.
