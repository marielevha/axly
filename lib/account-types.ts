import type { Pagination } from './pagination';
export const ACCOUNT_ROLES = ['Contributeur', 'Modérateur', 'Administrateur'] as const;
export type AccountRole = typeof ACCOUNT_ROLES[number];
export type AccountStatus = 'active' | 'suspended';
export interface ManagedAccount {
  id: string; email: string; name: string; role: AccountRole; status: AccountStatus;
  created_at: string; last_login_at: string | null; session_count: number; prompt_count: number;
  team: string | null; title: string | null;
}
export interface AccountEvent { id: string; actor_email: string; target_email: string; action: string; detail: string; created_at: string }
export interface AccountsData { users: ManagedAccount[]; currentUserId: string; events: AccountEvent[]; pagination?: Pagination; historyPagination?: Pagination; stats?: { total: number; active: number; suspended: number; admins: number } }
