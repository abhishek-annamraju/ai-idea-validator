"use client";

import { useCallback, useEffect, useState } from "react";
import { BackLink } from "@/components/atoms";
import { PASSWORD_MIN } from "@/lib/auth/rules";

/**
 * Your account: change your password, log out. Admins also manage who can log
 * in (invite-only: add a person, reset a password, remove someone). A new or
 * reset password is shown once, to pass on; it's never stored or shown again.
 */

interface Me {
  username: string;
  role: "admin" | "member";
}

async function postJson<T>(url: string, body: unknown): Promise<{ ok: boolean; data: T & { error?: string } }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, data: (await res.json().catch(() => ({}))) as T & { error?: string } };
}

export default function AccountPage() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d: { enabled: boolean; user?: Me | null }) => {
        setEnabled(d.enabled);
        setMe(d.user ?? null);
      })
      .catch(() => setMe(null));
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.assign("/login");
  }

  return (
    <main className="min-h-dvh bg-warmbg">
      <div className="mx-auto max-w-3xl px-4 pb-16 pt-5 sm:px-8">
        <BackLink href="/">Home</BackLink>
        <h1 className="mt-4 font-display text-3xl font-semibold text-ink">Your account</h1>
        {me === undefined ? (
          <p className="mt-6 text-sm text-navy/60">Loading…</p>
        ) : !enabled ? (
          <p className="card mt-6 p-5 text-sm text-navy/75">
            Login isn&apos;t switched on for this app (no <code>AUTH_SECRET</code> or database), so there are no accounts to manage.
          </p>
        ) : !me ? (
          <p className="card mt-6 p-5 text-sm text-navy/75">
            You&apos;re not logged in.{" "}
            <a href="/login" className="font-medium text-indigo underline underline-offset-2">
              Log in
            </a>
          </p>
        ) : (
          <div className="mt-6 space-y-6">
            <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <p className="label-eyebrow">Signed in as</p>
                <p className="mt-1 text-lg font-semibold text-ink">
                  {me.username} {me.role === "admin" && <span className="chip ml-1 bg-indigo-soft text-indigo-deep">admin</span>}
                </p>
              </div>
              <button onClick={logout} className="btn-ghost">
                Log out
              </button>
            </section>
            <ChangePassword />
            <ImportIdeas />
            {me.role === "admin" && <ManageUsers />}
          </div>
        )}
      </div>
    </main>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next !== again) return setMsg({ ok: false, text: "The new passwords don't match." });
    setBusy(true);
    const { ok, data } = await postJson<{ ok?: boolean }>("/api/auth/password", { current, next });
    setBusy(false);
    if (!ok) return setMsg({ ok: false, text: data.error ?? "Couldn't change it. Try again." });
    setCurrent("");
    setNext("");
    setAgain("");
    setMsg({ ok: true, text: "Done. Your password is changed, and you're logged out everywhere else." });
  }

  return (
    <section className="card p-5">
      <h2 className="font-display text-xl font-semibold text-ink">Change your password</h2>
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-3">
        <input className="field" type="password" autoComplete="current-password" placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} aria-label="Current password" />
        <input className="field" type="password" autoComplete="new-password" placeholder={`New (${PASSWORD_MIN}+ characters)`} value={next} onChange={(e) => setNext(e.target.value)} aria-label="New password" />
        <input className="field" type="password" autoComplete="new-password" placeholder="New, again" value={again} onChange={(e) => setAgain(e.target.value)} aria-label="New password again" />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <button type="submit" disabled={busy || !current || !next || !again} className="btn-primary">
            {busy ? "Saving…" : "Change password"}
          </button>
          {msg && (
            <p role="status" className={`text-sm ${msg.ok ? "text-moss" : "text-[#8A3B2E]"}`}>
              {msg.text}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}

/** Bring ideas over from an old address (a copy of that browser's saved store). Never overwrites. */
function ImportIdeas() {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const snippet =
    'copy(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith("ei-idea-store-v1") && !k.endsWith("claimed-by"))))';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    let parsed: { state?: { ideas?: unknown; order?: unknown }; ideas?: unknown; order?: unknown };
    try {
      parsed = JSON.parse(text.trim());
    } catch {
      return setMsg({ ok: false, text: "That doesn't look like a copy of your ideas (it isn't valid JSON)." });
    }
    const body = parsed?.state ?? parsed;
    if (!body || typeof body.ideas !== "object") return setMsg({ ok: false, text: "No ideas found in that text." });
    setBusy(true);
    const { ok, data } = await postJson<{ added?: number; skipped?: number }>("/api/ideas/import", { ideas: body.ideas, order: body.order });
    setBusy(false);
    if (!ok) return setMsg({ ok: false, text: data.error ?? "Couldn't import them. Try again." });
    setText("");
    setMsg({
      ok: true,
      text: `Added ${data.added ?? 0} idea${data.added === 1 ? "" : "s"}${data.skipped ? ` (${data.skipped} already here or unreadable)` : ""}.`,
    });
    // Show them straight away.
    const { useIdeaStore } = await import("@/lib/store");
    await useIdeaStore.persist.rehydrate();
  }

  return (
    <section className="card p-5">
      <h2 className="font-display text-xl font-semibold text-ink">Import ideas from a backup</h2>
      <p className="mt-1 text-sm text-navy/65">
        Ideas are saved to your account now. If some are still on an old link of this app (from before), open that link, open the browser
        console, run this, then paste the result here:
      </p>
      <code className="mt-2 block overflow-x-auto whitespace-nowrap rounded-lg bg-warmbg px-3 py-2 font-mono text-xs text-ink">{snippet}</code>
      <form onSubmit={submit} className="mt-3 space-y-2">
        <textarea
          className="field min-h-[6rem] font-mono text-xs"
          placeholder='{"state":{"ideas":{…},"order":[…]},"version":0}'
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Copied ideas"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || !text.trim()} className="btn-primary">
            {busy ? "Importing…" : "Import"}
          </button>
          {msg && (
            <p role="status" className={`text-sm ${msg.ok ? "text-moss" : "text-[#8A3B2E]"}`}>
              {msg.text}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}

interface UserRow {
  id: number;
  username: string;
  role: "admin" | "member";
  createdAt: string;
  lastLoginAt: string | null;
}

function ManageUsers() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [meId, setMeId] = useState<number | null>(null);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<"member" | "admin">("member");
  const [error, setError] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ username: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/auth/users");
    const data = (await res.json().catch(() => ({}))) as { users?: UserRow[]; me?: number; error?: string };
    if (!res.ok) return setError(data.error ?? "Couldn't load accounts.");
    setUsers(data.users ?? []);
    setMeId(data.me ?? null);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const { ok, data } = await postJson<{ user?: UserRow; password?: string }>("/api/auth/users", body);
    setBusy(false);
    if (!ok) {
      setError(data.error ?? "That didn't work. Try again.");
      return false;
    }
    if (data.password && data.user) setReveal({ username: data.user.username, password: data.password });
    await load();
    return true;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (await act({ action: "create", username, role })) setUsername("");
  }

  return (
    <section className="card p-5">
      <h2 className="font-display text-xl font-semibold text-ink">Who can log in</h2>
      <p className="mt-1 text-sm text-navy/65">Invite-only. Add someone and pass them their password; they can change it here once they&apos;re in.</p>

      <form onSubmit={add} className="mt-4 flex flex-wrap gap-2">
        <input
          className="field min-w-0 flex-1"
          placeholder="New username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          aria-label="New username"
        />
        <select className="field w-auto" value={role} onChange={(e) => setRole(e.target.value as "member" | "admin")} aria-label="Role">
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <button type="submit" disabled={busy || !username.trim()} className="btn-primary">
          Add person
        </button>
      </form>
      <p className="mt-1.5 text-xs text-navy/50">Usernames: 3–32 letters, numbers, dots, dashes or underscores. A strong password is generated for them.</p>

      {reveal && (
        <div role="status" className="mt-4 rounded-xl border border-indigo/30 bg-indigo-soft/60 p-4">
          <p className="text-sm text-ink">
            Password for <span className="font-semibold">{reveal.username}</span>. Copy it now and send it to them privately: it won&apos;t be shown again.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded-lg bg-paper px-3 py-1.5 font-mono text-base text-ink">{reveal.password}</code>
            <button onClick={() => void navigator.clipboard?.writeText(reveal.password)} className="btn-ghost !py-1.5 text-sm">
              Copy
            </button>
            <button onClick={() => setReveal(null)} className="btn-quiet !py-1.5 text-sm">
              Done
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-coral-soft/70 px-3 py-2 text-sm text-[#8A3B2E]">
          {error}
        </p>
      )}

      <ul className="mt-5 divide-y divide-stone/70">
        {users.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <p className="font-medium text-ink">
                {u.username} {u.role === "admin" && <span className="chip ml-1 bg-indigo-soft text-indigo-deep">admin</span>}
                {u.id === meId && <span className="ml-1 text-xs text-navy/50">(you)</span>}
              </p>
              <p className="text-xs text-navy/55">{u.lastLoginAt ? `Last in ${new Date(u.lastLoginAt).toLocaleString()}` : "Hasn't logged in yet"}</p>
            </div>
            {u.id !== meId && (
              <div className="flex gap-2">
                <button
                  disabled={busy}
                  onClick={() => confirm(`Give ${u.username} a new password? Their current one stops working.`) && void act({ action: "reset", id: u.id })}
                  className="btn-ghost !py-1.5 text-sm"
                >
                  Reset password
                </button>
                <button
                  disabled={busy}
                  onClick={() => confirm(`Remove ${u.username}? They won't be able to log in.`) && void act({ action: "remove", id: u.id })}
                  className="btn-quiet !py-1.5 text-sm text-[#8A3B2E]"
                >
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
