import type { Metadata } from "next";
import { WhyDemo } from "@/components/why/WhyDemo";

export const metadata: Metadata = {
  title: "Why this investigator?",
  description: "General AI gives you perspectives. Investigator turns them into understanding: the same idea, a general AI with personas vs. an investigation.",
};

export default function WhyPage() {
  return <WhyDemo />;
}
