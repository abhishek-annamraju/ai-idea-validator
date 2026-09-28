"use client";

import { usePathname } from "next/navigation";

const PHONE = "+91 95037 09662";
const EMAIL = "abhishek.annamraju@gmail.com";

/**
 * Who to reach, at the bottom of every page. Left off the immersive rooms
 * (conversations, the research room and the Why demos), where there's no
 * "bottom" to scroll to.
 */
export function ContactFooter() {
  const path = usePathname() ?? "";
  if (/^\/idea\/[^/]+\/(talk|research)(\/|$)|^\/(why|why2|need)(\/|$)/.test(path)) return null;
  return (
    <footer className="border-t border-stone/70 bg-warmbg/90 px-4 py-4 text-center text-xs text-navy/65 backdrop-blur sm:text-sm">
      <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <span className="font-medium text-ink/80">Questions, ideas or feedback? Get in touch:</span>
        <a href={`tel:${PHONE.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 hover:text-indigo hover:underline">
          <span aria-hidden>📞</span> ({PHONE.slice(0, 3)}) {PHONE.slice(4)}
        </a>
        <a href={`mailto:${EMAIL}`} className="inline-flex items-center gap-1.5 hover:text-indigo hover:underline">
          <span aria-hidden>✉️</span> {EMAIL}
        </a>
      </p>
    </footer>
  );
}
