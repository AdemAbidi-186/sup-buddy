# Évaluation de l'assistant

30 questions posées au vrai modèle sur six cours réels : 18 questions directes, 1 exercice,
3 enchaînements (« quels sont ses avantages ? ») et 8 questions hors sujet.

```bash
npm --prefix backend run build
cd ai-service && uvicorn app.main:app --port 8000      # dans un autre terminal, avec Ollama
node evaluation/run.mjs <dossier des cours> [rapport.json] [filtre]
```

Le script lance sa propre API sur une base temporaire ; la bibliothèque de l'application n'est pas modifiée.
Les cours ne sont pas dans le dépôt : ils appartiennent à leurs enseignants.

## Ce qui est vérifié

- **Sur le cours** : une page attendue figure dans les sources, aucune source ne vient d'un autre cours, la notion
  attendue est dans la réponse, aucune page citée n'est inventée, aucune erreur déjà rencontrée (`wrong`) ne revient.
- **Hors sujet** : aucune source affichée.

Ces contrôles ne jugent pas tout : relire les réponses dans `rapport.json` reste nécessaire.

## Résultats (décembre 2026, qwen3.5 9B, PC portable RTX 5060)

| | Sur le cours | Hors sujet | Temps d'un refus |
| --- | --- | --- | --- |
| Avant | 20/20 * | 3/8 | 3 à 13 s |
| Après | 21/22 | 8/8 | 1 à 3 s |

\* Avec des contrôles plus souples : à la relecture, « quels sont ses avantages ? » (photodiode PIN) s'appuyait sur les pages
d'un autre composant.

**Échec connu** : sur le fonds de roulement négatif, le modèle écrit « capitaux permanents (PC) » au lieu de « passifs courants ».
Le cours emploie PC sans jamais le définir ; les sigles qu'il définit (FR, BFR, TN…) sont, eux, transmis au modèle.
