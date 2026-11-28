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
        // Design tokens from docs/reproar-ux-specification.md §2, exposed as
        // Tailwind utilities (bg-base, bg-panel, text-accent, ...).
        base: "var(--bg-base)",
        panel: "var(--bg-panel)",
        accent: {
          DEFAULT: "var(--accent)",
          hot: "var(--accent-hot)",
          dim: "var(--accent-dim)",
        },
        ink: {
          primary: "var(--text-primary)",
          muted: "var(--text-muted)",
        },
        user: "var(--user)",
        ok: "var(--ok)",
        warn: "var(--warn)",
        bad: "var(--bad)",
      },
      borderRadius: {
        panel: "24px",
        chip: "4px",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
