# Initialiser les pseudos réservés

Le déploiement (`scripts/deploy.sh`) lance automatiquement cette initialisation après les migrations et avant la compilation. L’étape `seed-reserved-nicknames` est journalisée dans les logs du déploiement. En cas d’échec, le déploiement est interrompu et la procédure de restauration existante rétablit l’état précédent avant de rouvrir l’application.

Depuis le dossier de l’application sur le VPS, avec son utilisateur de service et son `.env` de production :

```sh
npm run db:migrate
npm run nicknames:seed -- --database axly --dry-run
npm run nicknames:seed -- --database axly
```

Le script utilise la liste `lib/reserved-nicknames.ts`. Il ajoute les noms manquants et protège les réservations existantes correspondantes, sans créer de doublons, même si la casse ou les espaces autour diffèrent. Les réservations personnalisées sont conservées. Il peut être relancé.

`--database axly` vérifie le nom de la base avant toute écriture. `--dry-run` exécute les contrôles et annule les écritures. Si un utilisateur possède déjà un pseudo à réserver, toute l’opération est annulée, sans modifier son profil. Le script nécessite PostgreSQL et les migrations de la fonctionnalité ; il ne crée pas le schéma lui-même.
