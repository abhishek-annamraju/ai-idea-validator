"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signedInUsername } from "@/lib/auth/browserStorage";

/** Who's signed in, linking to their account (nothing when login isn't on). */
export function AccountChip() {
  const [user, setUser] = useState<string | null>(null);
  useEffect(() => {
    setUser(signedInUsername());
    // A guest shows by the name they gave.
    if (signedInUsername()?.startsWith("guest-"))
      fetch("/api/auth/me")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { user?: { guestName?: string | null } } | null) => d?.user?.guestName && setUser(d.user.guestName))
        .catch(() => undefined);
  }, []);
  if (!user) return null;
  return (
    <Link href="/account" className="btn-quiet !px-3 !py-2" title="Your account">
      <span aria-hidden>👤</span>
      <span className="max-w-[8rem] truncate">{user}</span>
    </Link>
  );
}
