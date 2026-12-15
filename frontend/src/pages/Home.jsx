import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  fetchDailyAiBrief,
  fetchIndexHistory,
  fetchLatestIndex,
  fetchLiveFeed,
  fetchRoutes,
  fetchSearchFares,
  fetchStats,
} from "../api"
import AirportPicker from "../components/AirportPicker"
import AnimatedNumber from "../components/AnimatedNumber"
import BookingPanel from "../components/BookingPanel"
import DataOriginBadge from "../components/DataOriginBadge"
import FlightRow from "../components/FlightRow"
import GlassCard from "../components/GlassCard"
import {
  IconActivity,
  IconPlane,
  IconSearch,
  IconSparkles,
  IconSwap,
  IconTrendDown,
  IconTrendUp,
} from "../components/Icons"
import IndiaAirMap from "../components/IndiaAirMap"
import LiveBadge from "../components/LiveBadge"
import Skeleton from "../components/Skeleton"
import StatCard from "../components/StatCard"
import useLiveData from "../hooks/useLiveData"
import { colors, fonts, glass } from "../styles/theme"

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const value = payload[0]?.value
  const prev = payload[1]?.value
  const delta = value && prev ? (value - prev).toFixed(1) : null
  return (
    <div style={{ ...glass.strong, padding: "10px 14px", borderRadius: 12, minWidth: 155 }}>
      <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, marginBottom: 4 }}>{label}</div>
      <div style={{ fontFamily: fonts.mono, fontSize: 18, fontWeight: 700, color: colors.textPrimary }}>
        Fare Index {value?.toFixed(2)}
      </div>
      {delta && (
        <div style={{ fontFamily: fonts.mono, fontSize: 11, marginTop: 3, color: Number(delta) > 0 ? colors.red : colors.green }}>
          {Number(delta) > 0 ? "▲" : "▼"} {Math.abs(Number(delta))} vs prior period
        </div>
      )}
    </div>
  )
}

export default function Home({ onOpenCopilot }) {
  const navigate = useNavigate()
  const { data: liveWs, connected: wsConnected } = useLiveData()

  const [loading, setLoading] = useState(true)
  const [latest, setLatest] = useState(null)
  const [history, setHistory] = useState([])
  const [routes, setRoutes] = useState([])
  const [stats, setStats] = useState(null)
  const [aiBrief, setAiBrief] = useState(null)
  const [liveFeed, setLiveFeed] = useState([])

  const [activeRoute, setActiveRoute] = useState("DEL-BOM")
  const [sectorFlights, setSectorFlights] = useState([])
  const [flightsLoading, setFlightsLoading] = useState(false)
  const [bookingFlight, setBookingFlight] = useState(null)

  const [searchFrom, setSearchFrom] = useState("DEL")
  const [searchTo, setSearchTo] = useState("BOM")
  const [travelDate, setTravelDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  )

  useEffect(() => {
    async function loadDashboard() {
      try {
        const [lRes, hRes, rRes, sRes, bRes, fRes] = await Promise.allSettled([
          fetchLatestIndex(),
          fetchIndexHistory(60),
          fetchRoutes(true),
          fetchStats(),
          fetchDailyAiBrief(),
          fetchLiveFeed(8),
        ])
        if (lRes.status === "fulfilled") setLatest(lRes.value)
        if (hRes.status === "fulfilled") setHistory(hRes.value?.history || [])
        if (rRes.status === "fulfilled") setRoutes(rRes.value?.routes || [])
        if (sRes.status === "fulfilled") setStats(sRes.value?.stats || null)
        if (bRes.status === "fulfilled") setAiBrief(bRes.value)
        if (fRes.status === "fulfilled") setLiveFeed(fRes.value?.feed || [])
      } finally {
        setLoading(false)
      }
    }
    loadDashboard()
  }, [])

  useEffect(() => {
    const [o, d] = activeRoute.split("-")
    setFlightsLoading(true)
    fetchSearchFares(o, d, travelDate, 6)
      .then((res) => setSectorFlights(res?.fares || []))
      .catch(() => setSectorFlights([]))
      .finally(() => setFlightsLoading(false))
  }, [activeRoute, travelDate])

  useEffect(() => {
    if (liveWs?.recent_fares?.length) {
      setLiveFeed(liveWs.recent_fares.slice(0, 8))
    }
  }, [liveWs])

  const apix = liveWs?.apix ?? latest?.apix_value ?? 100
  const apixDelta = +(apix - 100).toFixed(2)
  const isUp = apixDelta > 0

  const coreRoutes = routes.filter((r) => r.in_cpi_basket !== false && r.avg_fare > 0)
  const sortedByFare = [...coreRoutes].sort((a, b) => a.avg_fare - b.avg_fare)
  const cheapest = sortedByFare[0]
  const priciest = sortedByFare[sortedByFare.length - 1]

  const lastMonthPoint = history.length > 30 ? history[history.length - 31] : null
  const latestPoint = history.length > 0 ? history[history.length - 1] : null
  const monthDelta =
    lastMonthPoint && latestPoint
      ? +(((latestPoint.apix_value - lastMonthPoint.apix_value) / lastMonthPoint.apix_value) * 100).toFixed(1)
      : null

  const chartData = history.slice(-30).map((h, i) => ({
    date: h.index_date?.slice(5) ?? "",
    apix: h.apix_value,
    lastMonth: history[Math.max(0, history.length - 60 + i)]?.apix_value ?? null,
  }))

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      {/* Editorial Hero Header */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <LiveBadge label={wsConnected ? "WS STREAM ACTIVE" : "SUPABASE VERIFIED"} />
          <span style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted }}>
            {stats?.clean_market_records ? `${stats.clean_market_records.toLocaleString()} clean fares indexed` : "Connecting to Supabase..."}
          </span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 20 }}>
          <div style={{ maxWidth: 680 }}>
            <h1
              style={{
                fontFamily: fonts.display,
                fontSize: "clamp(28px, 4.4vw, 48px)",
                fontWeight: 700,
                letterSpacing: "-0.025em",
                lineHeight: 1.24,
                paddingBottom: "0.1em",
                color: colors.textPrimary,
                marginBottom: 12,
              }}
            >
              India's Real-Time{" "}
              <span style={{ color: colors.blue }}>Airfare Intelligence</span> Terminal
            </h1>
            <p style={{ fontSize: 15, color: colors.textSecondary, lineHeight: 1.65 }}>
              Passenger-weighted Laspeyres Airfare Price Index for NSO & RBI policy — paired with an AI Buy-vs-Wait Fare Oracle for everyday Indian travellers.
            </p>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              onClick={onOpenCopilot}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "11px 18px",
                borderRadius: 12,
                background: "rgba(56, 189, 248, 0.12)",
                border: "1px solid rgba(56, 189, 248, 0.35)",
                color: colors.blue,
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <IconSparkles size={15} />
              Ask AI Copilot
            </button>
            <button
              onClick={() => navigate("/api")}
              style={{
                padding: "11px 18px",
                borderRadius: 12,
                background: "rgba(255,255,255,0.04)",
                border: `1px solid ${colors.borderStrong}`,
                color: colors.textPrimary,
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Institutional API →
            </button>
          </div>
        </div>
      </div>

      {/* Smart Flight Search Bar */}
      <GlassCard padding={20} style={{ marginBottom: 24, overflow: "visible", position: "relative", zIndex: 25 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: fonts.mono, fontSize: 11, fontWeight: 600, color: colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.08em" }}>
            <IconSearch size={14} color={colors.blue} />
            Search Real Fares & Run AI Buy-vs-Wait Oracle
          </div>
          <span style={{ fontSize: 11, color: colors.textMuted }}>All 116+ scheduled Indian airports</span>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "stretch", flexWrap: "wrap" }}>
          <AirportPicker value={searchFrom} onChange={setSearchFrom} label="From" exclude={searchTo} />

          <button
            onClick={() => {
              setSearchFrom(searchTo)
              setSearchTo(searchFrom)
            }}
            aria-label="Swap airports"
            style={{
              background: colors.bgTertiary,
              border: `1px solid ${colors.borderStrong}`,
              borderRadius: 12,
              color: colors.textPrimary,
              width: 46,
              minHeight: 46,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <IconSwap size={16} />
          </button>

          <AirportPicker value={searchTo} onChange={setSearchTo} label="To" exclude={searchFrom} />

          <div
            style={{
              background: colors.bgTertiary,
              border: `1px solid ${colors.borderStrong}`,
              borderRadius: 12,
              padding: "10px 14px",
              minWidth: 155,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
            }}
          >
            <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 3 }}>
              Departure Date
            </div>
            <input
              type="date"
              value={travelDate}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setTravelDate(e.target.value)}
              style={{
                background: "transparent",
                border: "none",
                color: colors.textPrimary,
                fontFamily: fonts.mono,
                fontSize: 13,
                fontWeight: 600,
                outline: "none",
                colorScheme: "dark",
                cursor: "pointer",
              }}
            />
          </div>

          <button
            onClick={() => navigate(`/search?from=${searchFrom}&to=${searchTo}&date=${travelDate}`)}
            style={{
              background: "linear-gradient(135deg, #0ea5e9, #0284c7)",
              border: "none",
              borderRadius: 12,
              color: "#fff",
              padding: "14px 26px",
              fontSize: 13.5,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 6px 24px rgba(14, 165, 233, 0.35)",
              whiteSpace: "nowrap",
            }}
          >
            Search & Predict →
          </button>
        </div>
      </GlassCard>

      {/* 6 KPI Stat Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 12, marginBottom: 24 }}>
        <StatCard
          label="Fare Index"
          icon={<IconActivity size={13} />}
          value={loading ? "—" : <AnimatedNumber value={apix} decimals={2} />}
          sub={loading ? null : `${isUp ? "▲" : "▼"} ${Math.abs(apixDelta)} pts vs base 100`}
          subUp={isUp}
          accentColor={isUp ? colors.red : colors.green}
          glow={isUp ? colors.redGlow : colors.greenGlow}
          loading={loading}
        />
        <StatCard
          label="30-Day Movement"
          icon={<IconTrendUp size={13} />}
          value={loading ? "—" : monthDelta !== null ? `${monthDelta > 0 ? "+" : ""}${monthDelta}%` : `${apixDelta > 0 ? "+" : ""}${apixDelta}%`}
          sub={`Latest index: ${latest?.index_date ?? "—"}`}
          subUp={monthDelta !== null ? monthDelta > 0 : isUp}
          accentColor={colors.blue}
          loading={loading}
        />
        <StatCard
          label="Cheapest Sector"
          icon={<IconTrendDown size={13} />}
          value={loading ? "—" : cheapest?.route ?? "—"}
          sub={cheapest ? `₹${cheapest.avg_fare.toLocaleString("en-IN")} avg base` : ""}
          subUp={false}
          accentColor={colors.green}
          loading={loading}
        />
        <StatCard
          label="Priciest Sector"
          icon={<IconTrendUp size={13} />}
          value={loading ? "—" : priciest?.route ?? "—"}
          sub={priciest ? `₹${priciest.avg_fare.toLocaleString("en-IN")} avg base` : ""}
          subUp={true}
          accentColor={colors.red}
          loading={loading}
        />
        <StatCard
          label="Network Scale"
          icon={<IconPlane size={13} />}
          value={loading ? "—" : `${routes.length || 20} Routes`}
          sub={`${stats?.tracked_basket_routes ?? 8} CPI basket + extended`}
          accentColor={colors.amber}
          loading={loading}
        />
        <StatCard
          label="Verified Fares"
          icon={<IconSparkles size={13} />}
          value={loading ? "—" : (stats?.clean_market_records || 0).toLocaleString("en-IN")}
          sub={`${(stats?.live_scraped_records || 0).toLocaleString()} live scraped`}
          accentColor={colors.purple}
          loading={loading}
        />
      </div>

      {/* Geospatial India Flight Map + AI Market Brief + Route Heat Matrix */}
      <div className="grid-2-col" style={{ marginBottom: 24 }}>
        <GlassCard>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
            <div>
              <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary }}>
                All-India GeoJSON Aviation Network
              </div>
              <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                Click any airport node to inspect hub departures or click corridors for live fares
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, fontFamily: fonts.mono, fontSize: 10 }}>
              <span style={{ color: colors.green }}>● Cooling</span>
              <span style={{ color: colors.blue }}>● Stable</span>
              <span style={{ color: colors.red }}>● Surging</span>
            </div>
          </div>

          {loading ? (
            <Skeleton h={330} radius={12} />
          ) : (
            <IndiaAirMap routes={routes} onSelectRoute={(rt) => navigate(`/route/${rt}`)} />
          )}
        </GlassCard>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* AI Executive Market Brief */}
          <GlassCard style={{ borderLeft: `3px solid ${colors.blue}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary }}>
                <IconSparkles size={16} color={colors.blue} />
                AI Daily Market Brief
              </div>
              <DataOriginBadge origin="ai_forecast" customLabel="GROUNDED BRIEF" />
            </div>
            {loading ? (
              <Skeleton h={110} radius={8} />
            ) : aiBrief ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: colors.blue }}>{aiBrief.headline}</div>
                {aiBrief.bullets?.map((b, idx) => (
                  <div key={idx} style={{ fontSize: 12.5, color: colors.textSecondary, lineHeight: 1.55 }}>
                    • {b}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: colors.textMuted }}>Brief unavailable.</div>
            )}
          </GlassCard>

          {/* Compact Core Corridor Matrix */}
          <GlassCard style={{ flex: 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary }}>
                Core CPI Basket Heatmap
              </div>
              <button
                onClick={() => navigate("/routes")}
                style={{ background: "transparent", border: "none", color: colors.blue, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
              >
                View all {routes.length} →
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {coreRoutes.slice(0, 8).map((r) => {
                const up = r.change_pct > 0
                return (
                  <div
                    key={r.route}
                    onClick={() => navigate(`/route/${r.route}`)}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      cursor: "pointer",
                      background: up ? "rgba(244, 63, 94, 0.06)" : "rgba(16, 185, 129, 0.06)",
                      border: `1px solid ${up ? "rgba(244, 63, 94, 0.22)" : "rgba(16, 185, 129, 0.22)"}`,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>
                        {r.route}
                      </span>
                      <span style={{ fontFamily: fonts.mono, fontSize: 11, fontWeight: 700, color: up ? colors.red : colors.green }}>
                        {up ? "+" : ""}
                        {r.change_pct}%
                      </span>
                    </div>
                    <div style={{ fontFamily: fonts.mono, fontSize: 13, fontWeight: 600, color: colors.textSecondary, marginTop: 4 }}>
                      ₹{r.avg_fare?.toLocaleString("en-IN")}
                    </div>
                  </div>
                )
              })}
            </div>
          </GlassCard>
        </div>
      </div>

      {/* 30-Day Index Trend Chart + Real Live Fare Feed */}
      <div className="grid-2-col" style={{ marginBottom: 24 }}>
        <GlassCard>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
            <div>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary }}>
                FareSync National Index — 30-Day Trajectory
              </div>
              <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                Base period = 100 · T+7 consumer booking horizon
              </div>
            </div>
            <button
              onClick={() => navigate("/index")}
              style={{
                background: "rgba(56,189,248,0.10)",
                border: "1px solid rgba(56,189,248,0.28)",
                color: colors.blue,
                borderRadius: 8,
                padding: "5px 11px",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Open Index Terminal →
            </button>
          </div>
          {loading ? (
            <Skeleton h={250} radius={10} />
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <ComposedChart data={chartData} margin={{ top: 5, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="homeApixGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={colors.blue} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={colors.blue} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                <YAxis domain={["auto", "auto"]} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} />
                <ReferenceLine y={100} stroke={colors.textMuted} strokeDasharray="4 4" />
                <Area type="monotone" dataKey="apix" stroke={colors.blue} strokeWidth={2.5} fill="url(#homeApixGrad)" dot={false} />
                <Line type="monotone" dataKey="lastMonth" stroke={colors.textMuted} strokeWidth={1} strokeDasharray="4 4" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </GlassCard>

        <GlassCard>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary }}>
                Recent Verified Observations
              </div>
              <div style={{ fontSize: 11, color: colors.textMuted }}>Latest fares ingested into Supabase</div>
            </div>
            <DataOriginBadge origin={liveFeed[0]?.source === "google_flights" ? "live" : "historical"} />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {liveFeed.length === 0 ? (
              <div style={{ fontSize: 12, color: colors.textMuted, padding: 20, textAlign: "center" }}>
                No feed records loaded yet.
              </div>
            ) : (
              liveFeed.slice(0, 6).map((item, idx) => (
                <div
                  key={idx}
                  onClick={() => navigate(`/route/${item.origin}-${item.destination}`)}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "9px 12px",
                    borderRadius: 10,
                    background: "rgba(255,255,255,0.025)",
                    border: `1px solid ${colors.border}`,
                    cursor: "pointer",
                  }}
                >
                  <div>
                    <span style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: 700, color: colors.blue }}>
                      {item.origin}→{item.destination}
                    </span>
                    <span style={{ fontSize: 12, color: colors.textSecondary, marginLeft: 8 }}>{item.carrier}</span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <span style={{ fontFamily: fonts.mono, fontSize: 13, fontWeight: 700, color: colors.textPrimary }}>
                      ₹{(item.base_fare || 0).toLocaleString("en-IN")}
                    </span>
                    <span style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, marginLeft: 8 }}>
                      T+{item.advance_days ?? 7}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </GlassCard>
      </div>

      {/* Live Sector Fares Explorer */}
      <GlassCard>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
          <div>
            <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary }}>
              Cheapest Observed Fares by Corridor
            </div>
            <div style={{ fontSize: 12, color: colors.textSecondary }}>
              Real records from Supabase · Click Book / Track to view airlines or set price alerts
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {["DEL-BOM", "DEL-BLR", "BOM-BLR", "DEL-CCU", "MAA-DEL", "BLR-HYD"].map((rt) => (
              <button
                key={rt}
                onClick={() => setActiveRoute(rt)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 99,
                  border: `1px solid ${activeRoute === rt ? colors.blue : colors.border}`,
                  background: activeRoute === rt ? "rgba(56, 189, 248, 0.16)" : "transparent",
                  color: activeRoute === rt ? colors.blue : colors.textSecondary,
                  fontFamily: fonts.mono,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {rt}
              </button>
            ))}
          </div>
        </div>

        {flightsLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} h={72} radius={12} />
            ))}
          </div>
        ) : sectorFlights.length === 0 ? (
          <div style={{ padding: 28, textAlign: "center", fontSize: 13, color: colors.textMuted }}>
            No clean fares stored for {activeRoute} yet. Run scraper or switch corridor above.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {sectorFlights.slice(0, 5).map((f, idx) => (
              <FlightRow
                key={f.id || idx}
                flight={f}
                isCheapest={idx === 0}
                onBook={setBookingFlight}
              />
            ))}
          </div>
        )}
      </GlassCard>

      {bookingFlight && (
        <BookingPanel flight={bookingFlight} onClose={() => setBookingFlight(null)} />
      )}
    </div>
  )
}
