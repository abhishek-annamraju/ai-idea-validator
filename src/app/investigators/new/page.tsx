"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Companion } from "@/components/Companion";
import { InvestigatorBuilder } from "@/components/InvestigatorBuilder";
import { useHydrated } from "@/lib/useHydrated";

function NewInvestigator() {
  const hydrated = useHydrated();
  const ideaId = useSearchParams().get("idea") ?? undefined;
  if (!hydrated)
    return (
      <main className="paper-grain grid min-h-dvh place-items-center">
        <Companion size={64} state="thinking" />
      </main>
    );
  return <InvestigatorBuilder ideaId={ideaId} />;
}

export default function NewInvestigatorPage() {
  return (
    <Suspense>
      <NewInvestigator />
    </Suspense>
  );
}
