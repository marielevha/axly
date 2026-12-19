import type { WorkspaceRole } from './workspace-context';
import type { PlanKey, StoredPlanKey } from './workspace-plans';
export type { PlanKey } from './workspace-plans';
export interface WorkspaceSummary { id: string; name: string; slug: string; logo: string | null; accent: string; role: WorkspaceRole; status: string; plan_key: StoredPlanKey; subscription_status: string }
export interface WorkspacePlan { key: PlanKey; name: string; monthly_amount: number; currency: string; seat_limit: number | null; trial_days: number | null; monthly_price_id: string | null; yearly_price_id: string | null }
export interface WorkspaceBillingResult { url?: string; pending?: boolean; provider?: 'stripe' | 'paddle' | 'creem' }
export interface WorkspaceMember { user_id: string; email: string; name: string; role: WorkspaceRole; status: string; joined_at: string }
export interface WorkspaceTeam { id: string; name: string; description: string; member_ids: string[] }
export interface WorkspaceOverview {
  currentUserId: string;
  workspace: WorkspaceSummary; members: WorkspaceMember[]; teams: WorkspaceTeam[]; plans: WorkspacePlan[];
  invitations: { id: string; email: string; role: WorkspaceRole; expires_at: string }[];
  events: { id: string; action: string; actor_email: string; detail: string; created_at: string }[];
  allow_public_sharing: boolean; billingReady: boolean; isAdmin: boolean;
  billing: { provider?: 'stripe' | 'paddle' | 'creem'; providerMismatch?: boolean; mode: 'test' | 'live'; hasCustomer: boolean; hasSubscription: boolean; checkoutPending: boolean; cancelAtPeriodEnd: boolean; currentPeriodEnd: string | null; trialEnd: string | null };
}
export const WORKSPACE_ROLES: WorkspaceRole[] = ['owner', 'admin', 'manager', 'contributor', 'viewer'];
