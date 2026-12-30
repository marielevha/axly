import { translate } from '@/lib/translations';
import type { PermissionDef } from "./store";

// Agent-edited registry: append a PermissionDef whenever you add a gated feature,
// then enforce it with requirePermission("<key>") at the feature's server entry point.
export const PERMISSIONS: PermissionDef[] = [
  { key: "manage_settings", description: translate('en', 'permissions.manageSettings'), group: "admin" },
];
