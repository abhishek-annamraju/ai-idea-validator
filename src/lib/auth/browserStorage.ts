import type { StateStorage } from "zustand/middleware";
import { USER_COOKIE } from "./token";

/**
 * Ideas live in this browser's storage. With logins, each person gets their
 * own shelf (`<key>:u:<username>`), so two people sharing a browser never see
 * each other's ideas. The first person to log in here adopts whatever was
 * saved before logins existed, once.
 */

export function signedInUsername(cookie = typeof document === "undefined" ? "" : document.cookie): string | null {
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${USER_COOKIE}=([^;]+)`));
  const u = m ? decodeURIComponent(m[1]) : "";
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(u) ? u : null;
}

export function userScopedStorage(store: Storage, username: () => string | null = () => signedInUsername()): StateStorage {
  const keyFor = (name: string) => {
    const u = username();
    return u ? `${name}:u:${u}` : name;
  };
  return {
    getItem(name) {
      const u = username();
      const key = keyFor(name);
      const mine = store.getItem(key);
      if (mine !== null || !u) return mine;
      // First visit as this user: adopt the pre-login ideas, if nobody has yet.
      const legacy = store.getItem(name);
      const claimKey = `${name}:claimed-by`;
      if (legacy === null || store.getItem(claimKey)) return null;
      store.setItem(claimKey, u);
      store.setItem(key, legacy);
      return legacy;
    },
    setItem(name, value) {
      store.setItem(keyFor(name), value);
    },
    removeItem(name) {
      store.removeItem(keyFor(name));
    },
  };
}
