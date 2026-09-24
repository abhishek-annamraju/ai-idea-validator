import { NextResponse, type NextRequest } from "next/server";
import { checkSession } from "../auth/session";
import type { User } from "../auth/accounts";
import { IdeaStoreError } from "./serverStore";

/** Ideas are always the signed-in person's own: every route starts here. */
export async function signedIn(req: NextRequest): Promise<{ user: User } | { error: NextResponse }> {
  const s = await checkSession(req);
  if (s.ok) return { user: s.user };
  if (s.reason === "db_error") return { error: NextResponse.json({ error: "Couldn't reach the database." }, { status: 503 }) };
  return { error: NextResponse.json({ error: "Please log in again.", relogin: true }, { status: 401 }) };
}

export function failure(err: unknown, what: string): NextResponse {
  if (err instanceof IdeaStoreError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.warn(`[ideas] ${what} failed: ${(err as Error)?.message ?? "unknown error"}`);
  return NextResponse.json({ error: `Couldn't ${what}. Try again.` }, { status: 500 });
}

export async function jsonBody(req: NextRequest): Promise<unknown> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    throw new IdeaStoreError("Expected JSON.", 415);
  }
  try {
    return await req.json();
  } catch {
    throw new IdeaStoreError("That isn't valid JSON.", 400);
  }
}
