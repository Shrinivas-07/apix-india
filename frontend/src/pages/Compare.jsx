import { useEffect, useState } from "react"
import { useSearchParams } from "react-router-dom"
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { fetchRouteDetail, fetchRoutes } from "../api"
import FareRangeChart from "../components/FareRangeChart"
import GlassCard from "../components/GlassCard"
import Skeleton from "../components/Skeleton"
import { colors, fonts, glass } from "../styles/theme"

function MetricRow({ label, a, b, higherIsBetter = false, format = (v) => v }) {
  const aNum = typeof a === "number" ? a : null
  const bNum = typeof b === "number" ? b : null
  const aWins = aNum !== null && bNum !== null && (higherIsBetter ? aNum > bNum : aNum < bNum)
  const bWins = aNum !== null && bNum !== null && (higherIsBetter ? bNum > aNum : bNum < aNum)

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 10, padding: "11px 0", borderBottom: `1px solid ${colors.border}` }}>
      <div style={{ textAlign: "right", fontFamily: fonts.mono, fontSize: 13.5, fontWeight: 700, color: aWins ? colors.green : colors.textPrimary }}>
        {a != null ? format(a) : "—"} {aWins && "✓"}
      </div>
      <div style={{ fontFamily: fonts.mono, fontSize: 10.5, color: colors.textMuted, textAlign: "center", padding: "0 10px" }}>{label}</div>
      <div style={{ fontFamily: fonts.mono, fontSize: 13.5, fontWeight: 700, color: bWins ? colors.green : colors.textPrimary }}>
        {bWins && "✓ "} {b != null ? format(b) : "—"}
      </div>
    </div>
  )
}

export default function Compare() {
  const [searchParams] = useSearchParams()
  const initialA = (searchParams.get("a") || "DEL-BOM").toUpperCase()
  const initialB = (searchParams.get("b") || (initialA === "DEL-BLR" ? "DEL-BOM" : "DEL-BLR")).toUpperCase()

  const [allRoutes, setAllRoutes] = useState([])
  const [routeA, setRouteA] = useState(initialA)
  const [routeB, setRouteB] = useState(initialB)
  const [detailA, setDetailA] = useState(null)
  const [detailB, setDetailB] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState("overview")

  useEffect(() => {
    fetchRoutes(true)
      .then((r) => setAllRoutes(r?.routes || []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    const [oA, dA] = routeA.split("-")
    const [oB, dB] = routeB.split("-")
    setLoading(true)
    Promise.allSettled([fetchRouteDetail(oA, dA), fetchRouteDetail(oB, dB)])
      .then(([resA, resB]) => {
        if (resA.status === "fulfilled") setDetailA(resA.value)
        if (resB.status === "fulfilled") setDetailB(resB.value)
      })
      .finally(() => setLoading(false))
  }, [routeA, routeB])

  function metric(det, key) {
    if (!det) return null
    const curve = det.lead_time_curve || []
    if (key === "t7") return curve.find((l) => l.advance_days === 7)?.avg_fare
    if (key === "t1") return curve.find((l) => l.advance_days === 1)?.avg_fare
    if (key === "t15") return curve.find((l) => l.advance_days === 15)?.avg_fare
    if (key === "min") return curve.length ? Math.min(...curve.map((l) => l.min_fare)) : null
    if (key === "max") return curve.length ? Math.max(...curve.map((l) => l.max_fare)) : null
    if (key === "savings") {
      const x1 = curve.find((l) => l.advance_days === 1)?.avg_fare
      const x15 = curve.find((l) => l.advance_days === 15)?.avg_fare
      return x1 && x15 ? Math.round(((x1 - x15) / x1) * 100) : null
    }
    if (key === "weight") return det.weight
    if (key === "dist") return det.distance_km
    return null
  }

  const combinedLead = [1, 7, 15, 30, 45].map((w) => ({
    window: `T+${w}`,
    [routeA]: detailA?.lead_time_curve?.find((l) => l.advance_days === w)?.avg_fare,
    [routeB]: detailB?.lead_time_curve?.find((l) => l.advance_days === w)?.avg_fare,
  }))

  const radarData = (() => {
    if (!detailA || !detailB) return []
    const a7 = metric(detailA, "t7") || 4000
    const b7 = metric(detailB, "t7") || 4000
    const max7 = Math.max(a7, b7) || 1
    const aSav = metric(detailA, "savings") || 15
    const bSav = metric(detailB, "savings") || 15
    const maxS = Math.max(aSav, bSav) || 1
    return [
      { metric: "Affordability", A: Math.round((1 - a7 / (max7 * 1.25)) * 100), B: Math.round((1 - b7 / (max7 * 1.25)) * 100) },
      { metric: "T+15 Saving", A: Math.round((aSav / maxS) * 100), B: Math.round((bSav / maxS) * 100) },
      { metric: "CPI Weight", A: Math.min(100, Math.round((detailA.weight || 2) * 8)), B: Math.min(100, Math.round((detailB.weight || 2) * 8)) },
      { metric: "Sample Depth", A: Math.min(100, Math.round((detailA.recent_count || 20) / 10)), B: Math.min(100, Math.round((detailB.recent_count || 20) / 10)) },
    ]
  })()

  const options = allRoutes.length
    ? allRoutes
    : [
        { route: "DEL-BOM", name: "Delhi -> Mumbai" },
        { route: "DEL-BLR", name: "Delhi -> Bengaluru" },
        { route: "BOM-BLR", name: "Mumbai -> Bengaluru" },
        { route: "DEL-CCU", name: "Delhi -> Kolkata" },
      ]

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.02em", marginBottom: 6 }}>
          Side-by-Side Corridor Comparison
        </h1>
        <p style={{ fontSize: 13.5, color: colors.textSecondary }}>
          Compare pricing curves, fare dispersion, and advance booking efficiency across any two Indian corridors.
        </p>
      </div>

      <GlassCard padding={18} style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <select value={routeA} onChange={(e) => setRouteA(e.target.value)} style={{ flex: "1 1 220px", background: colors.bg, border: `1px solid ${colors.blue}`, borderRadius: 10, padding: "11px 14px", color: colors.textPrimary, fontFamily: fonts.mono, fontWeight: 700 }}>
            {options.filter((r) => r.route !== routeB).map((r) => (
              <option key={r.route} value={r.route}>{r.route} — {r.name}</option>
            ))}
          </select>

          <span style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: 700, color: colors.blue, padding: "6px 12px", borderRadius: 8, background: "rgba(56,189,248,0.12)" }}>
            VS
          </span>

          <select value={routeB} onChange={(e) => setRouteB(e.target.value)} style={{ flex: "1 1 220px", background: colors.bg, border: `1px solid ${colors.purple}`, borderRadius: 10, padding: "11px 14px", color: colors.textPrimary, fontFamily: fonts.mono, fontWeight: 700 }}>
            {options.filter((r) => r.route !== routeA).map((r) => (
              <option key={r.route} value={r.route}>{r.route} — {r.name}</option>
            ))}
          </select>
        </div>
      </GlassCard>

      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {[
          { k: "overview", label: "Head-to-Head" },
          { k: "leadtime", label: "Elasticity Curves" },
          { k: "range",    label: "Fare Dispersion" },
          { k: "radar",    label: "Radar Profile" },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            style={{
              padding: "8px 16px",
              borderRadius: 9,
              border: `1px solid ${tab === t.k ? colors.blue : colors.border}`,
              background: tab === t.k ? "rgba(56,189,248,0.14)" : "transparent",
              color: tab === t.k ? colors.blue : colors.textSecondary,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Skeleton h={280} radius={16} />
      ) : (
        <>
          {tab === "overview" && (
            <GlassCard>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", marginBottom: 10 }}>
                <div style={{ textAlign: "right", fontFamily: fonts.mono, fontWeight: 700, color: colors.blue }}>{routeA}</div>
                <div style={{ width: 120 }} />
                <div style={{ fontFamily: fonts.mono, fontWeight: 700, color: colors.purple }}>{routeB}</div>
              </div>
              <MetricRow label="Avg Base (T+7)" a={metric(detailA, "t7")} b={metric(detailB, "t7")} format={(v) => `₹${v.toLocaleString("en-IN")}`} />
              <MetricRow label="Last-Minute (T+1)" a={metric(detailA, "t1")} b={metric(detailB, "t1")} format={(v) => `₹${v.toLocaleString("en-IN")}`} />
              <MetricRow label="Advance Saver (T+15)" a={metric(detailA, "t15")} b={metric(detailB, "t15")} format={(v) => `₹${v.toLocaleString("en-IN")}`} />
              <MetricRow label="Observed Floor" a={metric(detailA, "min")} b={metric(detailB, "min")} format={(v) => `₹${v.toLocaleString("en-IN")}`} />
              <MetricRow label="Advance Savings %" a={metric(detailA, "savings")} b={metric(detailB, "savings")} higherIsBetter format={(v) => `${v}%`} />
              <MetricRow label="Sector Distance" a={metric(detailA, "dist")} b={metric(detailB, "dist")} format={(v) => `${v} km`} />
              <MetricRow label="CPI Weight" a={metric(detailA, "weight")} b={metric(detailB, "weight")} higherIsBetter format={(v) => `${v}%`} />
            </GlassCard>
          )}

          {tab === "leadtime" && (
            <GlassCard>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
                Lead-Time Elasticity Overlay
              </div>
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={combinedLead} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                  <XAxis dataKey="window" tick={{ fontSize: 11, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} />
                  <YAxis tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} />
                  <Tooltip formatter={(v, n) => [`₹${Math.round(v).toLocaleString("en-IN")}`, n]} contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
                  <Legend />
                  <Line type="monotone" dataKey={routeA} stroke={colors.blue} strokeWidth={2.5} />
                  <Line type="monotone" dataKey={routeB} stroke={colors.purple} strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            </GlassCard>
          )}

          {tab === "range" && (
            <div className="grid-equal-2">
              <GlassCard style={{ borderTop: `2px solid ${colors.blue}` }}>
                <div style={{ fontFamily: fonts.mono, fontWeight: 700, color: colors.blue, marginBottom: 12 }}>{routeA}</div>
                <FareRangeChart data={detailA?.lead_time_curve || []} height={240} />
              </GlassCard>
              <GlassCard style={{ borderTop: `2px solid ${colors.purple}` }}>
                <div style={{ fontFamily: fonts.mono, fontWeight: 700, color: colors.purple, marginBottom: 12 }}>{routeB}</div>
                <FareRangeChart data={detailB?.lead_time_curve || []} height={240} />
              </GlassCard>
            </div>
          )}

          {tab === "radar" && (
            <GlassCard>
              <ResponsiveContainer width="100%" height={330}>
                <RadarChart data={radarData}>
                  <PolarGrid stroke="rgba(148,163,184,0.12)" />
                  <PolarAngleAxis dataKey="metric" tick={{ fontSize: 12, fill: colors.textSecondary }} />
                  <Radar name={routeA} dataKey="A" stroke={colors.blue} fill={colors.blue} fillOpacity={0.22} />
                  <Radar name={routeB} dataKey="B" stroke={colors.purple} fill={colors.purple} fillOpacity={0.22} />
                  <Legend />
                  <Tooltip contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
                </RadarChart>
              </ResponsiveContainer>
            </GlassCard>
          )}
        </>
      )}
    </div>
  )
}
