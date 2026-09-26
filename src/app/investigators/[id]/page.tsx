"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Companion } from "@/components/Companion";
import { InvestigatorBuilder } from "@/components/InvestigatorBuilder";
import { useIdeaStore } from "@/lib/store";
import { useHydrated } from "@/lib/useHydrated";

function EditInvestigator() {
  const hydrated = useHydrated();
  const { id } = useParams<{ id: string }>();
  const ideaId = useSearchParams().get("idea") ?? undefined;
  const spec = useIdeaStore((s) => s.investigators[id]);
  if (!hydrated)
    return (
      <main className="paper-grain grid min-h-dvh place-items-center">
        <Companion size={64} state="thinking" />
      </main>
    );
  if (!spec)
    return (
      <main className="paper-grain grid min-h-dvh place-items-center px-5">
        <div className="card max-w-md p-8 text-center">
          <Companion size={56} />
          <h1 className="mt-3 font-display text-2xl font-semibold text-ink">This investigator isn&apos;t in your library.</h1>
          <Link href={ideaId ? `/idea/${ideaId}` : "/"} className="btn-primary mt-5">
            Back
          </Link>
        </div>
      </main>
    );
  return <InvestigatorBuilder key={spec.id} initial={spec} ideaId={ideaId} />;
}

export default function EditInvestigatorPage() {
  return (
    <Suspense>
      <EditInvestigator />
    </Suspense>
  );
}
