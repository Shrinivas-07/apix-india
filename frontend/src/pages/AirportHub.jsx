import { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { fetchAirportHub, fetchAirports } from "../api"
import GlassCard from "../components/GlassCard"
import LiveBadge from "../components/LiveBadge"
import Skeleton from "../components/Skeleton"
import StatCard from "../components/StatCard"
import { colors, fonts } from "../styles/theme"

export default function AirportHub() {
  const { iata } = useParams()
  const navigate = useNavigate()
  const activeCode = (iata || "DEL").toUpperCase()

  const [loading, setLoading] = useState(true)
  const [hub, setHub] = useState(null)
  const [airports, setAirports] = useState([])
  const [apQuery, setApQuery] = useState("")

  useEffect(() => {
    fetchAirports({ scheduledOnly: true, limit: 200 })
      .then((res) => setAirports(res?.airports || []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    setLoading(true)
    fetchAirportHub(activeCode)
      .then(setHub)
      .catch(() => setHub(null))
      .finally(() => setLoading(false))
  }, [activeCode])

  const filteredPick = airports
    .filter((a) => {
      if (!apQuery.trim()) return a.hub_tier <= 2
      const q = apQuery.toLowerCase()
      return (
        a.iata.toLowerCase().includes(q) ||
        (a.city || "").toLowerCase().includes(q) ||
        (a.state_name || "").toLowerCase().includes(q)
      )
    })
    .slice(0, 14)

  const ap = hub?.airport
  const corridors = hub?.outbound_corridors || []
  const fleet = hub?.fleet_mix || []
  const history = (hub?.monthly_traffic_history || []).slice(-60)

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 14, marginBottom: 20 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
            <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary }}>
              {ap ? `${ap.iata} — ${ap.city} Hub` : `${activeCode} Airport Hub`}
            </h1>
            <LiveBadge label={`TIER ${ap?.hub_tier || 1}`} color={ap?.hub_tier === 1 ? colors.blue : colors.green} />
          </div>
          <p style={{ fontSize: 13.5, color: colors.textSecondary }}>
            {ap ? `${ap.name} · ${ap.state_name} · ${ap.region} Region` : "All-India Airport Network Explorer"}
          </p>
        </div>

        <input
          value={apQuery}
          onChange={(e) => setApQuery(e.target.value)}
          placeholder="Jump to any Indian airport (AYJ, BOM, HGI, GOX)..."
          style={{
            minWidth: 260,
            background: colors.bgSecondary,
            border: `1px solid ${colors.borderStrong}`,
            borderRadius: 10,
            padding: "9px 14px",
            color: colors.textPrimary,
            fontSize: 13,
            outline: "none",
          }}
        />
      </div>

      {/* Quick Indian Airport Switcher Pills */}
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 22 }}>
        {filteredPick.map((item) => {
          const active = item.iata === activeCode
          return (
            <button
              key={item.iata}
              onClick={() => navigate(`/airport/${item.iata}`)}
              style={{
                padding: "6px 11px",
                borderRadius: 9,
                border: `1px solid ${active ? colors.blue : colors.border}`,
                background: active ? "rgba(56,189,248,0.16)" : "rgba(255,255,255,0.03)",
                color: active ? colors.blue : colors.textSecondary,
                fontFamily: fonts.mono,
                fontSize: 11.5,
                fontWeight: active ? 700 : 500,
                cursor: "pointer",
              }}
            >
              {item.iata} · {item.city}
            </button>
          )
        })}
      </div>

      {loading ? (
        <Skeleton h={280} radius={16} />
      ) : !hub ? (
        <GlassCard>
          <div style={{ color: colors.textSecondary }}>Airport {activeCode} details not found.</div>
        </GlassCard>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))", gap: 12, marginBottom: 20 }}>
            <StatCard
              label="Annual DGCA Traffic"
              value={ap.annual_pax > 0 ? `${(ap.annual_pax / 1e6).toFixed(2)}M` : "Regional"}
              sub="Trailing 12 months"
              accentColor={colors.blue}
            />
            <StatCard
              label="Active Corridors"
              value={hub.outbound_corridor_count}
              sub="Direct DGCA destinations"
              accentColor={colors.green}
            />
            <StatCard
              label="Airport Elevation"
              value={ap.elevation_ft ? `${ap.elevation_ft} ft` : "—"}
              sub={`${ap.latitude}°N, ${ap.longitude}°E`}
              accentColor={colors.purple}
            />
            <StatCard
              label="Avg Departure Fee"
              value={`₹${ap.dep_fee_inr}`}
              sub="UDF + ASF benchmark"
              accentColor={colors.amber}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: 18, marginBottom: 22 }}>
            {/* 5-Year Monthly Traffic Trend */}
            <GlassCard>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
                DGCA Monthly Airport Footfall ({ap.iata})
              </div>
              <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 14 }}>
                Verified official monthly passenger volume from DGCA / AAI statistics
              </div>
              {history.length ? (
                <ResponsiveContainer width="100%" height={230}>
                  <AreaChart data={history}>
                    <defs>
                      <linearGradient id="hubGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={colors.blue} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={colors.blue} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(148,163,184,0.08)" vertical={false} />
                    <XAxis dataKey="ym" tick={{ fill: colors.textMuted, fontSize: 10 }} minTickGap={24} />
                    <YAxis
                      tick={{ fill: colors.textMuted, fontSize: 10 }}
                      tickFormatter={(v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : `${Math.round(v / 1e3)}k`)}
                    />
                    <Tooltip
                      contentStyle={{ background: colors.bgSecondary, border: `1px solid ${colors.borderStrong}`, borderRadius: 10 }}
                      formatter={(val) => [Number(val).toLocaleString("en-IN"), "Passengers"]}
                    />
                    <Area type="monotone" dataKey="passengers" stroke={colors.blue} fill="url(#hubGrad)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ padding: 40, textAlign: "center", color: colors.textMuted, fontSize: 13 }}>
                  No monthly DGCA time-series reported yet for {ap.iata} (new / UDAN airfield).
                </div>
              )}
            </GlassCard>

            {/* Observed Aircraft Fleet Mix */}
            <GlassCard>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
                Observed Aircraft Fleet & Carrier Presence
              </div>
              <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 14 }}>
                Equipment models extracted from live expanded flight cards out of {ap.iata}
              </div>
              {fleet.length ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {fleet.map((f) => (
                    <div
                      key={f.aircraft_type}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "9px 12px",
                        background: "rgba(255,255,255,0.03)",
                        border: `1px solid ${colors.border}`,
                        borderRadius: 10,
                      }}
                    >
                      <span style={{ fontFamily: fonts.mono, fontSize: 12.5, color: colors.textPrimary }}>
                        ✈ {f.aircraft_type}
                      </span>
                      <div style={{ fontFamily: fonts.mono, fontSize: 11.5, color: colors.blue }}>
                        {f.flights} flights · from ₹{f.min_fare?.toLocaleString("en-IN")}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ padding: 28, color: colors.textSecondary, fontSize: 13, lineHeight: 1.6 }}>
                  No recent expanded aircraft scrape cached for {ap.iata} yet. Search any route departing{" "}
                  <strong>{ap.iata}</strong> on the Search page and click{" "}
                  <span style={{ color: colors.blue }}>Fetch Live Flights</span> to extract live Airbus/Boeing equipment details.
                </div>
              )}
            </GlassCard>
          </div>

          {/* All Outbound Corridors Table */}
          <GlassCard>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
              <div>
                <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary }}>
                  All Departing Corridors from {ap.iata} ({corridors.length})
                </div>
                <div style={{ fontSize: 12, color: colors.textMuted }}>
                  Ranked by DGCA annual passenger demand · Click any destination to search exact dates
                </div>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(265px, 100%), 1fr))", gap: 10 }}>
              {corridors.map((c) => (
                <div
                  key={c.route}
                  className="surface-card"
                  onClick={() => navigate(`/search?from=${c.origin}&to=${c.destination}`)}
                  style={{
                    padding: "12px 14px",
                    borderRadius: 12,
                    border: `1px solid ${colors.border}`,
                    background: "rgba(255,255,255,0.025)",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <span style={{ fontFamily: fonts.mono, fontSize: 15, fontWeight: 700, color: colors.textPrimary }}>
                      {c.origin} → {c.destination}
                    </span>
                    <span style={{ fontFamily: fonts.mono, fontSize: 12.5, fontWeight: 700, color: c.min_fare ? colors.green : colors.textMuted }}>
                      {c.min_fare ? `₹${c.min_fare.toLocaleString("en-IN")}` : "Fetch Live →"}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 4 }}>
                    {c.dest_city} · {c.distance_km} km
                  </div>
                  <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>
                    DGCA {(c.dgca_annual_pax / 1000).toFixed(0)}k pax/yr
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>
        </>
      )}
    </div>
  )
}
