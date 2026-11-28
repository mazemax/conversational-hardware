import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
    "./node_modules/agora-agent-uikit/dist/**/*.{js,mjs}",
  ],
  theme: {
    extend: {
      colors: {
        // Design tokens from docs/mocha-ux-specification.md §2.1 ("dusk
        // garden"), exposed as Tailwind utilities (bg-sky-top, bg-gold,
        // text-cream, text-muted, ...).
        sky: {
          top: "var(--sky-top)",
          bottom: "var(--sky-bottom)",
        },
        panel: "var(--bg-panel)",
        gold: {
          DEFAULT: "var(--gold)",
          hot: "var(--gold-hot)",
        },
        mocha: "var(--mocha)",
        cream: "var(--cream)",
        leaf: "var(--leaf)",
        blossom: "var(--blossom)",
        "sky-blue": "var(--sky-blue)",
        ember: "var(--ember)",
        muted: "var(--text-muted)",
        rest: "var(--rest)",
      },
      fontFamily: {
        // next/font/google CSS variables, wired in app/layout.tsx (§2.2).
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        count: ["var(--font-count)", "system-ui", "sans-serif"],
        body: ["var(--font-body)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
