import type { Config } from "tailwindcss";

/**
 * Warm editorial / scientific palette.
 * ~75% neutral warm, ~15% ink/navy, ~10% accents.
 * Accent semantics are encoded in token names so components request meaning,
 * not raw hues (evidence = teal, assumption = amber, risk = coral, ...).
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx,mdx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        ink: "#17202A",
        navy: "#243447",
        warmbg: "#F7F4EE",
        paper: "#FFFDF8",
        stone: "#E7E3DB",
        // Accents (semantic)
        indigo: { DEFAULT: "#6257D9", soft: "#EAE8FA", deep: "#4B41B5" },
        teal: { DEFAULT: "#3FA7A3", soft: "#E1F0EF" },
        amber: { DEFAULT: "#E5A84B", soft: "#F8ECD5" },
        terracotta: { DEFAULT: "#C9785D", soft: "#F3E3DC" },
        coral: { DEFAULT: "#D96C5F", soft: "#F6DFDB" },
        moss: { DEFAULT: "#648C72", soft: "#E1EAE2" },
        charcoal: { DEFAULT: "#121820", light: "#1C2430" },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(23,32,42,0.04), 0 8px 30px -12px rgba(23,32,42,0.18)",
        lift: "0 12px 40px -12px rgba(23,32,42,0.30)",
        inset: "inset 0 1px 0 rgba(255,255,255,0.6)",
      },
      borderRadius: {
        xl: "0.9rem",
        "2xl": "1.25rem",
        "3xl": "1.75rem",
      },
      keyframes: {
        caret: {
          to: { visibility: "hidden" },
        },
        slap: {
          "0%": { opacity: "0", transform: "scale(1.5) rotate(var(--r, 0deg))" },
          "100%": { opacity: "1", transform: "scale(1) rotate(var(--r, 0deg))" },
        },
        drift: {
          "0%, 100%": { transform: "translate(0, 0) rotate(var(--r, 0deg))" },
          "50%": { transform: "translate(3px, -4px) rotate(var(--r, 0deg))" },
        },
        fadein: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        breathe: {
          "0%, 100%": { transform: "scale(1)", opacity: "0.9" },
          "50%": { transform: "scale(1.045)", opacity: "1" },
        },
        floaty: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-6px)" },
        },
        pulsering: {
          "0%": { transform: "scale(0.9)", opacity: "0.5" },
          "70%": { transform: "scale(1.5)", opacity: "0" },
          "100%": { opacity: "0" },
        },
        blink: {
          "0%, 92%, 100%": { transform: "scaleY(1)" },
          "96%": { transform: "scaleY(0.1)" },
        },
        risein: {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-400px 0" },
          "100%": { backgroundPosition: "400px 0" },
        },
        pop: {
          "0%": { opacity: "0", transform: "scale(0.86) translateY(6px)" },
          "60%": { opacity: "1", transform: "scale(1.03) translateY(0)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        bubblein: {
          "0%": { opacity: "0", transform: "translateY(10px) scale(0.94)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        buzz: {
          "0%, 100%": { transform: "translateX(0) rotate(0)" },
          "15%, 45%, 75%": { transform: "translateX(-2px) rotate(-1.2deg)" },
          "30%, 60%, 90%": { transform: "translateX(2px) rotate(1.2deg)" },
        },
        bob: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-5px)" },
        },
        dotbounce: {
          "0%, 60%, 100%": { transform: "translateY(0)", opacity: "0.45" },
          "30%": { transform: "translateY(-5px)", opacity: "1" },
        },
        puff: {
          "0%, 100%": { transform: "scale(0.7)", opacity: "0.55" },
          "50%": { transform: "scale(1.1)", opacity: "1" },
        },
        wiggle: {
          "0%, 100%": { transform: "rotate(0deg)" },
          "25%": { transform: "rotate(-12deg)" },
          "75%": { transform: "rotate(10deg)" },
        },
        dropin: {
          "0%": { opacity: "0", transform: "translate(-50%, -120%)" },
          "100%": { opacity: "1", transform: "translate(-50%, 0)" },
        },
        phoneup: {
          "0%": { opacity: "0", transform: "translateY(28%) rotate(-7deg) scale(0.7)" },
          "100%": { opacity: "1", transform: "translateY(0) rotate(0) scale(1)" },
        },
        // A looping preview: things appear one by one, stay, then clear together.
        loopin: {
          "0%": { opacity: "0", transform: "translateY(3px) scale(0.9)" },
          "10%, 88%": { opacity: "1", transform: "none" },
          "100%": { opacity: "0" },
        },
        kenburns: {
          "0%": { transform: "scale(1.02)" },
          "100%": { transform: "scale(1.09)" },
        },
      },
      animation: {
        caret: "caret 1s steps(2, start) infinite",
        slap: "slap 0.35s cubic-bezier(0.22, 1, 0.36, 1) backwards",
        drift: "drift 5s ease-in-out infinite",
        fadein: "fadein 0.8s ease-out both",
        breathe: "breathe 4.5s ease-in-out infinite",
        floaty: "floaty 6s ease-in-out infinite",
        pulsering: "pulsering 3s ease-out infinite",
        blink: "blink 5.2s ease-in-out infinite",
        risein: "risein 0.5s ease-out both",
        shimmer: "shimmer 1.4s linear infinite",
        kenburns: "kenburns 14s ease-out both",
        pop: "pop 0.35s ease-out backwards",
        bubblein: "bubblein 0.7s cubic-bezier(0.22, 1, 0.36, 1) backwards",
        buzz: "buzz 0.6s ease-in-out 2",
        bob: "bob 2.2s ease-in-out infinite",
        dotbounce: "dotbounce 1.1s ease-in-out infinite",
        puff: "puff 1.6s ease-in-out infinite",
        wiggle: "wiggle 1.8s ease-in-out infinite",
        dropin: "dropin 0.45s cubic-bezier(0.22, 1, 0.36, 1) backwards",
        phoneup: "phoneup 0.45s cubic-bezier(0.22, 1, 0.36, 1) backwards",
        loopin: "loopin 6s ease-out infinite backwards",
      },
    },
  },
  plugins: [],
};

export default config;
