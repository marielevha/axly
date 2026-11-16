import { NextResponse } from "next/server";
import { handle, guard } from "../handler";
import { getStore, syncRegistry } from "@/lib/authz";

async function run(req: Request, ctx: { params: Promise<{ slug?: string[] }> }) {
  const denied = guard(req);
  if (denied) return denied;
  const store = getStore();
  await syncRegistry(store);
  const { slug = [] } = await ctx.params;
  const body = req.method === "GET" ? null : await req.json().catch(() => ({}));
  const { status, json } = await handle(store, req.method, slug, body);
  return NextResponse.json(json, { status });
}

export const GET = run;
export const POST = run;
export const PUT = run;
