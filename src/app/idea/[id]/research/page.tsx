"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Companion } from "@/components/Companion";
import { ResearchExperience } from "@/components/research/ResearchExperience";
import { useIdea } from "@/lib/store";
import { useHydrated } from "@/lib/useHydrated";

export default function ResearchPage() {
  const params = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const idea = useIdea(params.id);

  if (!hydrated) {
    return (
      <main className="paper-grain grid min-h-dvh place-items-center">
        <Companion size={64} state="thinking" />
      </main>
    );
  }
  if (!idea) {
    return (
      <main className="paper-grain grid min-h-dvh place-items-center px-5">
        <div className="card max-w-md p-8 text-center">
          <Companion size={56} />
          <h1 className="mt-3 font-display text-2xl font-semibold text-ink">This idea isn&apos;t here.</h1>
          <p className="mt-1 text-navy/65">It isn&apos;t in your account: it may have been deleted, or it belongs to someone else&apos;s login.</p>
          <Link href="/" className="btn-primary mt-5">
            Back home
          </Link>
        </div>
      </main>
    );
  }
  return (
    <Suspense>
      <ResearchExperience idea={idea} />
    </Suspense>
  );
}
