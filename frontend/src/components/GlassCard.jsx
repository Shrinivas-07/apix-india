import { glass, shadows } from "../styles/theme"

export default function GlassCard({
  children,
  padding = 22,
  radius = 16,
  glow,
  style = {},
  className = "",
  onClick,
}) {
  return (
    <div
      className={`surface-card ${className}`}
      onClick={onClick}
      style={{
        ...glass.card,
        padding,
        borderRadius: radius,
        boxShadow: glow ? `${shadows.card}, 0 0 36px ${glow}` : shadows.card,
        cursor: onClick ? "pointer" : "default",
        ...style,
      }}
    >
      {children}
    </div>
  )
}
