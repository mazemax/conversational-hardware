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
        // Design tokens from docs/mocha-park-challenge-ux-specification.md §2.1
        // ("park day"), exposed as Tailwind utilities (bg-sky-top, bg-gold,
        // text-ink, text-muted, ...). Warmth progression (stage 0 → N) is a
        // state variable read by the canvas ambience, not a static theme.
        sky: {
          top: "var(--sky-top)",
          bottom: "var(--sky-bottom)",
        },
        panel: "var(--bg-panel)",
        grass: {
          DEFAULT: "var(--grass)",
          deep: "var(--grass-deep)",
        },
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
        ink: "var(--text-ink)",
        muted: "var(--text-muted)",
        rest: "var(--rest)",
        // Darker periwinkle for rest-coloured TEXT on cream panels — the §2.1
        // `rest` value is a fill accent; at text sizes it misses AA on panel.
        "rest-ink": "var(--rest-ink)",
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
