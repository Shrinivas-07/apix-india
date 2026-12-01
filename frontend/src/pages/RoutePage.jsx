import { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { fetchDgcaRoute, fetchRouteDetail, fetchRoutePrediction } from "../api"
import BookingPanel from "../components/BookingPanel"
import DataOriginBadge from "../components/DataOriginBadge"
import FareRangeChart from "../components/FareRangeChart"
import FlightRow from "../components/FlightRow"
import GlassCard from "../components/GlassCard"
import { IconSparkles } from "../components/Icons"
import PredictionFanChart from "../components/PredictionFanChart"
import Skeleton from "../components/Skeleton"
import { colors, fonts, glass } from "../styles/theme"

export default function RoutePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [from, to] = (id || "DEL-BOM").toUpperCase().split("-")

  const [loading, setLoading] = useState(true)
  const [detail, setDetail] = useState(null)
  const [oracle, setOracle] = useState(null)
  const [dgcaRoute, setDgcaRoute] = useState(null)
  const [tab, setTab] = useState("overview")
  const [selectedDay, setSelectedDay] = useState(null)
  const [booking, setBooking] = useState(null)

  useEffect(() => {
    setLoading(true)
    Promise.allSettled([fetchRouteDetail(from, to), fetchRoutePrediction(from, to), fetchDgcaRoute(from, to)])
      .then(([dRes, oRes, gRes]) => {
        if (dRes.status === "fulfilled") setDetail(dRes.value)
        if (oRes.status === "fulfilled") setOracle(oRes.value)
        if (gRes.status === "fulfilled") setDgcaRoute(gRes.value)
      })
      .finally(() => setLoading(false))
  }, [from, to])

  const curve = detail?.lead_time_curve || []
  const t1 = curve.find((c) => c.advance_days === 1)?.avg_fare
  const t7 = curve.find((c) => c.advance_days === 7)?.avg_fare
  const t15 = curve.find((c) => c.advance_days === 15)?.avg_fare
  const savingsPct = t1 && t15 ? Math.round(((t1 - t15) / t1) * 100) : 0

  const calendar = detail?.price_calendar || []
  const minCal = calendar.length ? Math.min(...calendar.map((c) => c.fare)) : 0
  const maxCal = calendar.length ? Math.max(...calendar.map((c) => c.fare)) : 1

  const carriers = detail?.carrier_summary || []
  const cheapestCarrierFare = carriers.length ? Math.min(...carriers.map((c) => c.avg_fare)) : t7

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18, flexWrap: "wrap", gap: 10 }}>
        <button
          onClick={() => navigate("/routes")}
          style={{
            background: "rgba(255,255,255,0.04)",
            border: `1px solid ${colors.borderStrong}`,
            borderRadius: 9,
            color: colors.textSecondary,
            padding: "7px 14px",
            cursor: "pointer",
            fontSize: 12.5,
          }}
        >
          ← All Corridors
        </button>
        <button
          onClick={() => navigate(`/compare?a=${from}-${to}`)}
          style={{
            background: "rgba(56,189,248,0.12)",
            border: "1px solid rgba(56,189,248,0.3)",
            borderRadius: 9,
            color: colors.blue,
            padding: "7px 14px",
            cursor: "pointer",
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          Compare with Another Route →
        </button>
      </div>

      {/* Hero Route Banner */}
      <GlassCard padding={24} style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 20 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
              <h1 style={{ fontFamily: fonts.mono, fontSize: "clamp(26px, 4vw, 38px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.03em" }}>
                {from} → {to}
              </h1>
              <DataOriginBadge origin={detail?.data_origin || "historical"} />
            </div>
            <div style={{ fontSize: 15, color: colors.textSecondary, marginBottom: 14 }}>
              {detail?.name || `${from} → ${to}`} · {detail?.region || "India"}
            </div>
            <div style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>
              {[
                { label: "Distance", value: detail?.distance_km ? `${detail.distance_km.toLocaleString()} km` : "—" },
                { label: "CPI Weight", value: `${detail?.weight ?? 0}%` },
                { label: "Total Samples", value: (detail?.recent_count ?? 0).toLocaleString() },
                { label: "Live Scrapes", value: (detail?.live_count ?? 0).toLocaleString() },
              ].map((m) => (
                <div key={m.label}>
                  <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>{m.label}</div>
                  <div style={{ fontFamily: fonts.mono, fontSize: 14, fontWeight: 700, color: colors.textPrimary }}>{m.value}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {[
              { label: "T+7 Base Avg", value: t7 ? `₹${t7.toLocaleString("en-IN")}` : "—", color: colors.blue },
              { label: "Last-Minute T+1", value: t1 ? `₹${t1.toLocaleString("en-IN")}` : "—", color: colors.red },
              { label: "T+15 Saving", value: `${savingsPct}%`, color: colors.green },
            ].map((s) => (
              <div key={s.label} style={{ ...glass.subtle, padding: "12px 18px", minWidth: 120, textAlign: "center" }}>
                <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase", marginBottom: 4 }}>{s.label}</div>
                <div style={{ fontFamily: fonts.mono, fontSize: 20, fontWeight: 700, color: s.color }}>{s.value}</div>
              </div>
            ))}
          </div>
        </div>
      </GlassCard>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {[
          { k: "overview", label: "Overview & AI Oracle" },
          { k: "calendar", label: "45-Day Price Calendar" },
          { k: "carriers", label: "Carrier Breakdown" },
          { k: "history",  label: "Historical Trend" },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            style={{
              padding: "8px 16px",
              borderRadius: 9,
              border: `1px solid ${tab === t.k ? colors.blue : colors.border}`,
              background: tab === t.k ? "rgba(56, 189, 248, 0.14)" : "rgba(255,255,255,0.03)",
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
        <Skeleton h={320} radius={16} />
      ) : (
        <>
          {tab === "overview" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {oracle && (
                <GlassCard style={{ borderLeft: `3px solid ${oracle.action === "BUY_NOW" ? colors.green : colors.amber}` }}>
                  <div className="grid-2-col" style={{ alignItems: "center" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                        <IconSparkles size={15} color={colors.blue} />
                        <span style={{ fontFamily: fonts.mono, fontSize: 11, fontWeight: 700, color: colors.blue }}>
                          AI ORACLE · {oracle.action.replace("_", " ")} ({oracle.confidence_pct}%)
                        </span>
                      </div>
                      <div style={{ fontFamily: fonts.display, fontSize: 19, fontWeight: 700, color: colors.textPrimary, marginBottom: 10 }}>
                        {oracle.headline}
                      </div>
                      {oracle.drivers?.map((d, i) => (
                        <div key={i} style={{ fontSize: 12.5, color: colors.textSecondary, marginBottom: 4 }}>
                          • {d}
                        </div>
                      ))}
                    </div>
                    <PredictionFanChart series={oracle.forecast_series} height={195} />
                  </div>
                </GlassCard>
              )}

              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
                  Lead-Time Elasticity Curve
                </div>
                <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 16 }}>
                  Measured average, min, and max base fares across booking horizons
                </div>
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={curve} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="rtCurveGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={colors.blue} stopOpacity={0.28} />
                        <stop offset="95%" stopColor={colors.blue} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                    <XAxis dataKey="advance_days" tickFormatter={(v) => `T+${v}`} tick={{ fontSize: 11, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v, n) => [`₹${v?.toLocaleString("en-IN")}`, n]} labelFormatter={(l) => `T+${l} days`} contentStyle={{ ...glass.strong, borderRadius: 12, border: "none" }} />
                    <Area type="monotone" dataKey="avg_fare" name="Avg base" stroke={colors.blue} strokeWidth={2.5} fill="url(#rtCurveGrad)" />
                    <Line type="monotone" dataKey="min_fare" name="Min" stroke={colors.green} strokeWidth={1.5} strokeDasharray="4 4" dot={false} />
                    <Line type="monotone" dataKey="max_fare" name="Max" stroke={colors.red} strokeWidth={1.5} strokeDasharray="4 4" dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </GlassCard>

              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>
                  Latest Stored Fares on {from} → {to}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {(detail?.recent_fares || []).slice(0, 6).map((f, i) => (
                    <FlightRow key={f.id || i} flight={f} isCheapest={i === 0} onBook={setBooking} />
                  ))}
                </div>
              </GlassCard>
            </div>
          )}

          {tab === "calendar" && (
            <GlassCard>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
                <div>
                  <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary }}>
                    45-Day Deterministic Fare Calendar
                  </div>
                  <div style={{ fontSize: 12, color: colors.textSecondary }}>
                    Derived from route lead-time curve + actual Supabase day-of-week seasonality (no random numbers)
                  </div>
                </div>
                <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textSecondary }}>
                  Min ₹{minCal.toLocaleString("en-IN")} · Max ₹{maxCal.toLocaleString("en-IN")}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(86px, 1fr))", gap: 8, marginBottom: 18 }}>
                {calendar.map((day) => {
                  const sel = selectedDay?.date === day.date
                  return (
                    <div
                      key={day.date}
                      onClick={() => setSelectedDay(day)}
                      style={{
                        padding: "10px 8px",
                        borderRadius: 10,
                        textAlign: "center",
                        cursor: "pointer",
                        background: day.is_cheap ? "rgba(16,185,129,0.10)" : "rgba(255,255,255,0.03)",
                        border: `1px solid ${sel ? colors.blue : day.is_cheap ? "rgba(16,185,129,0.3)" : colors.border}`,
                      }}
                    >
                      <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>{day.day}</div>
                      <div style={{ fontSize: 11, color: colors.textSecondary }}>{day.display}</div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 13, fontWeight: 700, color: day.is_cheap ? colors.green : colors.textPrimary, marginTop: 3 }}>
                        ₹{day.fare.toLocaleString("en-IN")}
                      </div>
                    </div>
                  )
                })}
              </div>

              {selectedDay && (
                <div style={{ padding: 16, borderRadius: 12, background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.25)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ fontFamily: fonts.mono, fontSize: 14, fontWeight: 700, color: colors.textPrimary }}>
                      {selectedDay.display} ({selectedDay.day}) · T+{selectedDay.advance}
                    </div>
                    <div style={{ fontSize: 12, color: colors.textSecondary }}>
                      Estimated base fare: ₹{selectedDay.fare.toLocaleString("en-IN")} ({selectedDay.origin_kind.replace(/_/g, " ")})
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      setBooking({
                        origin: from,
                        destination: to,
                        travel_date: selectedDay.date,
                        base_fare: selectedDay.fare,
                        total_fare: Math.round(selectedDay.fare * 1.18),
                        carrier: carriers[0]?.carrier || "IndiGo",
                      })
                    }
                    style={{ background: "linear-gradient(135deg, #0ea5e9, #0284c7)", border: "none", borderRadius: 9, color: "#fff", padding: "9px 18px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
                  >
                    Book / Watch Date →
                  </button>
                </div>
              )}
            </GlassCard>
          )}

          {tab === "carriers" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(260px, 100%), 1fr))", gap: 14 }}>
                {carriers.map((c) => {
                  const isCheapest = c.avg_fare === cheapestCarrierFare
                  return (
                    <GlassCard key={c.carrier} style={{ borderTop: `2px solid ${isCheapest ? colors.green : colors.blue}` }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 700, color: colors.textPrimary }}>{c.carrier}</div>
                          <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted }}>
                            {c.share_pct}% sample share · {c.count} fares
                          </div>
                        </div>
                        <div style={{ fontFamily: fonts.mono, fontSize: 20, fontWeight: 700, color: isCheapest ? colors.green : colors.textPrimary }}>
                          ₹{c.avg_fare.toLocaleString("en-IN")}
                        </div>
                      </div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textSecondary, marginBottom: 14 }}>
                        Range: ₹{c.min_fare?.toLocaleString("en-IN")} – ₹{c.max_fare?.toLocaleString("en-IN")}
                      </div>
                      <button
                        onClick={() =>
                          setBooking({
                            origin: from,
                            destination: to,
                            carrier: c.carrier,
                            base_fare: c.avg_fare,
                            total_fare: Math.round(c.avg_fare * 1.18),
                          })
                        }
                        style={{ width: "100%", padding: "9px", borderRadius: 9, border: "none", background: isCheapest ? "linear-gradient(135deg,#059669,#10b981)" : "rgba(56,189,248,0.14)", color: isCheapest ? "#fff" : colors.blue, fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}
                      >
                        Book on {c.carrier} →
                      </button>
                    </GlassCard>
                  )
                })}
              </div>

              {carriers.length > 0 && (
                <GlassCard>
                  <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
                    Observed Average Base Fare by Carrier
                  </div>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={carriers} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                      <XAxis dataKey="carrier" tick={{ fontSize: 11, fill: colors.textMuted }} axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v) => [`₹${v.toLocaleString("en-IN")}`, "Avg Base Fare"]} contentStyle={{ ...glass.strong, borderRadius: 12, border: "none" }} />
                      <Bar dataKey="avg_fare" radius={[6, 6, 0, 0]}>
                        {carriers.map((c, i) => (
                          <Cell key={i} fill={c.avg_fare === cheapestCarrierFare ? colors.green : colors.blue} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </GlassCard>
              )}
            </div>
          )}

          {tab === "history" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
                  Daily Scraped Base Fare Trend ({from} → {to})
                </div>
                <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 16 }}>
                  Historical daily mean across stored observations
                </div>
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={detail?.daily_history || []} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v) => [`₹${v.toLocaleString("en-IN")}`, "Daily Avg"]} contentStyle={{ ...glass.strong, borderRadius: 12, border: "none" }} />
                    <Area type="monotone" dataKey="avg_fare" stroke={colors.purple} strokeWidth={2} fill="rgba(129,140,248,0.18)" />
                  </AreaChart>
                </ResponsiveContainer>
              </GlassCard>

              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>
                  Lead-Time Min / Avg / Max Spread
                </div>
                <FareRangeChart data={curve} height={240} />
              </GlassCard>

              {dgcaRoute?.monthly_history?.length > 0 && (
                <GlassCard>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                    <div>
                      <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary }}>
                        10-Year DGCA City-Pair Passenger Volume ({from} → {to})
                      </div>
                      <div style={{ fontSize: 12, color: colors.textSecondary }}>
                        {dgcaRoute.months_available} months official traffic · Trailing 12m: {(dgcaRoute.trailing_12m_passengers / 1000).toFixed(0)}k pax
                        {dgcaRoute.yoy_growth_pct != null ? ` (${dgcaRoute.yoy_growth_pct > 0 ? "+" : ""}${dgcaRoute.yoy_growth_pct}% YoY)` : ""}
                      </div>
                    </div>
                  </div>
                  <ResponsiveContainer width="100%" height={240}>
                    <AreaChart data={dgcaRoute.monthly_history} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                      <XAxis dataKey="ym" minTickGap={30} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} />
                      <YAxis tickFormatter={(v) => `${Math.round(v / 1000)}k`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} />
                      <Tooltip formatter={(v) => [Number(v).toLocaleString("en-IN"), "DGCA Passengers"]} contentStyle={{ ...glass.strong, borderRadius: 12, border: "none" }} />
                      <Area type="monotone" dataKey="passengers" stroke={colors.green} strokeWidth={2} fill="rgba(16,185,129,0.18)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </GlassCard>
              )}
            </div>
          )}
        </>
      )}

      {booking && <BookingPanel flight={booking} onClose={() => setBooking(null)} />}
    </div>
  )
}
