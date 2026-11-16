# Autorisations internes Axly

L'authentification et les rôles sont gérés dans Axly, sans Keycloak ni gestion d'accès DigiCraft. Les routes de gestion externe sont désactivées.

- Premier compte : Administrateur ; inscriptions suivantes : Contributeur.
- Rôles : Contributeur, Modérateur, Administrateur.
- Les administrateurs attribuent les rôles via `/accounts`. Le changement de son propre rôle est refusé.
- `getAccess(req)` lit le rôle courant en base après validation de la session.
- `getRole(req)` et `roleAtLeast(role, minimum)` conservent les contrôles métier existants.
- `requireRole(req, ...roles)` exige l'un des rôles indiqués.
- `requirePermission(req, key)` exige un administrateur et une permission déclarée dans `lib/authz/permissions.ts`.
- Les tables historiques `app_*` ne sont plus la source des autorisations actives.

Voir `README-local.md` pour le stockage et le retour à PostgreSQL.
