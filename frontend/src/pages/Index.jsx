import { useEffect, useState } from "react"
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  fetchAnomalies,
  fetchIndexHistory,
  fetchLatestIndex,
  fetchRoutes,
  getIndexCsvExportUrl,
} from "../api"
import GlassCard from "../components/GlassCard"
import { IconDownload, IconSparkles } from "../components/Icons"
import LiveBadge from "../components/LiveBadge"
import Skeleton from "../components/Skeleton"
import StatCard from "../components/StatCard"
import { colors, fonts, glass } from "../styles/theme"

const RANGES = [
  { label: "1W", days: 7 },
  { label: "1M", days: 30 },
  { label: "3M", days: 90 },
  { label: "All", days: 365 },
]

function IndexTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const val = payload[0]?.value
  return (
    <div style={{ ...glass.strong, padding: "10px 14px", borderRadius: 12 }}>
      <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, marginBottom: 4 }}>{label}</div>
      <div style={{ fontFamily: fonts.mono, fontSize: 20, fontWeight: 700, color: colors.textPrimary }}>{val?.toFixed(2)}</div>
      <div style={{ fontFamily: fonts.mono, fontSize: 11, marginTop: 3, color: val > 100 ? colors.red : colors.green }}>
        {val > 100 ? `▲ ${(val - 100).toFixed(2)} above base` : `▼ ${(100 - val).toFixed(2)} below base`}
      </div>
    </div>
  )
}

export default function IndexPage() {
  const [loading, setLoading] = useState(true)
  const [latest, setLatest] = useState(null)
  const [history, setHistory] = useState([])
  const [routes, setRoutes] = useState([])
  const [anomalies, setAnomalies] = useState([])
  const [range, setRange] = useState(30)
  const [chartType, setChartType] = useState("area")

  useEffect(() => {
    Promise.allSettled([
      fetchLatestIndex(),
      fetchIndexHistory(365),
      fetchRoutes(false),
      fetchAnomalies(90),
    ])
      .then(([l, h, r, a]) => {
        if (l.status === "fulfilled") setLatest(l.value)
        if (h.status === "fulfilled") setHistory(h.value?.history || [])
        if (r.status === "fulfilled") setRoutes(r.value?.routes || [])
        if (a.status === "fulfilled") setAnomalies(a.value?.anomalies || [])
      })
      .finally(() => setLoading(false))
  }, [])

  const apix = latest?.apix_value ?? 100
  const sliced = history.slice(-range)
  const prev = history.slice(-range * 2, -range)

  const chartData = sliced.map((h, i) => ({
    date: h.index_date?.slice(5) ?? "",
    apix: h.apix_value,
    prevPeriod: prev[i]?.apix_value ?? null,
  }))

  const vals = sliced.map((h) => h.apix_value)
  const highest = vals.length ? Math.max(...vals) : 0
  const lowest = vals.length ? Math.min(...vals) : 0
  const avgVal = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
  const volatility =
    vals.length > 1
      ? +Math.sqrt(vals.reduce((s, v) => s + Math.pow(v - avgVal, 2), 0) / vals.length).toFixed(2)
      : 0

  const breakdown = latest?.route_breakdown?.length
    ? latest.route_breakdown
    : routes.map((r) => ({
        route: r.route,
        name: r.name,
        weight: r.weight,
        today_fare: r.avg_fare,
        base_fare: r.prev_fare || r.avg_fare,
        change_pct: r.change_pct,
        route_index: r.prev_fare ? +((r.avg_fare / r.prev_fare) * 100).toFixed(2) : 100,
        contribution: +(((r.weight || 10) / 100) * 100).toFixed(2),
      }))

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16, marginBottom: 24 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.02em" }}>
              FareSync National Price Index
            </h1>
            <LiveBadge label="LASPEYRES CPI" />
          </div>
          <p style={{ fontSize: 13.5, color: colors.textSecondary, maxWidth: 560 }}>
            DGCA passenger-weighted airfare index across 8 core sectors · T+7 window · Base period = 100.
          </p>
        </div>

        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <a
            href={getIndexCsvExportUrl(365)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "10px 16px",
              borderRadius: 10,
              background: "rgba(56,189,248,0.12)",
              border: "1px solid rgba(56,189,248,0.3)",
              color: colors.blue,
              fontFamily: fonts.mono,
              fontSize: 12,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            <IconDownload size={14} />
            Export CSV
          </a>

          <GlassCard padding="12px 20px" style={{ borderTop: `2px solid ${apix > 100 ? colors.red : colors.green}`, textAlign: "center" }}>
            <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>
              Latest ({latest?.index_date || "—"})
            </div>
            <div style={{ fontFamily: fonts.mono, fontSize: 30, fontWeight: 700, color: colors.textPrimary }}>
              {loading ? "—" : apix.toFixed(2)}
            </div>
          </GlassCard>
        </div>
      </div>

      {/* Stat Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 22 }}>
        <StatCard label="Period High" value={loading ? "—" : highest.toFixed(2)} sub={`Last ${range}d`} accentColor={colors.red} loading={loading} />
        <StatCard label="Period Low" value={loading ? "—" : lowest.toFixed(2)} sub={`Last ${range}d`} accentColor={colors.green} loading={loading} />
        <StatCard label="Period Mean" value={loading ? "—" : avgVal.toFixed(2)} sub="Rolling avg" accentColor={colors.blue} loading={loading} />
        <StatCard label="Volatility (σ)" value={loading ? "—" : volatility} sub="Index point std dev" accentColor={colors.amber} loading={loading} />
        <StatCard label="Observations" value={loading ? "—" : sliced.length} sub="Index days plotted" accentColor={colors.purple} loading={loading} />
      </div>

      {/* Main Chart */}
      <GlassCard style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
          <div>
            <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary }}>
              FareSync Historical Time-Series
            </div>
            <div style={{ fontSize: 12, color: colors.textSecondary }}>Solid = selected range · Dashed = prior comparison period</div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {["area", "line", "bar"].map((t) => (
              <button
                key={t}
                onClick={() => setChartType(t)}
                style={{
                  padding: "5px 10px",
                  borderRadius: 7,
                  border: `1px solid ${chartType === t ? colors.blue : colors.border}`,
                  background: chartType === t ? "rgba(56,189,248,0.12)" : "transparent",
                  color: chartType === t ? colors.blue : colors.textMuted,
                  fontFamily: fonts.mono,
                  fontSize: 11,
                  textTransform: "uppercase",
                  cursor: "pointer",
                }}
              >
                {t}
              </button>
            ))}
            {RANGES.map((r) => (
              <button
                key={r.label}
                onClick={() => setRange(r.days)}
                style={{
                  padding: "5px 11px",
                  borderRadius: 7,
                  border: "none",
                  background: range === r.days ? colors.blue : "rgba(255,255,255,0.05)",
                  color: range === r.days ? "#060911" : colors.textSecondary,
                  fontFamily: fonts.mono,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <Skeleton h={300} radius={10} />
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={chartData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="idxArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={colors.blue} stopOpacity={0.28} />
                  <stop offset="95%" stopColor={colors.blue} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
              <YAxis domain={["auto", "auto"]} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
              <Tooltip content={<IndexTooltip />} />
              <ReferenceLine y={100} stroke={colors.textMuted} strokeDasharray="4 4" />
              {chartType === "bar" && <Bar dataKey="apix" fill={colors.blue} radius={[4, 4, 0, 0]} />}
              {chartType === "line" && <Line type="monotone" dataKey="apix" stroke={colors.blue} strokeWidth={2.5} dot={false} />}
              {chartType === "area" && <Area type="monotone" dataKey="apix" stroke={colors.blue} strokeWidth={2.5} fill="url(#idxArea)" dot={false} />}
              {chartType !== "bar" && <Line type="monotone" dataKey="prevPeriod" stroke={colors.textMuted} strokeWidth={1} strokeDasharray="4 4" dot={false} />}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </GlassCard>

      {/* AI Anomaly Sentinel + Route Decomposition */}
      <div className="grid-equal-2" style={{ marginBottom: 20 }}>
        <GlassCard>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <IconSparkles size={15} color={colors.amber} />
            <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary }}>
              AI Anomaly Sentinel (Z-Score Events)
            </div>
          </div>
          {anomalies.length === 0 ? (
            <div style={{ fontSize: 12.5, color: colors.textMuted }}>No significant statistical shocks detected in window.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              {anomalies.slice(0, 5).map((a, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 10,
                    background: "rgba(255,255,255,0.025)",
                    borderLeft: `3px solid ${a.classification === "SURGE_SPIKE" ? colors.red : colors.green}`,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontFamily: fonts.mono, fontSize: 11, marginBottom: 3 }}>
                    <span style={{ color: colors.textPrimary, fontWeight: 700 }}>{a.index_date}</span>
                    <span style={{ color: a.pct_move > 0 ? colors.red : colors.green }}>
                      {a.pct_move > 0 ? "+" : ""}
                      {a.pct_move}% (Z={a.z_score})
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: colors.textSecondary }}>{a.summary}</div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard>
          <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
            Sector Contribution Breakdown
          </div>
          <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 12 }}>
            Weighted index points contributed by each basket corridor
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={breakdown} layout="vertical" margin={{ top: 0, right: 10, left: 6, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
              <XAxis type="number" tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="route" width={68} tick={{ fontSize: 11, fill: colors.textSecondary, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
              <Bar dataKey="contribution" radius={[0, 4, 4, 0]}>
                {breakdown.map((entry, idx) => (
                  <Cell key={idx} fill={(entry.change_pct || 0) > 0 ? colors.red : colors.green} fillOpacity={0.85} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </GlassCard>
      </div>

      {/* Table */}
      <GlassCard>
        <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
          Route-Level Laspeyres Index Detail
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>
                {["Corridor", "Sector Name", "Weight", "Today Avg", "Route Index", "Change %", "Contribution"].map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: "10px 12px",
                      textAlign: "left",
                      fontFamily: fonts.mono,
                      fontSize: 10,
                      color: colors.textMuted,
                      textTransform: "uppercase",
                      borderBottom: `1px solid ${colors.border}`,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {breakdown.map((r) => {
                const up = (r.change_pct || 0) > 0
                return (
                  <tr key={r.route} style={{ borderBottom: `1px solid ${colors.border}` }}>
                    <td style={{ padding: "12px", fontFamily: fonts.mono, fontWeight: 700, color: colors.blue }}>{r.route}</td>
                    <td style={{ padding: "12px", color: colors.textSecondary }}>{r.name}</td>
                    <td style={{ padding: "12px", fontFamily: fonts.mono, color: colors.textPrimary }}>{r.weight}%</td>
                    <td style={{ padding: "12px", fontFamily: fonts.mono, fontWeight: 700, color: colors.textPrimary }}>
                      ₹{(r.today_fare || 0).toLocaleString("en-IN")}
                    </td>
                    <td style={{ padding: "12px", fontFamily: fonts.mono, color: colors.textPrimary }}>{r.route_index}</td>
                    <td style={{ padding: "12px", fontFamily: fonts.mono, fontWeight: 700, color: up ? colors.red : colors.green }}>
                      {up ? "+" : ""}
                      {r.change_pct}%
                    </td>
                    <td style={{ padding: "12px", fontFamily: fonts.mono, color: colors.textSecondary }}>{r.contribution} pts</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  )
}
