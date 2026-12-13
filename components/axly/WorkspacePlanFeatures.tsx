"use client";
import { Check } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import type { PlanKey } from '@/lib/workspace-types';

/** Shared offer presentation for onboarding and workspace billing. */
export function WorkspacePlanFeatures({ plan, className = '' }: { plan: PlanKey; className?: string }) {
  const { t } = useI18n();
  const features = plan === 'starter'
    ? [t('workspace.plans.private.workspace'), t('components.axly.WorkspaceBillingPanel.private.library'), t('workspace.plans.members'), t('workspace.plans.internal.reviews'), t('workspace.plans.rankings')]
    : [t('workspace.plans.all.starter.features'), t('workspace.plans.multiple.teams'), t('workspace.plans.shared.collections'), t('workspace.plans.private.badges'), t('workspace.plans.analytics'), t('workspace.plans.csv.exports')];
  return <div className={className}>
    <ul className="space-y-2.5 text-xs leading-5 text-subtle">{features.map(feature => <li key={feature} className="flex items-start gap-2"><Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-brand" /><span>{feature}</span></li>)}</ul>
    {plan === 'starter' && <p className="mt-4 rounded-lg bg-raised p-3 text-xs leading-5 text-subtle">{t('workspace.plans.starter.upgrade')}</p>}
  </div>;
}
