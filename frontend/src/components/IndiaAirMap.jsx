import { useState } from "react"
import { colors, fonts } from "../styles/theme"

// Geo-projected coordinates for India SVG viewport (viewBox 0 0 420 420)
const HUB_COORDS = {
  SXR: { x: 148, y: 42,  city: "Srinagar" },
  ATQ: { x: 144, y: 74,  city: "Amritsar" },
  DEL: { x: 176, y: 112, city: "Delhi" },
  JAI: { x: 158, y: 142, city: "Jaipur" },
  LKO: { x: 222, y: 138, city: "Lucknow" },
  GAU: { x: 345, y: 138, city: "Guwahati" },
  AMD: { x: 116, y: 192, city: "Ahmedabad" },
  CCU: { x: 306, y: 202, city: "Kolkata" },
  BOM: { x: 120, y: 256, city: "Mumbai" },
  PNQ: { x: 138, y: 266, city: "Pune" },
  HYD: { x: 196, y: 274, city: "Hyderabad" },
  GOI: { x: 134, y: 310, city: "Goa" },
  BLR: { x: 184, y: 338, city: "Bengaluru" },
  MAA: { x: 222, y: 342, city: "Chennai" },
  COK: { x: 168, y: 382, city: "Kochi" },
}

// Stylized India landmass silhouette polygon for geospatial visual context
const INDIA_OUTLINE =
  "M148,26 L176,34 L190,62 L214,88 L250,118 L295,126 L354,114 L388,136 L362,172 L334,178 L314,218 L280,248 L244,292 L226,348 L194,394 L170,404 L152,366 L132,324 L112,262 L92,226 L78,196 L108,176 L112,140 L132,96 Z"

export default function IndiaAirMap({ routes = [], onSelectRoute, selectedRoute }) {
  const [hovered, setHovered] = useState(null)

  const activeRoutes = routes.filter(
    (r) => HUB_COORDS[r.origin] && HUB_COORDS[r.destination]
  )

  return (
    <div style={{ position: "relative", width: "100%", userSelect: "none" }}>
      <svg
        viewBox="0 0 420 420"
        style={{ width: "100%", height: "auto", maxHeight: 360, display: "block" }}
      >
        <defs>
          <radialGradient id="indiaMapGlow" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="rgba(56, 189, 248, 0.14)" />
            <stop offset="100%" stopColor="rgba(6, 9, 17, 0)" />
          </radialGradient>
        </defs>

        <circle cx="210" cy="210" r="195" fill="url(#indiaMapGlow)" />

        {/* Radar rings */}
        {[85, 145, 200].map((r) => (
          <circle
            key={r}
            cx="205"
            cy="215"
            r={r}
            fill="none"
            stroke="rgba(148, 163, 184, 0.06)"
            strokeDasharray="3 5"
          />
        ))}

        {/* India landmass */}
        <path
          d={INDIA_OUTLINE}
          fill="rgba(16, 24, 41, 0.85)"
          stroke="rgba(56, 189, 248, 0.25)"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />

        {/* Flight Corridor Arcs */}
        {activeRoutes.map((r) => {
          const a = HUB_COORDS[r.origin]
          const b = HUB_COORDS[r.destination]
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2 - 22
          const isHot = hovered?.route === r.route || selectedRoute === r.route
          const arcColor =
            r.change_pct > 2
              ? colors.red
              : r.change_pct < 0
                ? colors.green
                : colors.blue

          return (
            <g
              key={r.route}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHovered(r)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelectRoute && onSelectRoute(r.route)}
            >
              <path
                d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                fill="none"
                stroke={arcColor}
                strokeWidth={isHot ? 2.8 : r.in_cpi_basket ? 1.8 : 1.0}
                strokeOpacity={isHot ? 0.98 : r.in_cpi_basket ? 0.6 : 0.28}
                strokeDasharray={r.in_cpi_basket ? "none" : "4 3"}
              />
            </g>
          )
        })}

        {/* Airport Nodes */}
        {Object.entries(HUB_COORDS).map(([code, pt]) => {
          const isMajor = ["DEL", "BOM", "BLR", "CCU", "MAA", "HYD"].includes(code)
          return (
            <g key={code}>
              {isMajor && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={7}
                  fill="rgba(56, 189, 248, 0.16)"
                />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isMajor ? 3.5 : 2.3}
                fill={isMajor ? colors.blue : colors.textSecondary}
                stroke="#060911"
                strokeWidth="1"
              />
              <text
                x={pt.x + 6}
                y={pt.y + 3}
                fill={isMajor ? colors.textPrimary : colors.textMuted}
                fontSize={isMajor ? "9.5" : "8"}
                fontFamily={fonts.mono}
                fontWeight={isMajor ? "700" : "500"}
              >
                {code}
              </text>
            </g>
          )
        })}
      </svg>

      {/* Interactive hover telemetry overlay */}
      <div
        style={{
          marginTop: 8,
          padding: "10px 12px",
          borderRadius: 10,
          background: "rgba(16, 24, 41, 0.85)",
          border: `1px solid ${colors.border}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          minHeight: 42,
        }}
      >
        {hovered ? (
          <>
            <div>
              <span style={{ fontFamily: fonts.mono, fontWeight: 700, fontSize: 12, color: colors.blue }}>
                {hovered.route}
              </span>
              <span style={{ fontSize: 12, color: colors.textSecondary, marginLeft: 8 }}>
                {hovered.name}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontFamily: fonts.mono, fontSize: 13, fontWeight: 700, color: colors.textPrimary }}>
                ₹{hovered.avg_fare?.toLocaleString("en-IN")}
              </span>
              <span
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 11,
                  fontWeight: 700,
                  color: hovered.change_pct > 0 ? colors.red : colors.green,
                }}
              >
                {hovered.change_pct > 0 ? "+" : ""}
                {hovered.change_pct}%
              </span>
            </div>
          </>
        ) : (
          <div style={{ fontSize: 11, color: colors.textMuted }}>
            Hover any corridor arc to inspect live base fare & momentum · Click to drill down
          </div>
        )}
      </div>
    </div>
  )
}
