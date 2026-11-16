import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";

// Lightweight session check used by the iframe sign-in flow to poll for login
// completion (after SSO finishes in a new tab). Returns the minimal identity.
export async function GET(req: Request): Promise<NextResponse> {
  const session = await getSessionFromRequest(req);
  return NextResponse.json(
    session
      ? { authenticated: true, user: { sub: session.sub, email: session.email, name: session.name } }
      : { authenticated: false },
    { headers: { "cache-control": "no-store" } },
  );
}
