import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { fetchDgcaOverview } from "../api"
import GlassCard from "../components/GlassCard"
import LiveBadge from "../components/LiveBadge"
import Skeleton from "../components/Skeleton"
import StatCard from "../components/StatCard"
import { colors, fonts, glass } from "../styles/theme"

export default function DgcaStats() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState(null)

  useEffect(() => {
    fetchDgcaOverview()
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const systemTrend = data?.monthly_system_trend || []
  const latestPt = systemTrend[systemTrend.length - 1]
  const carriers = data?.carrier_market_share || []
  const atfSeries = data?.atf_series || []
  const latestAtf = atfSeries[atfSeries.length - 1]
  const topAirports = data?.top_airports || []
  const topCorridors = data?.top_corridors || []

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
          <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.02em" }}>
            10+ Year DGCA & Fuel Macro Intelligence
          </h1>
          <LiveBadge label="2015–2026 GOVT DATA" color={colors.green} />
        </div>
        <p style={{ fontSize: 13.5, color: colors.textSecondary }}>
          Official domestic traffic, carrier load factors (PLF), airport throughput, and India ATF jet fuel cost benchmarks driving our ML models.
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))", gap: 12, marginBottom: 22 }}>
        <StatCard
          label="Latest Monthly Domestic Pax"
          value={loading ? "—" : latestPt ? `${(latestPt.passengers / 1e6).toFixed(2)}M` : "—"}
          sub={data?.latest_period ? `Period: ${data.latest_period}` : "DGCA official monthly"}
          accentColor={colors.blue}
          loading={loading}
        />
        <StatCard
          label="System Avg Load Factor"
          value={loading ? "—" : latestPt ? `${latestPt.avg_plf}%` : "—"}
          sub="Passenger capacity utilization"
          accentColor={colors.green}
          loading={loading}
        />
        <StatCard
          label="Months Analysed"
          value={loading ? "—" : data?.months_covered || 0}
          sub="11+ years continuous history"
          accentColor={colors.purple}
          loading={loading}
        />
        <StatCard
          label="ATF Parity Benchmark"
          value={loading ? "—" : latestAtf ? `₹${Math.round(latestAtf.atf_inr_per_kl).toLocaleString("en-IN")}` : "—"}
          sub={latestAtf ? `per kL @ Brent $${latestAtf.brent_usd}` : "India macro proxy"}
          accentColor={colors.amber}
          loading={loading}
        />
      </div>

      {loading ? (
        <Skeleton h={320} radius={16} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* 11-Year System Traffic + PLF */}
          <GlassCard>
            <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
              India Scheduled Domestic Passengers & Load Factor (2015–2026)
            </div>
            <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 14 }}>
              Captures long-term structural growth, COVID collapse, festival cycles, and post-pandemic capacity tightening
            </div>
            <ResponsiveContainer width="100%" height={290}>
              <ComposedChart data={systemTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" />
                <XAxis dataKey="ym" minTickGap={36} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} />
                <YAxis
                  yAxisId="pax"
                  tickFormatter={(v) => `${(v / 1e6).toFixed(1)}M`}
                  tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }}
                />
                <YAxis
                  yAxisId="plf"
                  orientation="right"
                  domain={[40, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 10, fill: colors.amber, fontFamily: fonts.mono }}
                />
                <Tooltip contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
                <Legend />
                <Area yAxisId="pax" type="monotone" dataKey="passengers" name="Domestic Passengers" stroke={colors.blue} fill="rgba(56,189,248,0.18)" strokeWidth={2} />
                <Line yAxisId="plf" type="monotone" dataKey="avg_plf" name="Avg PLF (%)" stroke={colors.amber} dot={false} strokeWidth={1.8} />
              </ComposedChart>
            </ResponsiveContainer>
          </GlassCard>

          {/* Airline Market Share + ATF Series */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: 18 }}>
            <GlassCard>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
                Carrier Market Share & Load Factor ({data?.latest_period})
              </div>
              <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 14 }}>
                DGCA scheduled domestic carrier split
              </div>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={carriers.slice(0, 7)} layout="vertical" margin={{ left: 16, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                  <XAxis type="number" tickFormatter={(v) => `${v}%`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} />
                  <YAxis type="category" dataKey="airline" width={115} tick={{ fontSize: 11, fill: colors.textSecondary }} />
                  <Tooltip contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
                  <Bar dataKey="market_share_pct" name="Share %" radius={[0, 5, 5, 0]}>
                    {carriers.slice(0, 7).map((entry, idx) => (
                      <Cell key={entry.airline} fill={idx === 0 ? colors.blue : idx === 1 ? colors.purple : colors.green} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </GlassCard>

            <GlassCard>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
                India ATF Jet Fuel Parity Benchmark (2015–2026)
              </div>
              <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 14 }}>
                Brent Crude × USD/INR parity model (INR per Kiloliter)
              </div>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={atfSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                  <XAxis dataKey="price_date" minTickGap={36} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} />
                  <YAxis tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} />
                  <Tooltip contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
                  <Area type="monotone" dataKey="atf_inr_per_kl" name="ATF (INR/kL)" stroke={colors.amber} fill="rgba(245,158,11,0.18)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </GlassCard>
          </div>

          {/* Top 25 Indian Airports & Top 30 Corridors */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: 18 }}>
            <GlassCard>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>
                Busiest Indian Airports (Click to Inspect Hub)
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 7, maxHeight: 400, overflowY: "auto" }}>
                {topAirports.map((a, idx) => (
                  <div
                    key={a.iata}
                    onClick={() => navigate(`/airport/${a.iata}`)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "8px 12px",
                      borderRadius: 9,
                      border: `1px solid ${colors.border}`,
                      background: "rgba(255,255,255,0.025)",
                      cursor: "pointer",
                    }}
                  >
                    <div>
                      <span style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginRight: 8 }}>#{idx + 1}</span>
                      <span style={{ fontFamily: fonts.mono, fontWeight: 700, color: colors.blue, marginRight: 8 }}>{a.iata}</span>
                      <span style={{ fontSize: 12.5, fontWeight: 600, color: colors.textPrimary }}>{a.city}</span>
                      <span style={{ fontSize: 11, color: colors.textMuted }}> · {a.state_name}</span>
                    </div>
                    <span style={{ fontFamily: fonts.mono, fontSize: 11.5, color: colors.green }}>
                      {(a.annual_pax / 1e6).toFixed(2)}M/yr
                    </span>
                  </div>
                ))}
              </div>
            </GlassCard>

            <GlassCard>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>
                Top Domestic Corridors by DGCA Annual Demand
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 7, maxHeight: 400, overflowY: "auto" }}>
                {topCorridors.map((c, idx) => (
                  <div
                    key={`${c.origin}-${c.destination}`}
                    onClick={() => navigate(`/search?from=${c.origin}&to=${c.destination}`)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "8px 12px",
                      borderRadius: 9,
                      border: `1px solid ${colors.border}`,
                      background: "rgba(255,255,255,0.025)",
                      cursor: "pointer",
                    }}
                  >
                    <div>
                      <span style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginRight: 8 }}>#{idx + 1}</span>
                      <span style={{ fontFamily: fonts.mono, fontWeight: 700, color: colors.textPrimary }}>
                        {c.origin} → {c.destination}
                      </span>
                      <span style={{ fontSize: 11.5, color: colors.textSecondary, marginLeft: 8 }}>
                        {c.origin_city} – {c.dest_city}
                      </span>
                    </div>
                    <span style={{ fontFamily: fonts.mono, fontSize: 11.5, color: colors.blue }}>
                      {(c.dgca_annual_pax / 1e6).toFixed(2)}M · {c.distance_km}km
                    </span>
                  </div>
                ))}
              </div>
            </GlassCard>
          </div>
        </div>
      )}
    </div>
  )
}
