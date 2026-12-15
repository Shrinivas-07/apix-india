// Unified Design System Tokens — Multi-font Financial Aviation Terminal

export const fonts = {
  display: "'Syne', 'Plus Jakarta Sans', system-ui, sans-serif",
  sans:    "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
  mono:    "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
}

export const colors = {
  bg:            "#060911",
  bgSecondary:   "#0b111e",
  bgTertiary:    "#101829",
  bgElevated:    "#151f33",

  glass:         "rgba(11, 17, 30, 0.82)",
  glassBorder:   "rgba(148, 163, 184, 0.14)",
  glassHover:    "rgba(21, 31, 51, 0.92)",
  glassStrong:   "rgba(16, 24, 41, 0.96)",

  // Precision semantic palette (Sky / Emerald / Amber / Crimson)
  blue:          "#38bdf8",   // Primary Aviation Signal Sky
  blueGlow:      "rgba(56, 189, 248, 0.14)",
  blueDark:      "#0284c7",
  cyan:          "#22d3ee",
  cyanGlow:      "rgba(34, 211, 238, 0.14)",
  purple:        "#818cf8",   // Soft indigo for secondary comparison lines
  purpleGlow:    "rgba(129, 140, 248, 0.14)",
  green:         "#10b981",
  greenGlow:     "rgba(16, 185, 129, 0.14)",
  red:           "#f43f5e",
  redGlow:       "rgba(244, 63, 94, 0.14)",
  amber:         "#f59e0b",
  amberGlow:     "rgba(245, 158, 11, 0.14)",

  textPrimary:   "#f1f5f9",
  textSecondary: "#94a3b8",
  textMuted:     "#64748b",
  textAccent:    "#38bdf8",

  border:        "rgba(148, 163, 184, 0.11)",
  borderStrong:  "rgba(148, 163, 184, 0.22)",
}

export const glass = {
  card: {
    background: colors.glass,
    border: `1px solid ${colors.glassBorder}`,
    backdropFilter: "blur(18px)",
    WebkitBackdropFilter: "blur(18px)",
    borderRadius: 16,
  },
  strong: {
    background: colors.glassStrong,
    border: `1px solid ${colors.borderStrong}`,
    backdropFilter: "blur(24px)",
    WebkitBackdropFilter: "blur(24px)",
    borderRadius: 18,
  },
  subtle: {
    background: "rgba(255, 255, 255, 0.025)",
    border: `1px solid ${colors.border}`,
    borderRadius: 12,
  },
}

export const text = {
  hero:   { fontFamily: fonts.display, fontSize: "clamp(32px, 5vw, 56px)", fontWeight: 800, letterSpacing: "-0.025em", lineHeight: 1.24, paddingBottom: "0.08em" },
  h1:     { fontFamily: fonts.display, fontSize: "clamp(24px, 3.5vw, 34px)", fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.26 },
  h2:     { fontFamily: fonts.display, fontSize: 22, fontWeight: 700, letterSpacing: "-0.015em", lineHeight: 1.28 },
  h3:     { fontFamily: fonts.sans, fontSize: 16, fontWeight: 700, letterSpacing: "-0.01em" },
  body:   { fontFamily: fonts.sans, fontSize: 14, fontWeight: 400, lineHeight: 1.6 },
  small:  { fontFamily: fonts.sans, fontSize: 12, fontWeight: 400 },
  label:  { fontFamily: fonts.mono, fontSize: 10, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.09em" },
  mono:   { fontFamily: fonts.mono, fontSize: 13, fontVariantNumeric: "tabular-nums" },
}

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 }
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, full: 9999 }

export const shadows = {
  glow:      (color) => `0 0 32px ${color}`,
  card:      "0 8px 32px rgba(2, 6, 23, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.04)",
  cardHover: "0 16px 48px rgba(2, 6, 23, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
}

export const components = {
  liveBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: 7,
    background: "rgba(16, 185, 129, 0.10)",
    border: "1px solid rgba(16, 185, 129, 0.28)",
    color: "#34d399",
    padding: "4px 11px",
    borderRadius: radius.full,
    fontFamily: fonts.mono,
    fontSize: 10,
    fontWeight: 600,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
  },
  btnPrimary: {
    background: "linear-gradient(135deg, #0ea5e9, #0284c7)",
    border: "1px solid rgba(56, 189, 248, 0.4)",
    borderRadius: radius.md,
    color: "#fff",
    padding: "11px 20px",
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    transition: "all 0.16s ease",
    boxShadow: "0 4px 20px rgba(14, 165, 233, 0.28)",
  },
}

export const gradients = {
  hero:   "radial-gradient(ellipse 80% 50% at 50% -10%, rgba(14, 165, 233, 0.11), transparent 70%), #060911",
  mesh:   `radial-gradient(circle at 12% 18%, rgba(56, 189, 248, 0.07) 0%, transparent 45%),
           radial-gradient(circle at 88% 12%, rgba(245, 158, 11, 0.04) 0%, transparent 40%),
           radial-gradient(circle at 50% 88%, rgba(16, 185, 129, 0.04) 0%, transparent 50%)`,
  blue:   "linear-gradient(135deg, #0284c7, #38bdf8)",
  green:  "linear-gradient(135deg, #059669, #10b981)",
  red:    "linear-gradient(135deg, #e11d48, #f43f5e)",
  amber:  "linear-gradient(135deg, #d97706, #f59e0b)",
}
