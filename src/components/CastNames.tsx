"use client";

import { createContext, useCallback, useContext } from "react";
import { castAs, type CastMember } from "@/lib/buddies";

type Names = Record<string, { name: string; occupation?: string; role?: string }> | undefined;

const CastNamesContext = createContext<Names>(undefined);

/** Who the people on stage are in this conversation (an investigator you created: your name on Nox's face). */
export function CastNamesProvider({ names, children }: { names: Names; children: React.ReactNode }) {
  return <CastNamesContext.Provider value={names}>{children}</CastNamesContext.Provider>;
}

/** Look up a cast member as this conversation presents them. */
export function useCastLookup(): (id: string | undefined) => CastMember | undefined {
  const names = useContext(CastNamesContext);
  return useCallback((id) => (id ? castAs(id, names) : undefined), [names]);
}
