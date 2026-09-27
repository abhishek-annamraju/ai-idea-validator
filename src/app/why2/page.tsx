import type { Metadata } from "next";
import { WhyDemo2 } from "@/components/why/WhyDemo2";

export const metadata: Metadata = {
  title: "Why this investigator? 2",
  description: "Same idea, three journeys: a regular AI chat, an existing validation tool, and an investigation.",
};

export default function Why2Page() {
  return <WhyDemo2 />;
}
