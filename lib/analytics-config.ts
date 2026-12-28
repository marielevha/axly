export interface AnalyticsConfiguration { enabled: boolean; measurementId: string }
/** Runtime values: only the validated public ID and enablement reach the browser. */
export function analyticsConfiguration(env: Record<string, string | undefined> = process.env): AnalyticsConfiguration {
  const id = env['NEXT_PUBLIC_GA_MEASUREMENT_ID']?.trim() ?? '';
  return {
    enabled: env['NEXT_PUBLIC_GA_ENABLED'] === 'true' && env['GA_ENHANCED_MEASUREMENT_DISABLED'] === 'true' && /^G-[A-Z0-9]{5,20}$/.test(id) && (env.NODE_ENV === 'production' || env['AXLY_GA_DEVELOPMENT_ENABLED'] === 'true'),
    measurementId: /^G-[A-Z0-9]{5,20}$/.test(id) ? id : '',
  };
}
