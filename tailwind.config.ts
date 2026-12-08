import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/academico/colores.ts",
  ],
  theme: {
    extend: {
      // Colores SEMANTICOS: apuntan a las variables de src/app/globals.css (cambian con el tema).
      colors: {
        bg: "rgb(var(--c-bg) / <alpha-value>)",
        surface: "rgb(var(--c-surface) / <alpha-value>)",
        "surface-2": "rgb(var(--c-surface-2) / <alpha-value>)",
        line: "rgb(var(--c-line) / <alpha-value>)",
        "line-strong": "rgb(var(--c-line-strong) / <alpha-value>)",
        fg: "rgb(var(--c-fg) / <alpha-value>)",
        "fg-muted": "rgb(var(--c-fg-muted) / <alpha-value>)",
        primary: "rgb(var(--c-primary) / <alpha-value>)",
        "primary-text": "rgb(var(--c-primary-text) / <alpha-value>)",
        "on-primary": "rgb(var(--c-on-primary) / <alpha-value>)",
        accent: "rgb(var(--c-accent) / <alpha-value>)",
        "on-accent": "rgb(var(--c-on-accent) / <alpha-value>)",
        "accent-text": "rgb(var(--c-accent-text) / <alpha-value>)",
        success: "rgb(var(--c-success) / <alpha-value>)",
        danger: "rgb(var(--c-danger) / <alpha-value>)",
        "on-danger": "rgb(var(--c-on-danger) / <alpha-value>)",
        ring: "rgb(var(--c-ring) / <alpha-value>)",
        side: "rgb(var(--c-side) / <alpha-value>)",
        "side-fg": "rgb(var(--c-side-fg) / <alpha-value>)",
        "side-strong": "rgb(var(--c-side-strong) / <alpha-value>)",
        "side-on": "rgb(var(--c-side-on) / <alpha-value>)",
        cat1: "rgb(var(--c-cat1) / <alpha-value>)",
        cat2: "rgb(var(--c-cat2) / <alpha-value>)",
        cat3: "rgb(var(--c-cat3) / <alpha-value>)",
        cat4: "rgb(var(--c-cat4) / <alpha-value>)",
        cat5: "rgb(var(--c-cat5) / <alpha-value>)",
        cat6: "rgb(var(--c-cat6) / <alpha-value>)",
        n1: "rgb(var(--c-n1) / <alpha-value>)",
        n2: "rgb(var(--c-n2) / <alpha-value>)",
        n3: "rgb(var(--c-n3) / <alpha-value>)",
        n4: "rgb(var(--c-n4) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Arial", "sans-serif"],
      },
      boxShadow: {
        card: "var(--shadow-card)",
      },
    },
  },
  plugins: [],
};
export default config;
