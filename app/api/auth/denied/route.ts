import { NextResponse } from "next/server";

// Shown when someone signed in but the owner hasn't given them access to this
// app (Access & roles in Digicraft). Signing in again with another account
// asks Keycloak for credentials instead of reusing the current SSO session.
export async function GET(): Promise<NextResponse> {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>No access</title>
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;font-family:system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#f6f6f7;color:#18181b">
<div style="text-align:center;max-width:360px;padding:24px">
  <h1 style="font-size:20px;margin:0 0 8px">You don't have access to this app</h1>
  <p style="opacity:.75;font-size:15px;margin:0 0 20px">Ask the app's owner to give you access.</p>
  <a href="/api/auth/login?prompt=login" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#18181b;color:#fff;text-decoration:none;font-size:14px">Sign in with another account</a>
</div>
</body></html>`;
  return new NextResponse(html, { status: 403, headers: { "content-type": "text/html; charset=utf-8" } });
}
