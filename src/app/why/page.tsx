import type { Metadata } from "next";
import { WhyDemo } from "@/components/why/WhyDemo";

export const metadata: Metadata = {
  title: "Why this investigator?",
  description: "The same idea, side by side: a regular AI chat versus an investigation, one perspective at a time.",
};

export default function WhyPage() {
  return <WhyDemo />;
}
