"use client";
import { getBrowserLanguage, type Lang } from '@/lib/language';
import { localizedPublicPath } from '@/lib/public-routes';
export function currentWorkspaceSlug(): string | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.pathname.match(/^\/w\/([a-z0-9-]+)(?:\/|$)/);
  return match?.[1] ?? null;
}
export function scopedApiPath(path: string): string {
  const slug = currentWorkspaceSlug();
  if (!slug || !path.startsWith('/api/') || /^\/api\/(admin|auth|mail|oauth|mcp|workspaces|invitations|billing|platform|support|w)(?:\/|\?|$)/.test(path)) return path;
  return `/api/w/${slug}/${path.slice(5)}`;
}
export function scopedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const original = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  const deadline = AbortSignal.timeout(20000);
  return fetch(typeof input === 'string' ? scopedApiPath(input) : input, {...init, signal: original ? AbortSignal.any([original,deadline]) : deadline});
}
export function workspacePagePath(path: string, lang?: Lang): string {
  const slug = currentWorkspaceSlug();
  return slug ? `/w/${slug}${path === '/' ? '' : path}` : localizedPublicPath(path, lang ?? getBrowserLanguage());
}
