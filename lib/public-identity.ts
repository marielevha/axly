import { NextResponse } from 'next/server';
import { getIdentityPool } from '@/lib/db';
import { getCurrentUser, getRequestLang } from '@/lib/server-user';
import { translate } from '@/lib/translations';

const identities = [['authorEmail', 'authorName'], ['actorEmail', 'actorName'], ['userEmail', 'userName'], ['ownerEmail', 'ownerName'], ['email', 'name']] as const;

/** Apply privacy only at the response boundary, preserving internal ownership checks. */
export async function redactPublicIdentities(data: unknown, anonymous: string, viewerEmail: string | null = null, visitor = 'Visitor'): Promise<unknown> {
  const emails = new Set<string>();
  function collect(value: unknown) {
    if (typeof value === 'string' && /^[^\s@]+@[^\s@]+$/.test(value)) emails.add(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  }
  collect(data);
  const values = [...emails];
  const profiles = values.length ? await getIdentityPool().query<{ email: string; id: string }>(
    `SELECT email,id FROM profiles WHERE hide_identity=true AND email IN (${values.map((_, i) => `$${i + 1}`).join(',')})`, values,
  ) : { rows: [] };
  const hidden = new Map(profiles.rows.map(profile => [profile.email, `anonymous:${profile.id}`]));
  function scrub(value: unknown): unknown {
    if (typeof value === 'string') return value === viewerEmail ? value : hidden.get(value) ?? value;
    if (Array.isArray(value)) return value.map(scrub);
    if (!value || typeof value !== 'object' || value instanceof Date) return value;
    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = Object.fromEntries(Object.entries(source).map(([key, entry]) => [key, scrub(entry)]));
    if (source.type === 'copy' && source.actorEmail === '' && source.actorName === 'Visitor') result.actorName = visitor;
    if ('actorEmail' in source && !hidden.has(String(source.actorEmail))) result.actorEmail = '';
    for (const [email, name] of identities) {
      if (typeof source[email] === 'string' && hidden.has(source[email] as string)) {
        if (name in source) result[name] = anonymous;
        // Avoid revealing the member through their distinctive profile metadata.
        if (email === 'email') { result.team = ''; result.title = ''; result.color = '#EB6739'; }
      }
    }
    return result;
  }
  return scrub(data);
}

export async function publicIdentityJson(req: Request, data: unknown, init?: ResponseInit) {
  const viewer = await getCurrentUser(req);
  const lang = getRequestLang(req);
  return NextResponse.json(await redactPublicIdentities(data, translate(lang, 'identity.anonymous'), viewer?.email ?? null, translate(lang, 'identity.visitor')), init);
}
