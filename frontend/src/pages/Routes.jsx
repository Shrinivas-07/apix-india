import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { fetchRoutes } from "../api"
import DataOriginBadge from "../components/DataOriginBadge"
import GlassCard from "../components/GlassCard"
import LiveBadge from "../components/LiveBadge"
import Skeleton from "../components/Skeleton"
import { colors, fonts } from "../styles/theme"

const SORT_OPTIONS = [
  { label: "CPI Weight ↓", key: "weight", dir: -1 },
  { label: "Fare ↓", key: "avg_fare", dir: -1 },
  { label: "Fare ↑", key: "avg_fare", dir: 1 },
  { label: "Change ↓", key: "change_pct", dir: -1 },
  { label: "Route A–Z", key: "route", dir: 1 },
]

export default function RoutesPage() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [routes, setRoutes] = useState([])
  const [search, setSearch] = useState("")
  const [region, setRegion] = useState("All")
  const [cpiOnly, setCpiOnly] = useState(false)
  const [sortIdx, setSortIdx] = useState(0)

  useEffect(() => {
    fetchRoutes(true)
      .then((res) => setRoutes(res?.routes || []))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const regions = ["All", ...new Set(routes.map((r) => r.region).filter(Boolean))]
  const sort = SORT_OPTIONS[sortIdx]

  const filtered = routes
    .filter((r) => {
      if (cpiOnly && !r.in_cpi_basket) return false
      if (region !== "All" && r.region !== region) return false
      if (search.trim()) {
        const q = search.toLowerCase()
        return r.route.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)
      }
      return true
    })
    .sort((a, b) => {
      const va = a[sort.key] ?? 0
      const vb = b[sort.key] ?? 0
      if (sort.key === "route") return String(va).localeCompare(String(vb)) * sort.dir
      return (va - vb) * sort.dir
    })

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 14, marginBottom: 24 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.02em" }}>
              Pan-India Corridor Matrix
            </h1>
            <LiveBadge label={`${routes.length} CORRIDORS`} />
          </div>
          <p style={{ fontSize: 13.5, color: colors.textSecondary }}>
            8 official DGCA-weighted CPI sectors + 12 extended leisure & Tier-2 corridors with fare-per-km efficiency.
          </p>
        </div>
      </div>

      {/* Filters */}
      <GlassCard padding={16} style={{ marginBottom: 22 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by airport code or city (e.g. DEL, Goa, BLR)..."
            style={{
              flex: "1 1 220px",
              background: colors.bg,
              border: `1px solid ${colors.borderStrong}`,
              borderRadius: 10,
              padding: "9px 12px",
              color: colors.textPrimary,
              fontSize: 13,
              outline: "none",
            }}
          />

          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            style={{
              background: colors.bg,
              border: `1px solid ${colors.borderStrong}`,
              borderRadius: 10,
              padding: "9px 12px",
              color: colors.textPrimary,
              fontSize: 12.5,
            }}
          >
            {regions.map((rg) => (
              <option key={rg} value={rg}>{rg}</option>
            ))}
          </select>

          <select
            value={sortIdx}
            onChange={(e) => setSortIdx(Number(e.target.value))}
            style={{
              background: colors.bg,
              border: `1px solid ${colors.borderStrong}`,
              borderRadius: 10,
              padding: "9px 12px",
              color: colors.textPrimary,
              fontSize: 12.5,
            }}
          >
            {SORT_OPTIONS.map((o, idx) => (
              <option key={o.label} value={idx}>{o.label}</option>
            ))}
          </select>

          <button
            onClick={() => setCpiOnly((v) => !v)}
            style={{
              padding: "9px 14px",
              borderRadius: 10,
              border: `1px solid ${cpiOnly ? colors.blue : colors.borderStrong}`,
              background: cpiOnly ? "rgba(56,189,248,0.14)" : "transparent",
              color: cpiOnly ? colors.blue : colors.textSecondary,
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {cpiOnly ? "✓ CPI Basket Only" : "Show All Corridors"}
          </button>
        </div>
      </GlassCard>

      {loading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(275px, 100%), 1fr))", gap: 14 }}>
          {[...Array(8)].map((_, i) => (
            <Skeleton key={i} h={195} radius={16} />
          ))}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(275px, 100%), 1fr))", gap: 14 }}>
          {filtered.map((route) => {
            const up = route.change_pct > 0
            return (
              <GlassCard
                key={route.route}
                onClick={() => navigate(`/route/${route.route}`)}
                style={{
                  borderTop: `2px solid ${route.in_cpi_basket ? colors.blue : colors.borderStrong}`,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <span style={{ fontFamily: fonts.mono, fontSize: 18, fontWeight: 800, color: colors.textPrimary }}>
                      {route.route.replace("-", " → ")}
                    </span>
                    <DataOriginBadge origin={route.data_origin} />
                  </div>
                  <div style={{ fontSize: 12.5, color: colors.textSecondary, marginBottom: 12 }}>
                    {route.name} · {route.distance_km} km
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 24, fontWeight: 700, color: colors.textPrimary }}>
                        ₹{route.avg_fare?.toLocaleString("en-IN")}
                      </div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>
                        ₹{route.fare_per_km}/km · {route.sample_count} samples
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontFamily: fonts.mono, fontSize: 13, fontWeight: 700, color: up ? colors.red : colors.green }}>
                        {up ? "▲" : "▼"} {Math.abs(route.change_pct)}%
                      </div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>
                        {route.weight}% wt
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, paddingTop: 10, borderTop: `1px solid ${colors.border}` }}>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      navigate(`/route/${route.route}`)
                    }}
                    style={{
                      flex: 1,
                      padding: "7px 10px",
                      borderRadius: 8,
                      border: `1px solid ${colors.borderStrong}`,
                      background: "rgba(255,255,255,0.03)",
                      color: colors.textPrimary,
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Open Terminal
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      navigate(`/compare?a=${route.route}`)
                    }}
                    style={{
                      padding: "7px 10px",
                      borderRadius: 8,
                      border: "1px solid rgba(56,189,248,0.28)",
                      background: "rgba(56,189,248,0.10)",
                      color: colors.blue,
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Compare
                  </button>
                </div>
              </GlassCard>
            )
          })}
        </div>
      )}
    </div>
  )
}
