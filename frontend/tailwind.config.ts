import type { Config } from "tailwindcss";

// Design tokens from docs/DESIGN.md. Colours resolve through CSS variables so the
// high-contrast accessibility mode can override them without touching components.
/**
 * A colour token that also accepts an opacity modifier (bg-navy-900/50). Tailwind cannot add alpha to
 * a plain var(), and silently drops the class, so the modifier goes through color-mix(). Colours
 * without a modifier stay plain var() and work in every browser.
 */
type ColorArgs = { opacityValue?: string | number }; // gradients pass the number 0
const token = (name: string) =>
  (({ opacityValue }: ColorArgs) =>
    opacityValue === undefined || String(opacityValue).startsWith("var(")
      ? `var(${name})`
      : `color-mix(in srgb, var(${name}) ${Number(opacityValue) * 100}%, transparent)`) as unknown as string;

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 800: token("--brand-800"), 900: token("--brand-900"), 950: token("--brand-950") },
        navy: { 900: token("--navy-900") },
        teal: { 500: token("--teal-500"), 700: token("--teal-700") },
        mint: { 100: token("--mint-100"), 200: token("--mint-200") },
        lavender: { 100: token("--lavender-100"), 700: token("--lavender-700") },
        coral: { 500: token("--coral-500") },
        canvas: token("--canvas"),
        surface: token("--surface"),
        sunken: token("--surface-sunken"),
        line: { DEFAULT: token("--border"), strong: token("--border-strong") },
        ink: { DEFAULT: token("--text-primary"), soft: token("--text-secondary") },
        amber: { 600: token("--amber-600"), 100: token("--amber-100"), fill: token("--amber-fill") },
        danger: { 700: token("--red-700"), 100: token("--red-100") },
        info: { 700: token("--blue-700"), 100: token("--blue-100") },
        success: { 700: token("--success-700"), 100: token("--success-100") },
      },
      // The same class name means a fill here and a text colour above: bg-teal-700 carries white text.
      backgroundColor: {
        teal: { 700: token("--teal-fill") },
        danger: { 700: token("--danger-fill") },
        lavender: { 700: token("--lavender-fill") },
        navy: { 900: token("--scrim") },
      },
      textColor: { brand: { 900: token("--brand-ink") } },
      borderRadius: { sm: "var(--radius-sm)", control: "var(--radius-control)", card: "var(--radius-card)", lg: "var(--radius-lg)", xl: "var(--radius-xl)" },
      boxShadow: { 1: "var(--shadow-1)", 2: "var(--shadow-2)", 3: "var(--shadow-3)" },
      zIndex: { sticky: "var(--z-sticky)", nav: "var(--z-nav)", dialog: "var(--z-dialog)", toast: "var(--z-toast)" },
      transitionDuration: { fast: "var(--motion-fast)", base: "var(--motion-base)", slow: "var(--motion-slow)" },
      transitionTimingFunction: { out: "var(--ease-out)", "in-out": "var(--ease-in-out)" },
      minHeight: { control: "var(--control-min, 44px)" },
      fontSize: {
        hero: ["clamp(2.25rem, 1.4rem + 3.4vw, 3.75rem)", { lineHeight: "1.06", letterSpacing: "-0.03em", fontWeight: "650" }],
        display: ["clamp(1.625rem, 1.4rem + 0.9vw, 2.125rem)", { lineHeight: "1.18", letterSpacing: "-0.022em", fontWeight: "650" }],
        h1: ["clamp(1.5rem, 1.35rem + 0.6vw, 1.875rem)", { lineHeight: "1.22", letterSpacing: "-0.02em", fontWeight: "650" }],
        h2: ["1.25rem", { lineHeight: "1.625rem", letterSpacing: "-0.012em", fontWeight: "600" }],
        h3: ["1.0625rem", { lineHeight: "1.5rem", letterSpacing: "-0.006em", fontWeight: "600" }],
      },
      fontFamily: {
        sans: ["Inter Variable", "Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
