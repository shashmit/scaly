import tailwindcssAnimate from "tailwindcss-animate";

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["selector", '[data-theme="dark"]'],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  // TEMPORARY: preflight is disabled while the legacy styles.css classes are
  // being migrated — the reset would fight rules like `.card` and `table`.
  // Re-enable (delete this block) once styles.css is tokens-only. See MIGRATION
  // note at the bottom of src/styles.css.
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        display: ["Fraunces", "Georgia", "serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        // shadcn/ui token contract — values come from the CSS variables in
        // styles.css so the legacy CSS and Tailwind share one source of truth.
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },

        // Scaly additions. These carry alpha in dark mode, so they stay whole
        // colors rather than HSL triplets.
        tertiary: "var(--text-tertiary)",
        "border-hover": "var(--border-hover)",
        "border-strong": "var(--border-strong)",
        "border-error": "var(--border-error)",
        success: { DEFAULT: "var(--text-success)", soft: "var(--bg-success)" },
        warning: { DEFAULT: "var(--text-warning)", soft: "var(--bg-warning)" },
        danger: { DEFAULT: "var(--text-error)", soft: "var(--bg-error)" },
        info: { DEFAULT: "var(--text-info)", soft: "var(--bg-info)" },
        brand: { DEFAULT: "var(--text-purple)", soft: "var(--bg-purple)" },
      },
      borderRadius: {
        // Named rather than overriding Tailwind's sm/md/lg/xl scale, so small
        // controls (checkbox, etc.) keep sane defaults and each usage states
        // its intent.
        field: "var(--radius-sm)", // 8px  — inputs, selects, textareas
        card: "var(--radius-md)", // 20px — cards, buttons
        panel: "var(--radius-lg)", // 24px — modals, auth card
        hero: "var(--radius-xl)", // 32px
      },
      boxShadow: {
        DEFAULT: "var(--shadow-sm)",
        sm: "var(--shadow-sm)",
        md: "var(--shadow-md)",
        lg: "var(--shadow-lg)",
        xl: "var(--shadow-xl)",
        ring: "var(--ring-shadow)",
      },
      keyframes: {
        "sheet-rise": {
          from: { transform: "translateY(100%)" },
          to: { transform: "translateY(0)" },
        },
      },
      animation: {
        "sheet-rise": "sheet-rise 0.35s ease-out",
        // The design's loader easing (styles.css used this cubic-bezier).
        spin: "spin 0.8s cubic-bezier(0.55, 0.055, 0.675, 0.19) infinite",
        "spin-linear": "spin 0.8s linear infinite",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};
