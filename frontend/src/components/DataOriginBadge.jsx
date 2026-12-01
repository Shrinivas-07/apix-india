import { colors, fonts } from "../styles/theme"

const BADGE_MAP = {
  live: {
    label: "LIVE SCRAPE",
    color: colors.green,
    bg: "rgba(16, 185, 129, 0.12)",
    border: "rgba(16, 185, 129, 0.3)",
  },
  historical: {
    label: "DB HISTORY",
    color: colors.blue,
    bg: "rgba(56, 189, 248, 0.10)",
    border: "rgba(56, 189, 248, 0.25)",
  },
  network_estimate: {
    label: "MODEL ESTIMATE",
    color: colors.amber,
    bg: "rgba(245, 158, 11, 0.10)",
    border: "rgba(245, 158, 11, 0.25)",
  },
  ai_forecast: {
    label: "AI ORACLE",
    color: colors.purple,
    bg: "rgba(129, 140, 248, 0.12)",
    border: "rgba(129, 140, 248, 0.3)",
  },
}

export default function DataOriginBadge({ origin = "live", customLabel }) {
  const cfg = BADGE_MAP[origin] || BADGE_MAP.historical
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "2px 8px",
        borderRadius: 99,
        fontFamily: fonts.mono,
        fontSize: 9,
        fontWeight: 600,
        letterSpacing: "0.07em",
        color: cfg.color,
        background: cfg.bg,
        border: `1px solid ${cfg.border}`,
        whiteSpace: "nowrap",
      }}
    >
      {customLabel || cfg.label}
    </span>
  )
}
