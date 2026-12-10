import { requestOrigin } from '@/lib/request-origin';
const SCOPE = "openid profile email";

function issuer(): string {
  const i = process.env.KEYCLOAK_ISSUER?.replace(/\/+$/, "");
  if (!i) throw new Error("KEYCLOAK_ISSUER not set");
  return i;
}
function clientId(): string {
  const v = process.env.KEYCLOAK_CLIENT_ID;
  if (!v) throw new Error("KEYCLOAK_CLIENT_ID not set");
  return v;
}
function clientSecret(): string {
  const v = process.env.KEYCLOAK_CLIENT_SECRET;
  if (!v) throw new Error("KEYCLOAK_CLIENT_SECRET not set");
  return v;
}

export function originFromRequest(req: Request): string {
  const proto = req.headers.get("x-forwarded-proto");
  const host = req.headers.get("x-forwarded-host");
  if (proto && host) return `${proto}://${host}`;
  return requestOrigin(req);
}

/**
 * `forceLogin` adds OIDC `prompt=login`, which makes Keycloak ask for
 * credentials again even though the realm SSO session is still alive.
 *
 * Used only by the "Sign in" button on the signed-out page. Without it, that
 * button re-authenticates silently and the logout looks like it did nothing.
 * With it, signing out of this app means something — and the realm session is
 * left intact, so other apps in the realm (and Axly, where it shares the
 * realm) are unaffected. That breadth is what made full RP-initiated logout
 * too blunt and got it reverted in 068583e3.
 */
export function buildAuthorizeUrl(
  redirectUri: string,
  state: string,
  forceLogin = false,
): string {
  const params = new URLSearchParams({
    client_id: clientId(), response_type: "code", redirect_uri: redirectUri,
    response_mode: "query", scope: SCOPE, state,
  });
  if (forceLogin) params.set("prompt", "login");
  return `${issuer()}/protocol/openid-connect/auth?${params.toString()}`;
}

/**
 * RP-initiated logout URL: ends the Keycloak SSO session, not just this app's
 * cookie. Without it the realm session stays alive and the next sign-in is
 * silent, so logging out appears to do nothing.
 *
 * `id_token_hint` skips Keycloak's "are you sure" page; sessions issued before
 * the token was stored fall back to `client_id`, which Keycloak also accepts
 * (it may then show that page once). `post_logout_redirect_uri` must be
 * registered on the client — provisioning sets `post.logout.redirect.uris` to
 * "+", meaning "the redirect URIs already registered".
 *
 * NOTE the breadth: this signs the user out of every app in the realm, and of
 * Axly wherever KEYCLOAK_REALM == KEYCLOAK_APPS_REALM. That is the agreed
 * behaviour for this app's "Log out".
 */
export function buildLogoutUrl(postLogoutRedirectUri: string, idToken?: string): string {
  const params = new URLSearchParams({ post_logout_redirect_uri: postLogoutRedirectUri });
  if (idToken) params.set("id_token_hint", idToken);
  else params.set("client_id", clientId());
  return `${issuer()}/protocol/openid-connect/logout?${params.toString()}`;
}

function decodeClaims(idToken: string): { sub: string; email: string | null; name: string | null } {
  const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8"));
  return {
    sub: payload.sub,
    email: (payload.email || payload.preferred_username || null)?.toLowerCase() ?? null,
    name: payload.name ?? payload.preferred_username ?? null,
  };
}

export async function exchangeCode(
  code: string,
  redirectUri: string,
): Promise<{ sub: string; email: string | null; name: string | null; idToken: string }> {
  const res = await fetch(`${issuer()}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId(), client_secret: clientSecret(),
      grant_type: "authorization_code", code, redirect_uri: redirectUri, scope: SCOPE,
    }),
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status}`);
  const json = (await res.json()) as { id_token?: string };
  if (!json.id_token) throw new Error("no id_token");
  // Kept for logout (id_token_hint), so the SSO session can be ended without
  // Keycloak's confirmation prompt.
  return { ...decodeClaims(json.id_token), idToken: json.id_token };
}
