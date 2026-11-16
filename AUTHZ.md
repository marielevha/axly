# Autorisations internes Axly

L'authentification et les rôles sont gérés directement dans Axly. Les anciennes routes de gestion externe ont été supprimées.

- Premier compte : Administrateur ; inscriptions suivantes : Contributeur.
- Rôles : Contributeur, Modérateur, Administrateur.
- Les administrateurs attribuent les rôles via `/accounts`. Le changement de son propre rôle est refusé.
- `/accounts` est intégrée au menu et à la palette de commandes des administrateurs. L'API vérifie le rôle côté serveur pour chaque lecture et chaque modification.
- Les suspensions et les réinitialisations ferment les sessions ; les comptes suspendus ne peuvent plus se connecter. Les opérations d'administration sont transactionnelles et tracées dans `internal_account_events`.
- `getAccess(req)` lit le rôle courant en base après validation de la session.
- `getRole(req)` et `roleAtLeast(role, minimum)` conservent les contrôles métier existants.
- `requireRole(req, ...roles)` exige l'un des rôles indiqués.
- `requirePermission(req, key)` exige un administrateur et une permission déclarée dans `lib/authz/permissions.ts`.
- Les tables historiques `app_*` ne sont plus la source des autorisations actives.

Voir `README-local.md` pour le stockage et le retour à PostgreSQL.
