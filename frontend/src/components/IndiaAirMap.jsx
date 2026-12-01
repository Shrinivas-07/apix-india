import { useEffect, useMemo, useState } from "react"
import { geoMercator, geoPath } from "d3-geo"
import { useNavigate } from "react-router-dom"
import { AIRPORTS, fetchAirports } from "../api"
import indiaStatesGeo from "../data/india_states.json"
import { colors, fonts } from "../styles/theme"

const WIDTH = 560
const HEIGHT = 560

export default function IndiaAirMap({
  routes = [],
  onSelectRoute,
  selectedRoute,
  onSelectAirport,
}) {
  const navigate = useNavigate()
  const [airports, setAirports] = useState(AIRPORTS)
  const [tierFilter, setTierFilter] = useState("all") // all | tier1 | regional
  const [zoom, setZoom] = useState(1)
  const [hoveredRoute, setHoveredRoute] = useState(null)
  const [hoveredAirport, setHoveredAirport] = useState(null)

  useEffect(() => {
    fetchAirports({ scheduledOnly: true, limit: 200 })
      .then((res) => {
        if (res?.airports?.length) {
          setAirports(res.airports)
        }
      })
      .catch(() => {})
  }, [])

  const { projection, statePaths } = useMemo(() => {
    const proj = geoMercator().fitExtent(
      [
        [18, 16],
        [WIDTH - 18, HEIGHT - 18],
      ],
      indiaStatesGeo
    )
    const pathGen = geoPath(proj)
    const paths = (indiaStatesGeo.features || []).map((feat, idx) => ({
      id: `${feat.properties?.state || "state"}-${idx}`,
      name: feat.properties?.state || "India",
      d: pathGen(feat),
    }))
    return { projection: proj, statePaths: paths }
  }, [])

  const airportCoordMap = useMemo(() => {
    const map = {}
    for (const ap of airports) {
      const code = (ap.iata || ap.code || "").toUpperCase()
      const lat = ap.latitude ?? ap.lat
      const lon = ap.longitude ?? ap.lon
      if (!code || lat == null || lon == null) continue
      const xy = projection([lon, lat])
      if (!xy) continue
      map[code] = { ...ap, code, x: xy[0], y: xy[1] }
    }
    return map
  }, [airports, projection])

  const visibleAirports = useMemo(() => {
    return Object.values(airportCoordMap).filter((ap) => {
      if (tierFilter === "tier1") return ap.hub_tier === 1
      if (tierFilter === "regional") return ap.hub_tier <= 2
      return true
    })
  }, [airportCoordMap, tierFilter])

  const activeRoutes = useMemo(
    () => routes.filter((r) => airportCoordMap[r.origin] && airportCoordMap[r.destination]),
    [routes, airportCoordMap]
  )

  const scaleTransform = `translate(${WIDTH / 2}, ${HEIGHT / 2}) scale(${zoom}) translate(${-WIDTH / 2}, ${-HEIGHT / 2})`

  return (
    <div style={{ position: "relative", width: "100%", userSelect: "none" }}>
      {/* Controls bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 8,
        }}
      >
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[
            { k: "all", label: `All (${Object.keys(airportCoordMap).length})` },
            { k: "regional", label: "Hubs (T1+T2)" },
            { k: "tier1", label: "Metros (6)" },
          ].map((btn) => (
            <button
              key={btn.k}
              onClick={() => setTierFilter(btn.k)}
              style={{
                padding: "4px 9px",
                borderRadius: 7,
                fontSize: 10.5,
                fontFamily: fonts.mono,
                cursor: "pointer",
                border: `1px solid ${tierFilter === btn.k ? colors.blue : colors.border}`,
                background: tierFilter === btn.k ? "rgba(56,189,248,0.16)" : "transparent",
                color: tierFilter === btn.k ? colors.blue : colors.textSecondary,
              }}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 4 }}>
          {[
            { label: "+", fn: () => setZoom((z) => Math.min(2.4, +(z + 0.3).toFixed(1))) },
            { label: "−", fn: () => setZoom((z) => Math.max(1, +(z - 0.3).toFixed(1))) },
            { label: "Reset", fn: () => setZoom(1) },
          ].map((ctl) => (
            <button
              key={ctl.label}
              onClick={ctl.fn}
              style={{
                padding: "3px 8px",
                borderRadius: 6,
                fontSize: 10.5,
                fontFamily: fonts.mono,
                cursor: "pointer",
                border: `1px solid ${colors.border}`,
                background: "rgba(255,255,255,0.04)",
                color: colors.textSecondary,
              }}
            >
              {ctl.label}
            </button>
          ))}
        </div>
      </div>

      <svg
        data-testid="india-geo-map"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        style={{
          width: "100%",
          height: "auto",
          maxHeight: 420,
          display: "block",
          background: "radial-gradient(circle at 50% 45%, rgba(56,189,248,0.08), rgba(6,9,17,0.2) 72%)",
          borderRadius: 12,
        }}
      >
        <g transform={scaleTransform}>
          {/* Real State/UT GeoJSON Polygons */}
          {statePaths.map((st) => (
            <path
              key={st.id}
              d={st.d || ""}
              fill="rgba(16, 26, 46, 0.88)"
              stroke="rgba(56, 189, 248, 0.24)"
              strokeWidth={0.85 / zoom}
              strokeLinejoin="round"
            >
              <title>{st.name}</title>
            </path>
          ))}

          {/* Flight Corridor Arcs */}
          {activeRoutes.map((r) => {
            const a = airportCoordMap[r.origin]
            const b = airportCoordMap[r.destination]
            const dx = b.x - a.x
            const dy = b.y - a.y
            const curveLift = Math.min(36, Math.hypot(dx, dy) * 0.16)
            const mx = (a.x + b.x) / 2
            const my = (a.y + b.y) / 2 - curveLift
            const isHot = hoveredRoute?.route === r.route || selectedRoute === r.route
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
                onMouseEnter={() => {
                  setHoveredAirport(null)
                  setHoveredRoute(r)
                }}
                onMouseLeave={() => setHoveredRoute(null)}
                onClick={() => onSelectRoute && onSelectRoute(r.route)}
              >
                <path
                  d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                  fill="none"
                  stroke={arcColor}
                  strokeWidth={(isHot ? 2.6 : r.in_cpi_basket ? 1.5 : 0.9) / Math.sqrt(zoom)}
                  strokeOpacity={isHot ? 0.98 : r.in_cpi_basket ? 0.65 : 0.3}
                  strokeDasharray={r.in_cpi_basket ? "none" : "4 3"}
                />
              </g>
            )
          })}

          {/* All 116+ Projected Indian Airports */}
          {visibleAirports.map((pt) => {
            const isMetro = pt.hub_tier === 1
            const isHub = pt.hub_tier === 2
            const isHot = hoveredAirport?.code === pt.code
            const radius = (isMetro ? 4.4 : isHub ? 3.0 : 2.1) / Math.sqrt(zoom)
            const nodeColor = isMetro ? colors.blue : isHub ? "#34d399" : "#94a3b8"

            return (
              <g
                key={pt.code}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => {
                  setHoveredRoute(null)
                  setHoveredAirport(pt)
                }}
                onMouseLeave={() => setHoveredAirport(null)}
                onClick={() => {
                  if (onSelectAirport) onSelectAirport(pt)
                  else navigate(`/airport/${pt.code}`)
                }}
              >
                {(isMetro || isHot) && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={(isHot ? 10 : 8) / Math.sqrt(zoom)}
                    fill={isHot ? "rgba(56, 189, 248, 0.28)" : "rgba(56, 189, 248, 0.14)"}
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={radius}
                  fill={isHot ? "#fff" : nodeColor}
                  stroke={colors.bg}
                  strokeWidth={0.9 / zoom}
                />
                {(isMetro || isHot || (zoom >= 1.5 && isHub)) && (
                  <text
                    x={pt.x + 6 / Math.sqrt(zoom)}
                    y={pt.y + 3 / Math.sqrt(zoom)}
                    fill={isHot ? "#fff" : colors.textSecondary}
                    fontSize={9.5 / Math.sqrt(zoom)}
                    fontWeight={isMetro ? "700" : "500"}
                    fontFamily={fonts.mono}
                  >
                    {pt.code}
                  </text>
                )}
              </g>
            )
          })}
        </g>
      </svg>

      {/* Interactive Tooltip (Route or Airport Hub) */}
      {(hoveredRoute || hoveredAirport) && (
        <div
          style={{
            marginTop: 8,
            padding: "8px 12px",
            background: "rgba(11, 17, 32, 0.94)",
            border: `1px solid ${colors.borderStrong}`,
            borderRadius: 10,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            fontSize: 12,
          }}
        >
          {hoveredRoute ? (
            <>
              <div>
                <span style={{ fontFamily: fonts.mono, fontWeight: 700, color: colors.textPrimary }}>
                  {hoveredRoute.route}
                </span>{" "}
                <span style={{ color: colors.textMuted }}>({hoveredRoute.name})</span>
              </div>
              <div style={{ fontFamily: fonts.mono, fontWeight: 600, color: colors.blue }}>
                ₹{hoveredRoute.avg_fare?.toLocaleString("en-IN")}{" "}
                <span style={{ color: hoveredRoute.change_pct > 0 ? colors.red : colors.green }}>
                  ({hoveredRoute.change_pct > 0 ? "+" : ""}
                  {hoveredRoute.change_pct}%)
                </span>
              </div>
            </>
          ) : (
            <>
              <div>
                <span style={{ fontFamily: fonts.mono, fontWeight: 700, color: colors.blue }}>
                  {hoveredAirport.code}
                </span>{" "}
                <span style={{ color: colors.textPrimary, fontWeight: 600 }}>
                  {hoveredAirport.city}
                </span>{" "}
                <span style={{ color: colors.textMuted }}>
                  · {hoveredAirport.name} ({hoveredAirport.state_name || hoveredAirport.state})
                </span>
              </div>
              <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.green }}>
                {hoveredAirport.annual_pax > 0
                  ? `${(hoveredAirport.annual_pax / 1e6).toFixed(2)}M pax/yr · Click to inspect hub →`
                  : "Click to inspect departures →"}
              </div>
            </>
          )}
        </div>
      )}

      {/* Legend */}
      <div
        style={{
          display: "flex",
          gap: 14,
          marginTop: 8,
          fontSize: 10.5,
          color: colors.textMuted,
          justifyContent: "center",
          flexWrap: "wrap",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: colors.blue }} /> Metro Hub
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#34d399" }} /> City Hub
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#94a3b8" }} /> UDAN / Regional
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 12, height: 2, background: colors.red }} /> Rising
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 12, height: 2, background: colors.green }} /> Cooling
        </span>
      </div>
    </div>
  )
}
