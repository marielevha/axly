'use client';

import { analyticsPage, ANALYTICS_CONSENT_DAYS, ANALYTICS_CONSENT_KEY, readAnalyticsConsent, type AnalyticsConsent, type AnalyticsPage } from './analytics-policy';
import type { AnalyticsConfiguration } from './analytics-config';
import { getBrowserLanguage } from './language';

type AnalyticsWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; [key: `ga-disable-${string}`]: boolean | undefined };
let config: AnalyticsConfiguration = { enabled: false, measurementId: '' };
let consent: AnalyticsConsent | null = null;
let approvedPromptPath: string | null = null;
let ready = false, initialized = false, historyInstalled = false;
let lastPath: string | null = null, currentRawPath: string | null = null;
let pending: { name: 'copy_prompt' | 'sign_up'; path: string }[] = [];
const listeners = new Set<() => void>();
export const subscribeAnalytics = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const notify = () => listeners.forEach(listener => listener());
const browser = () => window as unknown as AnalyticsWindow;
const page = () => analyticsPage(location.pathname, approvedPromptPath === location.pathname, getBrowserLanguage());
function allowed(): AnalyticsPage | null {
  return config.enabled && consent === 'granted' ? page() : null;
}
function setDisabled(disabled: boolean) { if (config.measurementId) browser()[`ga-disable-${config.measurementId}`] = disabled; }
function clearAnalyticsCookies() {
  try {
  const domains = location.hostname.split('.');
  const scopes = ['', ...domains.map((_, i) => domains.slice(i).join('.')).filter(domain => domain.includes('.')).flatMap(domain => [domain, '.' + domain])];
  for (const name of document.cookie.split(';').map(cookie => cookie.split('=')[0].trim()).filter(name => name.startsWith('axly_ga4_'))) {
    for (const domain of scopes) document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax${domain ? '; Domain=' + domain : ''}`;
  }
  } catch { /* Browser privacy settings may already block these cookies. */ }
}
function command(...args: unknown[]) { try { browser().gtag?.(...args); } catch { /* Optional metrics never block product actions. */ } }
function safeParameters(p: AnalyticsPage) {
  let referrer = '';
  try { const ref = new URL(document.referrer); if (['http:','https:'].includes(ref.protocol) && ref.origin !== location.origin) referrer = ref.origin + '/'; } catch { /* No usable referral. */ }
  return { send_to: config.measurementId, page_location: location.origin + p.path, page_title: p.title, page_referrer: referrer, language: p.language, allow_google_signals: false, allow_ad_personalization_signals: false };
}
function gateNavigation(destination: string | URL | null | undefined) {
  if (!destination) return;
  try {
    if (new URL(String(destination), location.href).pathname !== location.pathname) {
      setDisabled(true); approvedPromptPath = null; pending = []; currentRawPath = null;
    }
  } catch { setDisabled(true); }
}
export function configureAnalytics(value: AnalyticsConfiguration) {
  if (config.measurementId && config.measurementId !== value.measurementId) setDisabled(true);
  config = value;
  try { consent = readAnalyticsConsent(localStorage.getItem(ANALYTICS_CONSENT_KEY)); } catch { consent = null; }
  setDisabled(!allowed());
  if (!config.enabled || consent !== 'granted') clearAnalyticsCookies();
  if (!historyInstalled) {
    historyInstalled = true;
    const push = history.pushState.bind(history), replace = history.replaceState.bind(history);
    history.pushState = (state, unused, url) => { gateNavigation(url); push(state, unused, url); };
    history.replaceState = (state, unused, url) => { gateNavigation(url); replace(state, unused, url); };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener('navigate', event => gateNavigation((event as Event & { destination?: { url: string } }).destination?.url));
    window.addEventListener('popstate', () => { if (approvedPromptPath !== location.pathname) approvedPromptPath = null; pending = []; syncAnalyticsPage(); notify(); });
    window.addEventListener('storage', event => {
      if (event.key !== ANALYTICS_CONSENT_KEY) return;
      consent = readAnalyticsConsent(event.newValue); pending = []; lastPath = null;
      setDisabled(!allowed()); if (consent !== 'granted') clearAnalyticsCookies(); notify();
    });
  }
}
export function getAnalyticsConsent() { return consent; }
export function getAnalyticsPage() { return typeof window === 'undefined' ? null : page(); }
export function chooseAnalyticsConsent(choice: AnalyticsConsent) {
  consent = choice;
  try { localStorage.setItem(ANALYTICS_CONSENT_KEY, JSON.stringify({ version: 1, choice, expiresAt: Date.now() + ANALYTICS_CONSENT_DAYS * 86400000 })); } catch { /* The choice still applies for this document. */ }
  pending = []; lastPath = null; setDisabled(!allowed());
  if (choice === 'denied') clearAnalyticsCookies();
  notify();
}
export function approveAnalyticsPrompt(id: string, isPublic: boolean) {
  const match = location.pathname.match(/\/prompts\/([0-9a-f-]{36})$/i);
  if (match?.[1] !== id) return () => {};
  approvedPromptPath = isPublic ? location.pathname : null;
  setDisabled(!allowed()); notify();
  return () => { if (approvedPromptPath?.endsWith('/' + id)) { approvedPromptPath = null; setDisabled(true); notify(); } };
}
/** Prepare only after consent and an eligible, sanitized page. No Google request here. */
export function prepareAnalytics() {
  const p = allowed(); if (!p) return false;
  setDisabled(false);
  if (!initialized) {
    initialized = true;
    const w = browser(); w.dataLayer ??= [];
    w.gtag = function() { w.dataLayer!.push(arguments); };
    command('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    command('consent', 'update', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    command('js', new Date());
    command('config', config.measurementId, { ...safeParameters(p), send_page_view: false, cookie_prefix: 'axly_ga4', cookie_expires: 60 * 86400, cookie_update: false });
  }
  return true;
}
export function analyticsScriptReady() { ready = true; syncAnalyticsPage(); notify(); }
export function syncAnalyticsPage() {
  const p = allowed(); setDisabled(!p);
  if (!p) { lastPath = null; pending = []; return; }
  if (!ready) return;
  if (currentRawPath !== location.pathname || lastPath !== p.path) {
    currentRawPath = location.pathname; lastPath = p.path;
    command('event', 'page_view', safeParameters(p));
  }
  const queue = pending; pending = [];
  for (const event of queue) if (event.path === location.pathname) emit(event.name, p);
}
function emit(name: 'copy_prompt' | 'sign_up', p: AnalyticsPage) {
  command('event', name, { ...safeParameters(p), ...(name === 'sign_up' ? { method: 'email' } : { method: 'clipboard', content_scope: 'community' }) });
}
/** Fixed event names/parameters only: callers cannot send arbitrary user data. */
export function trackPublicPromptCopy() {
  const p = allowed(); if (!p) return;
  if (ready) emit('copy_prompt', p); else pending = [...pending, { name: 'copy_prompt' as const, path: location.pathname }].slice(-20);
}
export function trackSuccessfulRegistration() {
  const p = allowed(); if (!p || location.pathname !== '/register') return;
  if (ready) emit('sign_up', p); else pending = [...pending, { name: 'sign_up' as const, path: location.pathname }].slice(-20);
}
