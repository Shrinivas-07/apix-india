import GlassCard from "./GlassCard"
import Skeleton from "./Skeleton"
import { colors, fonts } from "../styles/theme"

export default function StatCard({
  label,
  value,
  sub,
  subUp,
  accentColor = colors.blue,
  loading,
  icon,
  glow,
  style = {},
}) {
  return (
    <GlassCard
      glow={glow}
      padding={18}
      style={{
        borderTop: `2px solid ${accentColor}`,
        minWidth: 0,
        ...style,
      }}
    >
      <div
        style={{
          fontFamily: fonts.mono,
          fontSize: 10,
          fontWeight: 600,
          color: colors.textMuted,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          marginBottom: 10,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        {icon && <span style={{ color: accentColor, display: "inline-flex" }}>{icon}</span>}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {label}
        </span>
      </div>

      {loading ? (
        <Skeleton h={34} radius={6} />
      ) : (
        <div
          style={{
            fontFamily: fonts.mono,
            fontSize: "clamp(22px, 2.5vw, 28px)",
            fontWeight: 700,
            color: colors.textPrimary,
            letterSpacing: "-0.04em",
            fontVariantNumeric: "tabular-nums",
            lineHeight: 1.1,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {value}
        </div>
      )}

      {sub && !loading && (
        <div
          style={{
            fontSize: 11,
            marginTop: 8,
            color:
              subUp === true
                ? colors.red
                : subUp === false
                  ? colors.green
                  : colors.textSecondary,
            fontWeight: subUp !== undefined ? 600 : 400,
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          {sub}
        </div>
      )}
    </GlassCard>
  )
}
