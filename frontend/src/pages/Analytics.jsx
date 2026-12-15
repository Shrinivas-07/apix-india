import { useEffect, useState } from "react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts"
import { fetchAnalyticsFull, runMacroSimulation } from "../api"
import DataOriginBadge from "../components/DataOriginBadge"
import GlassCard from "../components/GlassCard"
import Skeleton from "../components/Skeleton"
import { colors, fonts, glass } from "../styles/theme"

export default function Analytics() {
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState(null)
  const [tab, setTab] = useState("patterns")

  // Savings Calculator state backed by live route_fares
  const [calcRoute, setCalcRoute] = useState("DEL-BOM")
  const [calcWin, setCalcWin] = useState("T+15")
  const [calcPax, setCalcPax] = useState(1)

  // Macro Policy / ATF Shock Simulator state
  const [atfPct, setAtfPct] = useState(10)
  const [demandPct, setDemandPct] = useState(5)
  const [capCutPct, setCapCutPct] = useState(0)
  const [simResult, setSimResult] = useState(null)

  useEffect(() => {
    fetchAnalyticsFull()
      .then((res) => setData(res))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    runMacroSimulation({
      atf_change_pct: Number(atfPct),
      demand_shock_pct: Number(demandPct),
      capacity_cut_pct: Number(capCutPct),
    })
      .then(setSimResult)
      .catch(() => {})
  }, [atfPct, demandPct, capCutPct])

  const dow = data?.dow_pattern || []
  const windows = data?.window_summary || []
  const correlations = data?.route_correlations || []
  const monthly = data?.monthly_pattern || []
  const festivals = data?.festivals || []
  const routeFares = data?.route_fares || {}

  // Real advance savings calculation
  const routeT7 = routeFares[calcRoute] || 3800
  const t1Factor = windows.find((w) => w.advance_days === 1)?.avg_fare || 3700
  const t7Factor = windows.find((w) => w.advance_days === 7)?.avg_fare || 3000
  const estT1Route = Math.round(routeT7 * (t1Factor / Math.max(t7Factor, 1))) * calcPax
  const selWinObj = windows.find((w) => w.window === calcWin)
  const savPct = selWinObj?.saving_pct ?? 20
  const estPlanned = Math.round(estT1Route * (1 - savPct / 100))
  const savedAmt = Math.max(0, estT1Route - estPlanned)

  const tabs = [
    { k: "patterns",    label: "Day-of-Week" },
    { k: "savings",     label: "Booking Savings" },
    { k: "correlation", label: "Route Correlations" },
    { k: "seasonal",    label: "Seasonal & Festivals" },
    { k: "simulator",   label: "Policy & ATF Simulator" },
  ]

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 24 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.02em" }}>
              Market Intelligence & Econometrics
            </h1>
            <DataOriginBadge origin="historical" customLabel={`${(data?.total_records || 0).toLocaleString()} RECORDS`} />
          </div>
          <p style={{ fontSize: 13.5, color: colors.textSecondary }}>
            Computed from paginated Supabase records — real day-of-week elasticities, Pearson route correlations, and macro fuel sensitivity modeling.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 22, flexWrap: "wrap" }}>
        {tabs.map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            style={{
              padding: "8px 16px",
              borderRadius: 9,
              border: `1px solid ${tab === t.k ? colors.blue : colors.border}`,
              background: tab === t.k ? "rgba(56,189,248,0.14)" : "rgba(255,255,255,0.03)",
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
          {tab === "patterns" && (
            <div className="grid-equal-2">
              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
                  Measured Day-of-Week Fare Multipliers
                </div>
                <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 16 }}>
                  1.00x = national mean across all stored travel dates
                </div>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={dow} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0.9, 1.1]} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} tickFormatter={(v) => `${v}x`} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v, _, p) => [`${v}x (₹${p.payload.avg_fare.toLocaleString("en-IN")})`, `${p.payload.samples} samples`]} contentStyle={{ ...glass.strong, borderRadius: 12, border: "none" }} />
                    <Bar dataKey="factor" radius={[5, 5, 0, 0]}>
                      {dow.map((d, i) => (
                        <Cell key={i} fill={d.cheap ? colors.green : colors.red} fillOpacity={0.85} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </GlassCard>

              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
                  Weekly Pricing Pressure Radar
                </div>
                <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 16 }}>
                  Observed multiplier symmetry across weekdays vs weekend peaks
                </div>
                <ResponsiveContainer width="100%" height={260}>
                  <RadarChart data={dow}>
                    <PolarGrid stroke="rgba(148,163,184,0.12)" />
                    <PolarAngleAxis dataKey="day" tick={{ fontSize: 11, fill: colors.textSecondary, fontFamily: fonts.mono }} />
                    <PolarRadiusAxis domain={[0.9, 1.05]} tick={{ fontSize: 9, fill: colors.textMuted }} />
                    <Radar name="Multiplier" dataKey="factor" stroke={colors.blue} fill={colors.blue} fillOpacity={0.22} />
                    <Tooltip contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
                  </RadarChart>
                </ResponsiveContainer>
              </GlassCard>
            </div>
          )}

          {tab === "savings" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
                  Live Advance Booking Savings Calculator
                </div>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
                  <select value={calcRoute} onChange={(e) => setCalcRoute(e.target.value)} style={{ flex: 1, minWidth: 150, background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 10, padding: "10px 12px", color: colors.textPrimary, fontFamily: fonts.mono }}>
                    {Object.keys(routeFares).map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </select>
                  <select value={calcWin} onChange={(e) => setCalcWin(e.target.value)} style={{ flex: 1, minWidth: 140, background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 10, padding: "10px 12px", color: colors.textPrimary, fontFamily: fonts.mono }}>
                    {windows.map((w) => (
                      <option key={w.window} value={w.window}>{w.window}</option>
                    ))}
                  </select>
                  <input type="number" min={1} max={9} value={calcPax} onChange={(e) => setCalcPax(Math.max(1, Math.min(9, Number(e.target.value))))} style={{ width: 90, background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 10, padding: "10px 12px", color: colors.textPrimary, fontFamily: fonts.mono }} />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                  <div style={{ ...glass.subtle, padding: 16, textAlign: "center" }}>
                    <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>T+1 LAST-MINUTE</div>
                    <div style={{ fontFamily: fonts.mono, fontSize: 22, fontWeight: 700, color: colors.red, marginTop: 4 }}>₹{estT1Route.toLocaleString("en-IN")}</div>
                  </div>
                  <div style={{ ...glass.subtle, padding: 16, textAlign: "center" }}>
                    <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>BOOK AT {calcWin}</div>
                    <div style={{ fontFamily: fonts.mono, fontSize: 22, fontWeight: 700, color: colors.blue, marginTop: 4 }}>₹{estPlanned.toLocaleString("en-IN")}</div>
                  </div>
                  <div style={{ ...glass.subtle, padding: 16, textAlign: "center" }}>
                    <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>EXPECTED SAVING</div>
                    <div style={{ fontFamily: fonts.mono, fontSize: 22, fontWeight: 700, color: colors.green, marginTop: 4 }}>
                      ₹{savedAmt.toLocaleString("en-IN")} ({savPct}%)
                    </div>
                  </div>
                </div>
              </GlassCard>

              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
                  Measured Savings Curve Across All Advance Windows
                </div>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={windows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                    <XAxis dataKey="window" tick={{ fontSize: 11, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v, _, p) => [`${v}% saved · ₹${p.payload.avg_fare.toLocaleString("en-IN")} avg`, `${p.payload.count} fares`]} contentStyle={{ ...glass.strong, borderRadius: 12, border: "none" }} />
                    <Bar dataKey="saving_pct" radius={[6, 6, 0, 0]} fill={colors.green} />
                  </BarChart>
                </ResponsiveContainer>
              </GlassCard>
            </div>
          )}

          {tab === "correlation" && (
            <div className="grid-equal-2">
              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 4 }}>
                  Cross-Route Price Dispersion Map
                </div>
                <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 14 }}>
                  Measured daily T+7 Pearson correlation across overlapping days
                </div>
                <ResponsiveContainer width="100%" height={270}>
                  <ScatterChart margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                    <XAxis type="number" dataKey="x" tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} />
                    <YAxis type="number" dataKey="y" tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} />
                    <ZAxis type="number" dataKey="z" range={[60, 320]} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null
                        const d = payload[0].payload
                        return (
                          <div style={{ ...glass.strong, padding: "10px 12px", borderRadius: 10 }}>
                            <div style={{ fontFamily: fonts.mono, fontWeight: 700, color: colors.blue }}>{d.route1} ↔ {d.route2}</div>
                            <div style={{ fontSize: 12, color: colors.textPrimary }}>Pearson r = {d.correlation} ({d.overlap_days}d)</div>
                          </div>
                        )
                      }}
                    />
                    <Scatter data={correlations} fill={colors.blue} fillOpacity={0.7} />
                  </ScatterChart>
                </ResponsiveContainer>
              </GlassCard>

              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>
                  Top Correlated Corridor Pairs (Measured Pearson r)
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {correlations.slice(0, 8).map((c, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 12px", borderRadius: 9, background: "rgba(255,255,255,0.025)", border: `1px solid ${colors.border}` }}>
                      <span style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>
                        {c.route1} ↔ {c.route2}
                      </span>
                      <span style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: 700, color: c.correlation >= 0.7 ? colors.green : colors.blue }}>
                        r = {c.correlation} ({c.overlap_days}d)
                      </span>
                    </div>
                  ))}
                </div>
              </GlassCard>
            </div>
          )}

          {tab === "seasonal" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
                  Monthly DGCA Aviation Demand Cycle
                </div>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={monthly} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                    <YAxis domain={[90, 120]} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
                    <Bar dataKey="index" radius={[5, 5, 0, 0]}>
                      {monthly.map((m, i) => (
                        <Cell key={i} fill={m.index >= 110 ? colors.red : m.index >= 102 ? colors.amber : colors.green} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </GlassCard>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(250px, 100%), 1fr))", gap: 12 }}>
                {festivals.map((f) => (
                  <GlassCard key={f.name} padding={16} style={{ borderLeft: `3px solid ${f.surge >= 32 ? colors.red : colors.amber}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary }}>{f.name}</span>
                      <span style={{ fontFamily: fonts.mono, fontSize: 16, fontWeight: 700, color: colors.red }}>+{f.surge}%</span>
                    </div>
                    <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginBottom: 8 }}>
                      Window: {f.window} · {f.impact} Impact
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {f.routes.map((rt) => (
                        <span key={rt} style={{ fontFamily: fonts.mono, fontSize: 10, padding: "2px 7px", borderRadius: 5, background: "rgba(255,255,255,0.05)", color: colors.textSecondary }}>
                          {rt}
                        </span>
                      ))}
                    </div>
                  </GlassCard>
                ))}
              </div>
            </div>
          )}

          {tab === "simulator" && (
            <div className="grid-2-col">
              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary, marginBottom: 6 }}>
                  Macro CPI & ATF Jet Fuel Shock Simulator
                </div>
                <div style={{ fontSize: 12.5, color: colors.textSecondary, marginBottom: 18 }}>
                  Stress-test FareSync National Index & MoSPI CPI-Transport sensitivity to aviation fuel spikes, festive demand surges, and carrier capacity cuts.
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {[
                    { label: "ATF Jet Fuel Change", val: atfPct, set: setAtfPct, min: -30, max: 50 },
                    { label: "Passenger Demand Shock", val: demandPct, set: setDemandPct, min: -25, max: 40 },
                    { label: "Airline Fleet Capacity Cut", val: capCutPct, set: setCapCutPct, min: 0, max: 35 },
                  ].map((s) => (
                    <div key={s.label}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                        <span style={{ color: colors.textSecondary, fontWeight: 600 }}>{s.label}</span>
                        <span style={{ fontFamily: fonts.mono, fontWeight: 700, color: s.val > 0 ? colors.red : colors.green }}>
                          {s.val > 0 ? "+" : ""}
                          {s.val}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={s.min}
                        max={s.max}
                        value={s.val}
                        onChange={(e) => s.set(Number(e.target.value))}
                        style={{ width: "100%", accentColor: colors.blue }}
                      />
                    </div>
                  ))}
                </div>

                {simResult && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginTop: 22 }}>
                    <div style={{ ...glass.subtle, padding: 12, textAlign: "center" }}>
                      <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted }}>PROJECTED INDEX</div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 22, fontWeight: 700, color: colors.blue, marginTop: 4 }}>{simResult.projected_apix}</div>
                    </div>
                    <div style={{ ...glass.subtle, padding: 12, textAlign: "center" }}>
                      <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted }}>INDEX DELTA</div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 22, fontWeight: 700, color: simResult.apix_delta_pts >= 0 ? colors.red : colors.green, marginTop: 4 }}>
                        {simResult.apix_delta_pts >= 0 ? "+" : ""}
                        {simResult.apix_delta_pts}
                      </div>
                    </div>
                    <div style={{ ...glass.subtle, padding: 12, textAlign: "center" }}>
                      <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted }}>CPI-TRANSPORT</div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 22, fontWeight: 700, color: colors.amber, marginTop: 4 }}>
                        {simResult.estimated_cpi_impact_bps >= 0 ? "+" : ""}
                        {simResult.estimated_cpi_impact_bps} bps
                      </div>
                    </div>
                  </div>
                )}
              </GlassCard>

              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>
                  Simulated Corridor Fare Impact
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {(simResult?.route_impacts || []).map((r) => (
                    <div key={r.route} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 12px", borderRadius: 9, background: "rgba(255,255,255,0.025)", border: `1px solid ${colors.border}` }}>
                      <div>
                        <span style={{ fontFamily: fonts.mono, fontWeight: 700, fontSize: 12, color: colors.blue }}>{r.route}</span>
                        <span style={{ fontSize: 12, color: colors.textSecondary, marginLeft: 8 }}>{r.name}</span>
                      </div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 12 }}>
                        <span style={{ color: colors.textMuted }}>₹{r.current_fare.toLocaleString("en-IN")} → </span>
                        <span style={{ color: colors.textPrimary, fontWeight: 700 }}>₹{r.projected_fare.toLocaleString("en-IN")}</span>
                        <span style={{ color: r.impact_pct >= 0 ? colors.red : colors.green, marginLeft: 8 }}>
                          ({r.impact_pct >= 0 ? "+" : ""}{r.impact_pct}%)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </GlassCard>
            </div>
          )}
        </>
      )}
    </div>
  )
}
