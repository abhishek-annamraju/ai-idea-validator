"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signedInUsername } from "@/lib/auth/browserStorage";

/** Who's signed in, linking to their account (nothing when login isn't on). */
export function AccountChip() {
  const [user, setUser] = useState<string | null>(null);
  useEffect(() => setUser(signedInUsername()), []);
  if (!user) return null;
  return (
    <Link href="/account" className="btn-quiet !px-3 !py-2" title="Your account">
      <span aria-hidden>👤</span>
      <span className="max-w-[8rem] truncate">{user}</span>
    </Link>
  );
}
