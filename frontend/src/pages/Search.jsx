import { useEffect, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import {
  createAlert,
  fetchRoutePrediction,
  fetchSearchFares,
  triggerLiveFlightFetch,
} from "../api"
import AirportPicker from "../components/AirportPicker"
import BookingPanel from "../components/BookingPanel"
import DataOriginBadge from "../components/DataOriginBadge"
import FlightRow from "../components/FlightRow"
import GlassCard from "../components/GlassCard"
import { IconBell, IconPlane, IconSparkles, IconSwap } from "../components/Icons"
import PredictionFanChart from "../components/PredictionFanChart"
import Skeleton from "../components/Skeleton"
import { colors, fonts, glass } from "../styles/theme"

export default function Search() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [from, setFrom] = useState((searchParams.get("from") || "DEL").toUpperCase())
  const [to, setTo] = useState((searchParams.get("to") || "BOM").toUpperCase())
  const [date, setDate] = useState(
    searchParams.get("date") || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  )
  const [passengers, setPassengers] = useState(1)

  const [searchMeta, setSearchMeta] = useState(null)
  const [results, setResults] = useState([])
  const [oracle, setOracle] = useState(null)
  const [searching, setSearching] = useState(false)
  const [liveFetching, setLiveFetching] = useState(false)
  const [liveFetchNote, setLiveFetchNote] = useState("")
  const [searched, setSearched] = useState(false)
  const [booking, setBooking] = useState(null)

  const [sortBy, setSortBy] = useState("fare")
  const [filterCarrier, setFilterCarrier] = useState("All")
  const [nonstopOnly, setNonstopOnly] = useState(false)

  const [alertEmail, setAlertEmail] = useState("")
  const [alertTarget, setAlertTarget] = useState(4500)
  const [alertDone, setAlertDone] = useState(false)

  async function runSearch(origCode = from, destCode = to, dt = date) {
    if (!origCode || !destCode || origCode === destCode) return
    setSearching(true)
    setSearched(false)
    setAlertDone(false)
    setLiveFetchNote("")
    try {
      const [searchRes, oracleRes] = await Promise.allSettled([
        fetchSearchFares(origCode, destCode, dt, 60),
        fetchRoutePrediction(origCode, destCode, dt),
      ])
      if (searchRes.status === "fulfilled") {
        const meta = searchRes.value
        const flights = meta?.flights || meta?.fares || []
        setSearchMeta(meta)
        setResults(flights)
        if (flights.length) {
          setAlertTarget(Math.round((flights[0].total_fare || 4500) * 0.9))
        }
      } else {
        setSearchMeta(null)
        setResults([])
      }
      if (oracleRes.status === "fulfilled") {
        setOracle(oracleRes.value)
      } else {
        setOracle(null)
      }
    } finally {
      setSearching(false)
      setSearched(true)
    }
  }

  async function handleLiveFetchExact() {
    if (!from || !to || from === to || liveFetching) return
    setLiveFetching(true)
    setLiveFetchNote("Launching live collector to fetch exact aircraft, flight numbers, and fares...")
    try {
      const res = await triggerLiveFlightFetch(from, to, date)
      const flights = res?.flights || res?.fares || []
      setSearchMeta(res)
      setResults(flights)
      if (res?.live_fetch_status === "scraped_live" && flights.length) {
        setLiveFetchNote(`Live scrape complete — ${res.newly_scraped_count || flights.length} exact-date flights saved.`)
      } else if (res?.live_fetch_status === "cache_hit") {
        setLiveFetchNote("Showing verified exact-date cache scraped within the last 2 hours.")
      } else {
        setLiveFetchNote("Live fetch returned no new flights (airline/route may have no direct service on that date or rate limit hit). Use OTA links cleanly.")
      }
    } catch (err) {
      setLiveFetchNote(`Live fetch failed: ${err.message}`)
    } finally {
      setLiveFetching(false)
    }
  }

  useEffect(() => {
    runSearch()
  }, [])

  const carriers = [...new Set(results.map((r) => r.carrier || "Domestic Airline"))]
  const filtered = results
    .filter((r) => {
      if (filterCarrier !== "All" && (r.carrier || "Domestic Airline") !== filterCarrier) return false
      if (nonstopOnly && (r.stops ?? 0) !== 0) return false
      return true
    })
    .sort((a, b) => {
      if (sortBy === "fare") return (a.total_fare || 0) - (b.total_fare || 0)
      if (sortBy === "duration") return (a.duration_mins || 999) - (b.duration_mins || 999)
      return (a.carrier || "").localeCompare(b.carrier || "")
    })

  const carrierSummary = carriers
    .map((c) => {
      const list = results.filter((r) => (r.carrier || "Domestic Airline") === c)
      return {
        carrier: c,
        minFare: Math.min(...list.map((f) => f.total_fare || f.base_fare)),
      }
    })
    .sort((a, b) => a.minFare - b.minFare)

  async function handleQuickAlert(e) {
    e.preventDefault()
    if (!alertEmail.trim()) return
    await createAlert({
      origin: from,
      destination: to,
      target_fare: Number(alertTarget),
      contact: alertEmail,
      channel: alertEmail.includes("@") ? "email" : "whatsapp",
    })
    setAlertDone(true)
  }

  const actionColor =
    oracle?.action === "BUY_NOW"
      ? colors.green
      : oracle?.action === "WAIT"
        ? colors.amber
        : colors.blue

  const isExact = Boolean(searchMeta?.is_exact_date)
  const accuracyText =
    searchMeta?.date_accuracy === "exact_date_live"
      ? "EXACT DATE · LIVE"
      : searchMeta?.date_accuracy === "exact_date_cached"
        ? "EXACT DATE · CACHED"
        : (searchMeta?.date_accuracy || "ESTIMATE").replace(/_/g, " ").toUpperCase()

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 24 }}>
        <div>
          <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.02em", marginBottom: 6 }}>
            All-India Exact Date Search & ML Fare Oracle
          </h1>
          <p style={{ fontSize: 13.5, color: colors.textSecondary }}>
            Search all 116+ scheduled Indian airports with exact travel-date live fetching, aircraft models, and 10-year DGCA ML predictions.
          </p>
        </div>
        <button
          onClick={() => navigate(`/airport/${from}`)}
          style={{
            background: "rgba(56,189,248,0.10)",
            border: "1px solid rgba(56,189,248,0.28)",
            borderRadius: 10,
            color: colors.blue,
            padding: "8px 14px",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Inspect {from} Hub Departures →
        </button>
      </div>

      {/* Search Form */}
      <GlassCard padding={20} style={{ marginBottom: 24, overflow: "visible", position: "relative", zIndex: 25 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "stretch", flexWrap: "wrap" }}>
          <AirportPicker value={from} onChange={setFrom} label="Origin" exclude={to} />
          <button
            onClick={() => {
              setFrom(to)
              setTo(from)
            }}
            aria-label="Swap airports"
            style={{
              background: colors.bgTertiary,
              border: `1px solid ${colors.borderStrong}`,
              borderRadius: 12,
              color: colors.textPrimary,
              width: 46,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <IconSwap size={16} />
          </button>
          <AirportPicker value={to} onChange={setTo} label="Destination" exclude={from} />

          <div style={{ background: colors.bgTertiary, border: `1px solid ${colors.borderStrong}`, borderRadius: 12, padding: "10px 14px", minWidth: 150 }}>
            <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase", marginBottom: 3 }}>Exact Travel Date</div>
            <input
              type="date"
              value={date}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setDate(e.target.value)}
              style={{ background: "transparent", border: "none", color: colors.textPrimary, fontFamily: fonts.mono, fontSize: 13, fontWeight: 600, outline: "none", colorScheme: "dark" }}
            />
          </div>

          <div style={{ background: colors.bgTertiary, border: `1px solid ${colors.borderStrong}`, borderRadius: 12, padding: "10px 14px", minWidth: 105 }}>
            <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase", marginBottom: 3 }}>Travellers</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <button onClick={() => setPassengers(Math.max(1, passengers - 1))} style={{ background: "rgba(255,255,255,0.08)", border: "none", borderRadius: 6, color: "#fff", width: 24, height: 24, cursor: "pointer" }}>-</button>
              <span style={{ fontFamily: fonts.mono, fontWeight: 700, color: colors.textPrimary }}>{passengers}</span>
              <button onClick={() => setPassengers(Math.min(9, passengers + 1))} style={{ background: "rgba(255,255,255,0.08)", border: "none", borderRadius: 6, color: "#fff", width: 24, height: 24, cursor: "pointer" }}>+</button>
            </div>
          </div>

          <button
            onClick={() => runSearch()}
            disabled={searching || from === to}
            style={{
              background: "linear-gradient(135deg, #0ea5e9, #0284c7)",
              border: "none",
              borderRadius: 12,
              color: "#fff",
              padding: "14px 26px",
              fontSize: 13.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {searching ? "Searching..." : "Search Fares →"}
          </button>
        </div>
      </GlassCard>

      {searching && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Skeleton h={140} radius={16} />
          <Skeleton h={80} radius={14} />
          <Skeleton h={80} radius={14} />
        </div>
      )}

      {searched && !searching && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Exact-Date Freshness + Live On-Demand Fetch Bar */}
          <GlassCard
            padding={14}
            style={{
              borderLeft: `3px solid ${isExact ? colors.green : colors.amber}`,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span
                  style={{
                    fontFamily: fonts.mono,
                    fontSize: 11,
                    fontWeight: 700,
                    color: isExact ? colors.green : colors.amber,
                  }}
                >
                  {accuracyText}
                </span>
                <span style={{ fontSize: 12.5, color: colors.textSecondary }}>
                  {from} → {to} ({searchMeta?.distance_km || "—"} km) · Target date: <strong>{date}</strong>
                </span>
              </div>
              {liveFetchNote && (
                <div style={{ fontSize: 11.5, color: colors.blue, marginTop: 4 }}>{liveFetchNote}</div>
              )}
              {!isExact && !liveFetchNote && (
                <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 3 }}>
                  Exact {date} flights are not cached in DB yet — showing nearest advance-window benchmark or click to fetch live right now.
                </div>
              )}
            </div>

            <button
              onClick={handleLiveFetchExact}
              disabled={liveFetching}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                background: liveFetching
                  ? "rgba(56,189,248,0.12)"
                  : "linear-gradient(135deg, #059669, #10b981)",
                border: "none",
                borderRadius: 10,
                color: liveFetching ? colors.blue : "#fff",
                padding: "9px 16px",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: liveFetching ? "wait" : "pointer",
              }}
            >
              <IconPlane size={14} />
              {liveFetching ? "Scraping Live Aircraft & Fares..." : isExact ? "Refresh Live Exact Date" : `Fetch Live Flights for ${date}`}
            </button>
          </GlassCard>

          {/* AI Buy Now vs Wait Oracle + 10yr DGCA Pressure */}
          {oracle && (
            <GlassCard style={{ borderLeft: `3px solid ${actionColor}` }}>
              <div className="grid-2-col" style={{ alignItems: "center" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "4px 12px",
                        borderRadius: 99,
                        fontFamily: fonts.mono,
                        fontSize: 11,
                        fontWeight: 700,
                        color: actionColor,
                        background: `${actionColor}22`,
                        border: `1px solid ${actionColor}55`,
                      }}
                    >
                      <IconSparkles size={13} />
                      ML SIGNAL: {oracle.action.replace("_", " ")} · {oracle.confidence_pct}% CONFIDENCE
                    </span>
                    <DataOriginBadge origin="ai_forecast" />
                  </div>

                  <div style={{ fontFamily: fonts.display, fontSize: 19, fontWeight: 700, color: colors.textPrimary, marginBottom: 10 }}>
                    {oracle.headline}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
                    {oracle.drivers?.map((d, i) => (
                      <div key={i} style={{ fontSize: 12.5, color: colors.textSecondary }}>
                        • {d}
                      </div>
                    ))}
                  </div>

                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontFamily: fonts.mono }}>
                    <div>
                      <div style={{ fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>Est. Base Today</div>
                      <div style={{ fontSize: 17, fontWeight: 700, color: colors.textPrimary }}>
                        ₹{oracle.current_expected_base_fare?.toLocaleString("en-IN")}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>5-Day Forecast</div>
                      <div style={{ fontSize: 17, fontWeight: 700, color: oracle.expected_delta_inr > 0 ? colors.red : colors.green }}>
                        ₹{oracle.five_day_expected_base_fare?.toLocaleString("en-IN")}
                      </div>
                    </div>
                    {oracle.macro_dgca_forecast?.demand_pressure_score && (
                      <div>
                        <div style={{ fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>10Y DGCA Pressure</div>
                        <div style={{ fontSize: 17, fontWeight: 700, color: colors.amber }}>
                          {oracle.macro_dgca_forecast.demand_pressure_score}/100
                        </div>
                      </div>
                    )}
                    <div>
                      <div style={{ fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>Sweet Spot</div>
                      <div style={{ fontSize: 17, fontWeight: 700, color: colors.blue }}>T+{oracle.optimal_window_days}d</div>
                    </div>
                  </div>
                </div>

                <div>
                  <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, textTransform: "uppercase", marginBottom: 6 }}>
                    30-Day Calibrated ML Forecast Band (P10 / P50 / P90 Base Fare)
                  </div>
                  <PredictionFanChart series={oracle.forecast_series} height={200} />
                </div>
              </div>
            </GlassCard>
          )}

          {/* Sidebar + Real Results */}
          <div className="search-sidebar-grid">
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <GlassCard padding={16}>
                <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, textTransform: "uppercase", marginBottom: 10 }}>
                  Stops Filter
                </div>
                <button
                  onClick={() => setNonstopOnly((v) => !v)}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 8,
                    border: `1px solid ${nonstopOnly ? colors.green : colors.border}`,
                    background: nonstopOnly ? "rgba(16,185,129,0.14)" : "transparent",
                    color: nonstopOnly ? colors.green : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {nonstopOnly ? "✓ Nonstop Flights Only" : "Show Nonstop & 1-Stop"}
                </button>
              </GlassCard>

              <GlassCard padding={16}>
                <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, textTransform: "uppercase", marginBottom: 10 }}>
                  Carrier Filter
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  {["All", ...carriers].map((c) => (
                    <button
                      key={c}
                      onClick={() => setFilterCarrier(c)}
                      style={{
                        padding: "7px 10px",
                        borderRadius: 8,
                        border: "none",
                        textAlign: "left",
                        cursor: "pointer",
                        fontSize: 12.5,
                        fontWeight: filterCarrier === c ? 700 : 500,
                        background: filterCarrier === c ? "rgba(56,189,248,0.14)" : "transparent",
                        color: filterCarrier === c ? colors.blue : colors.textSecondary,
                      }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </GlassCard>

              <GlassCard padding={16}>
                <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, textTransform: "uppercase", marginBottom: 10 }}>
                  Sort Results
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {[
                    { k: "fare", label: "Lowest Fare" },
                    { k: "duration", label: "Fastest Flight" },
                    { k: "carrier", label: "Airline A-Z" },
                  ].map((s) => (
                    <button
                      key={s.k}
                      onClick={() => setSortBy(s.k)}
                      style={{
                        padding: "7px 10px",
                        borderRadius: 8,
                        border: `1px solid ${sortBy === s.k ? colors.blue : colors.border}`,
                        background: sortBy === s.k ? "rgba(56,189,248,0.12)" : "transparent",
                        color: sortBy === s.k ? colors.blue : colors.textSecondary,
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </GlassCard>

              <GlassCard padding={16}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: colors.green, marginBottom: 8 }}>
                  <IconBell size={14} />
                  Price Drop Alert
                </div>
                {alertDone ? (
                  <div style={{ fontSize: 12, color: colors.textPrimary }}>Alert active for {from}-{to}.</div>
                ) : (
                  <form onSubmit={handleQuickAlert} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <input
                      type="number"
                      value={alertTarget}
                      onChange={(e) => setAlertTarget(e.target.value)}
                      style={{ background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 8, padding: "7px 10px", color: colors.textPrimary, fontFamily: fonts.mono, fontSize: 12 }}
                    />
                    <input
                      type="text"
                      value={alertEmail}
                      onChange={(e) => setAlertEmail(e.target.value)}
                      placeholder="Email or WhatsApp"
                      required
                      style={{ background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 8, padding: "7px 10px", color: colors.textPrimary, fontSize: 12 }}
                    />
                    <button type="submit" style={{ background: "linear-gradient(135deg, #059669, #10b981)", border: "none", borderRadius: 8, color: "#fff", padding: "8px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                      Watch Corridor
                    </button>
                  </form>
                )}
              </GlassCard>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {carrierSummary.length > 0 && (
                <GlassCard padding={16}>
                  <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, textTransform: "uppercase", marginBottom: 10 }}>
                    Lowest Observed Fare by Carrier ({from} → {to})
                  </div>
                  <ResponsiveContainer width="100%" height={110}>
                    <BarChart data={carrierSummary} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                      <XAxis dataKey="carrier" tick={{ fontSize: 10, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                      <YAxis hide />
                      <Tooltip formatter={(v) => [`₹${v.toLocaleString("en-IN")}`, "Lowest Fare"]} contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
                      <Bar dataKey="minFare" radius={[5, 5, 0, 0]}>
                        {carrierSummary.map((_, i) => (
                          <Cell key={i} fill={i === 0 ? colors.green : colors.blue} fillOpacity={0.85} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </GlassCard>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: colors.textPrimary }}>
                  {filtered.length} flights found {passengers > 1 ? `· showing per-pax (×${passengers} = ₹${((filtered[0]?.total_fare || 0) * passengers).toLocaleString("en-IN")})` : ""}
                </div>
                <DataOriginBadge
                  origin={isExact ? "live" : "historical"}
                  customLabel={accuracyText}
                />
              </div>

              {filtered.length === 0 ? (
                <GlassCard style={{ textAlign: "center", padding: 36 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary, marginBottom: 6 }}>
                    No cached observations yet for {from} → {to} on {date}
                  </div>
                  <div style={{ fontSize: 13, color: colors.textSecondary, marginBottom: 16 }}>
                    Click above to run a live exact-date fetch for this corridor, or check verified partner sites directly.
                  </div>
                  <button
                    onClick={handleLiveFetchExact}
                    disabled={liveFetching}
                    style={{
                      background: "linear-gradient(135deg, #059669, #10b981)",
                      border: "none",
                      borderRadius: 10,
                      color: "#fff",
                      padding: "10px 20px",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {liveFetching ? "Fetching Live..." : `Fetch Live Flights for ${date} →`}
                  </button>
                </GlassCard>
              ) : (
                filtered.map((f, idx) => (
                  <FlightRow
                    key={f.id || idx}
                    flight={f}
                    isCheapest={idx === 0}
                    onBook={setBooking}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {booking && <BookingPanel flight={booking} onClose={() => setBooking(null)} />}
    </div>
  )
}
