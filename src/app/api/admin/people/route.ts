import { NextRequest, NextResponse } from "next/server";
import { checkSession } from "@/lib/auth/session";
import { MAX_LIMIT_USD, peopleUsage, setUsageLimit } from "@/lib/usage/limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function admin(req: NextRequest) {
  const s = await checkSession(req);
  return s.ok && s.user.role === "admin";
}

/** Everyone (accounts and guests) with their spend and limit, for /admin (admins only; others get a plain 404). */
export async function GET(req: NextRequest) {
  if (!(await admin(req))) return new NextResponse("Not found", { status: 404 });
  try {
    return NextResponse.json({ people: await peopleUsage() });
  } catch (err) {
    console.warn(`[people] list failed: ${(err as Error)?.message ?? "unknown error"}`);
    return NextResponse.json({ error: "Couldn't read the people list." }, { status: 500 });
  }
}

/** Set someone's limit: { userId, limitUsd } (a number of US$, or null for the default trial). */
export async function PATCH(req: NextRequest) {
  if (!(await admin(req))) return new NextResponse("Not found", { status: 404 });
  const body = (await req.json().catch(() => null)) as { userId?: unknown; limitUsd?: unknown } | null;
  const userId = Number(body?.userId);
  const limit = body?.limitUsd === null ? null : Number(body?.limitUsd);
  if (!Number.isInteger(userId) || userId <= 0 || (limit !== null && (!Number.isFinite(limit) || limit < 0 || limit > MAX_LIMIT_USD)))
    return NextResponse.json({ error: `Give a limit between $0 and $${MAX_LIMIT_USD.toLocaleString("en-US")}.` }, { status: 400 });
  if (!(await setUsageLimit(userId, limit))) return NextResponse.json({ error: "No such person." }, { status: 404 });
  return NextResponse.json({ people: await peopleUsage() });
}
