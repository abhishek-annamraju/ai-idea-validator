"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Companion } from "@/components/Companion";
import { ConversationExperience } from "@/components/ConversationExperience";
import { CustomerPanel } from "@/components/CustomerPanel";
import { useIdea, useIdeaStore } from "@/lib/store";
import { useHydrated } from "@/lib/useHydrated";
import { getPersona } from "@/lib/personas";
import { isInvestigatorId, personaFromInvestigator, specIdOf } from "@/lib/investigators";

export default function TalkPage() {
  const params = useParams<{ id: string; persona: string }>();
  const hydrated = useHydrated();
  const idea = useIdea(params.id);
  // An investigator you created lives in your library; everyone else is built in.
  const custom = isInvestigatorId(params.persona);
  const spec = useIdeaStore((s) => (custom ? s.investigators[specIdOf(params.persona)] : undefined));
  const persona = useMemo(() => (custom ? (spec ? personaFromInvestigator(spec) : undefined) : getPersona(params.persona)), [custom, spec, params.persona]);
  const router = useRouter();
  // Your research team works in their own room (a meeting, then background research).
  const toResearch = persona?.id === "researcher";
  useEffect(() => {
    if (toResearch) router.replace(`/idea/${params.id}/research`);
  }, [toResearch, router, params.id]);

  if (!hydrated || toResearch) {
    return (
      <main className="paper-grain grid min-h-dvh place-items-center">
        <Companion size={64} state="thinking" />
      </main>
    );
  }

  if (!persona) {
    return (
      <Fallback
        title={custom ? "This investigator isn't in your library." : "No such perspective."}
        body={custom ? "It may have been deleted, or it was created under another login. You can create a new one from “Talk to someone else”." : "That persona doesn't exist in this cast."}
      >
        <Link href={idea ? `/idea/${idea.id}` : "/"} className="btn-primary mt-5">
          Back
        </Link>
      </Fallback>
    );
  }

  if (!idea) {
    return (
      <Fallback title="This idea isn't here." body="It isn't in your account: it may have been deleted, or it belongs to someone else's login.">
        <Link href="/" className="btn-primary mt-5">
          Back home
        </Link>
      </Fallback>
    );
  }

  // The customer panel: three private calls on one screen.
  if (persona.panel) return <CustomerPanel key={persona.id} idea={idea} persona={persona} />;
  // Key by persona so switching perspectives fully re-seeds the conversation.
  return <ConversationExperience key={persona.id} idea={idea} persona={persona} />;
}

function Fallback({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <main className="paper-grain grid min-h-dvh place-items-center px-5">
      <div className="card max-w-md p-8 text-center">
        <Companion size={56} />
        <h1 className="mt-3 font-display text-2xl font-semibold text-ink">{title}</h1>
        <p className="mt-1 text-navy/65">{body}</p>
        {children}
      </div>
    </main>
  );
}
