import { colors, components } from "../styles/theme"

export default function LiveBadge({ label = "LIVE TELEMETRY" }) {
  return (
    <div style={components.liveBadge}>
      <span className="live-dot" style={{ background: colors.green }} />
      {label}
    </div>
  )
}
