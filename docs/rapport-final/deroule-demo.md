# Déroulé de la démonstration

Environ 8 minutes. Les durées viennent d'une répétition sur le PC portable (RTX 5060), secteur branché.

## Avant de passer (10 minutes avant)

1. Brancher le PC, capot ouvert. Fermer les applications lourdes.
2. Vérifier qu'Ollama tourne.
3. Lancer le projet sur une base neuve, pour ne pas montrer ses données personnelles. Dans PowerShell, à la racine du dépôt :

   ```powershell
   $env:DATA_DIR = "$env:TEMP\supbuddy-demo"; powershell -ExecutionPolicy Bypass -File scripts\start-dev.ps1 -WithAi
   ```

4. Ouvrir `http://localhost:4200`, se connecter avec le bouton « Étudiant ».
5. **Poser une question quelconque à l'assistant** : la première réponse prend une vingtaine de secondes, le temps de charger le modèle. Supprimer ensuite la conversation.
6. Garder à portée : `docs/rapport-final/Notes_dispersion_fibre.pdf` (cours écrit par nous) et ce déroulé.

Pour recommencer à neuf : fermer les fenêtres, supprimer `%TEMP%\supbuddy-demo`, relancer.

## Le déroulé

| # | À faire | À dire | Durée |
|---|---|---|---|
| 1 | Page d'accueil, puis connexion « Étudiant » | Nos cours sont dispersés ; un assistant en ligne répond sans dire d'où ça vient. Sup'Buddy répond avec la page du cours. | 1 min |
| 2 | **Mes cours** : matière « Optique & optoélectronique », déposer `Notes_dispersion_fibre.pdf` | Le PDF est lu page par page sur ce PC. Rien ne part en ligne. | 5 s de lecture |
| 3 | **Interroger** sur ce cours : « Comment calculer l'élargissement dû à la dispersion chromatique ? » | La réponse s'écrit en direct, avec la formule et les pages. | ~10 s |
| 4 | Cliquer sur la source **p. 2**, puis « Ouvrir le cours à cette page » | Le passage utilisé est surligné : on peut vérifier. | 30 s |
| 5 | « Et comment la compenser ? » | « La » est compris : la question est réécrite avec son sujet. | ~10 s |
| 6 | « Donne-moi une recette de couscous au poisson. » | Hors du cours : refus clair, sans source. Passé de 3 à 8 bons refus sur 8 dans nos mesures. | ~4 s |
| 7 | **Quiz et flashcards** → Générer → `Notes_dispersion_fibre.pdf`, 5 questions | Pendant la rédaction (~35 s), montrer les flashcards et l'examen blanc. | 1 min |
| 8 | Répondre à une question générée, **se tromper exprès** | Correction, explication, page source, et un bouton si la question est fausse. | 1 min |
| 9 | **Tableau de bord**, puis **Progression** et le mode sombre | Les notions ratées remontent dans « À retravailler ». | 30 s |
| 10 | **Fermer la fenêtre du service IA** (celle d'uvicorn), demander « Comment calculer l'ouverture numérique d'une fibre ? » sur « Tous les cours » | L'IA est coupée : le site répond encore, avec les passages du cours et le badge « Recherche locale ». | 30 s |

Les questions générées changent à chaque fois : lire la question avant de la commenter.

## Si quelque chose ne va pas

| Problème | Que faire |
|---|---|
| L'IA ne répond pas ou est trop lente | Passer directement à l'étape 10 : c'est la démonstration de la panne. |
| La génération échoue | Les 12 questions de démonstration restent disponibles dans QCM. |
| « Trop d'essais » à la connexion | Redémarrer l'API (le compteur est en mémoire) et utiliser le bouton « Étudiant ». |
| Le PC ne peut pas faire tourner l'IA | Même commande sans `-WithAi` : tout marche sauf la génération et l'import de PDF. Importer un fichier `.txt`. |
| Rien ne démarre | Montrer les captures du rapport. |

## Questions probables

- **Pourquoi pas une IA en ligne ?** Les cours appartiennent aux enseignants et restent sur le PC ; pas d'abonnement ni de connexion nécessaires.
- **Comment savez-vous que les réponses sont justes ?** 30 questions de référence sur six vrais cours : 21 sur 22 réussies, 8 refus sur 8. Et l'étudiant a toujours la page.
- **Quelle erreur reste-t-il ?** Le modèle lit « PC » comme « capitaux permanents » dans le cours de finance, car le cours ne définit pas ce sigle.
- **Pourquoi un fichier JSON et pas PostgreSQL ?** Aucune installation pour lancer le projet. Un seul service (`DbService`) serait à remplacer.
- **Pourquoi deux serveurs (NestJS et FastAPI) ?** NestJS gère les comptes, les droits et les données ; Python a les outils pour lire les PDF et piloter le modèle.
- **Et si le modèle invente ?** Il ne reçoit que quatre passages du cours, doit citer ses pages, et déclare quand les passages ne suffisent pas.
