export const AVAILABLE_WORKSPACE_PLANS = [
  { key: 'starter', name: 'Starter', monthlyAmount: 499 },
  { key: 'team', name: 'Team', monthlyAmount: 999 },
] as const;

export type PlanKey = typeof AVAILABLE_WORKSPACE_PLANS[number]['key'];
/** Keep historical references without offering new Business subscriptions. */
export type StoredPlanKey = PlanKey | 'business';
export const validPlan = (key: unknown): key is PlanKey => AVAILABLE_WORKSPACE_PLANS.some(plan => plan.key === key);
export const canExportWorkspaceCsv = (key: string): boolean => key === 'team' || key === 'business';
