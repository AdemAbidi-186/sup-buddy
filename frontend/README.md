# Frontend — Angular

Les dossiers `src/app/...` et `src/styles/` sont déjà prêts. Pour générer le projet Angular **dans ce dossier** :

```bash
cd frontend
npx @angular/cli@latest new supbuddy --directory . --style scss --routing --ssr false --skip-git
```

Puis ajouter en haut de `src/styles.scss` :

```scss
@use "styles/index";
```

## Organisation de `src/app`
| Dossier | Rôle |
|---|---|
| `core/` | services uniques : auth (JWT), guards, intercepteurs HTTP, modèles |
| `shared/` | composants réutilisables de la charte (bouton, badge, carte, icône, puce source) |
| `layout/` | gabarits : site public, coque de l'espace étudiant (menu latéral + en-tête) |
| `features/` | une page ou un groupe de pages par rubrique du sitemap |
