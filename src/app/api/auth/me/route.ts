import { NextRequest, NextResponse } from "next/server";
import { authConfigured, currentUser } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!authConfigured()) return NextResponse.json({ enabled: false });
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ enabled: true, user: null }, { status: 401 });
  return NextResponse.json({ enabled: true, user: { username: user.username, role: user.role, guestName: user.guestName ?? null } });
}
