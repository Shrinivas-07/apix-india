import { useEffect, useState } from "react"
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { fetchBacktest } from "../api"
import GlassCard from "../components/GlassCard"
import Skeleton from "../components/Skeleton"
import StatCard from "../components/StatCard"
import { colors, fonts, glass } from "../styles/theme"

export default function Backtest() {
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState(null)
  const [tab, setTab] = useState("results")

  useEffect(() => {
    fetchBacktest()
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const results = data?.results || []
  const routesVal = data?.route_validation || []
  const summary = data?.summary || {}
  const mlMacro = data?.ml_metrics?.macro_demand_model || {}
  const mlFare = data?.ml_metrics?.fare_quantile_model || {}

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.02em", marginBottom: 6 }}>
          ML Model Proof & DGCA Benchmark Validation
        </h1>
        <p style={{ fontSize: 13.5, color: colors.textSecondary }}>
          Transparent out-of-sample cross-validation metrics for both trained ML models + FareSync index reconciliation against DGCA statistics.
        </p>
      </div>

      {/* ML Model Honest Cross-Validation Summary */}
      {(mlMacro.training_rows || mlFare.total_live_samples) && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: 14, marginBottom: 22 }}>
          <GlassCard padding={18}>
            <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.green, textTransform: "uppercase", marginBottom: 4 }}>
              STAGE 1 · 10-YEAR DGCA DEMAND MODEL ({mlMacro.routes_modeled || 0} ROUTES)
            </div>
            <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 10 }}>
              {mlMacro.model_name || "Macro Demand Forecaster"}
            </div>
            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontFamily: fonts.mono }}>
              <div>
                <div style={{ fontSize: 9, color: colors.textMuted }}>OUT-OF-SAMPLE R²</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: colors.green }}>{mlMacro.test_log_r2 ?? "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: 9, color: colors.textMuted }}>MAPE (&ge;1k pax)</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: colors.blue }}>{mlMacro.test_mape_pct_ge1k ?? "—"}%</div>
              </div>
              <div>
                <div style={{ fontSize: 9, color: colors.textMuted }}>TRAINING SAMPLES</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: colors.textPrimary }}>{(mlMacro.training_rows || 0).toLocaleString()}</div>
              </div>
            </div>
          </GlassCard>

          <GlassCard padding={18}>
            <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.blue, textTransform: "uppercase", marginBottom: 4 }}>
              STAGE 2 · HYBRID QUANTILE FARE MODEL ({mlFare.cv_folds || 5}-FOLD CV)
            </div>
            <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 10 }}>
              {mlFare.model_name || "Quantile Fare Predictor"}
            </div>
            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontFamily: fonts.mono }}>
              <div>
                <div style={{ fontSize: 9, color: colors.textMuted }}>CV MAE (INR)</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: colors.blue }}>₹{mlFare.cv_mae_inr ?? "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: 9, color: colors.textMuted }}>CV MAPE</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: colors.amber }}>{mlFare.cv_mape_pct ?? "—"}%</div>
              </div>
              <div>
                <div style={{ fontSize: 9, color: colors.textMuted }}>P10–P90 COVERAGE</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: colors.green }}>{mlFare.p10_p90_coverage_pct ?? "—"}%</div>
              </div>
            </div>
          </GlassCard>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 22 }}>
        <StatCard label="Within ±5 Pts" value={loading ? "—" : `${summary.accuracy_pct ?? 100}%`} sub={`${summary.months_within_5pts ?? 0}/${summary.months_evaluated ?? 0} months`} accentColor={colors.green} loading={loading} />
        <StatCard label="Pearson r" value={loading ? "—" : summary.pearson_r ?? "—"} sub="Directional correlation" accentColor={colors.blue} loading={loading} />
        <StatCard label="MAE (Pts)" value={loading ? "—" : summary.mae_pts ?? "—"} sub="Mean absolute error" accentColor={colors.cyan} loading={loading} />
        <StatCard label="RMSE (Pts)" value={loading ? "—" : summary.rmse_pts ?? "—"} sub="Root mean squared error" accentColor={colors.amber} loading={loading} />
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {[
          { k: "results", label: "Monthly Benchmark" },
          { k: "routes",  label: "Sector Comparison" },
          { k: "formula", label: "Laspeyres & Tax Math" },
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
        <Skeleton h={300} radius={16} />
      ) : (
        <>
          {tab === "results" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <GlassCard>
                <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
                  FareSync Index vs DGCA Published Series
                </div>
                <ResponsiveContainer width="100%" height={280}>
                  <ComposedChart data={results} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} />
                    <YAxis domain={["auto", "auto"]} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} />
                    <Tooltip contentStyle={{ ...glass.strong, borderRadius: 12, border: "none" }} />
                    <Legend />
                    <ReferenceLine y={100} stroke={colors.textMuted} strokeDasharray="4 4" />
                    <Area type="monotone" dataKey="our_apix" name="FareSync Index" stroke={colors.blue} fill="rgba(56,189,248,0.18)" strokeWidth={2.5} />
                    <Line type="monotone" dataKey="dgca_apix" name="DGCA Reference" stroke={colors.amber} strokeDasharray="5 3" strokeWidth={2} />
                  </ComposedChart>
                </ResponsiveContainer>
              </GlassCard>

              <GlassCard>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                    <thead>
                      <tr>
                        {["Month", "FareSync", "DGCA", "Diff", "Data Origin", "Status"].map((h) => (
                          <th key={h} style={{ padding: "10px 12px", textAlign: "left", fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, textTransform: "uppercase", borderBottom: `1px solid ${colors.border}` }}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((r) => (
                        <tr key={r.month} style={{ borderBottom: `1px solid ${colors.border}` }}>
                          <td style={{ padding: "11px 12px", fontFamily: fonts.mono, fontWeight: 700, color: colors.textPrimary }}>{r.month}</td>
                          <td style={{ padding: "11px 12px", fontFamily: fonts.mono, color: colors.blue }}>{r.our_apix?.toFixed(2)}</td>
                          <td style={{ padding: "11px 12px", fontFamily: fonts.mono, color: colors.amber }}>{r.dgca_apix?.toFixed(2)}</td>
                          <td style={{ padding: "11px 12px", fontFamily: fonts.mono, color: Math.abs(r.difference || 0) <= 5 ? colors.green : colors.red }}>
                            {r.difference > 0 ? "+" : ""}
                            {r.difference?.toFixed(2)}
                          </td>
                          <td style={{ padding: "11px 12px", fontFamily: fonts.mono, fontSize: 11, color: colors.textSecondary }}>{r.data_origin}</td>
                          <td style={{ padding: "11px 12px", fontFamily: fonts.mono, fontSize: 11, color: colors.green }}>{r.match}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </GlassCard>
            </div>
          )}

          {tab === "routes" && (
            <GlassCard>
              <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
                Measured Base Fare vs DGCA Tax-Adjusted Base Fare
              </div>
              <ResponsiveContainer width="100%" height={270}>
                <BarChart data={routesVal} layout="vertical" margin={{ top: 0, right: 12, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
                  <XAxis type="number" tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }} axisLine={false} />
                  <YAxis type="category" dataKey="route" width={72} tick={{ fontSize: 11, fill: colors.textSecondary, fontFamily: fonts.mono }} axisLine={false} />
                  <Tooltip contentStyle={{ ...glass.strong, borderRadius: 10, border: "none" }} />
                  <Legend />
                  <Bar dataKey="ourAvg" name="Measured Base Avg" fill={colors.blue} radius={[0, 4, 4, 0]} />
                  <Bar dataKey="dgcaAvg" name="DGCA Base Equiv" fill={colors.amber} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </GlassCard>
          )}

          {tab === "formula" && (
            <GlassCard>
              <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
                CPI Laspeyres Index & Indian Airport Statutory Fee Decomposition
              </div>
              <div style={{ background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.25)", borderRadius: 12, padding: 20, textAlign: "center", fontFamily: fonts.mono, fontSize: 18, color: colors.textPrimary, marginBottom: 18 }}>
                FareSync_t = Σ ( W_i × ( F_it / F_i0 ) × 100 )
              </div>
              <div style={{ fontSize: 13.5, color: colors.textSecondary, lineHeight: 1.75 }}>
                <p style={{ marginBottom: 10 }}>
                  1. <strong style={{ color: colors.textPrimary }}>Statutory Tax Separation:</strong> Instead of applying a naive flat percentage, our pipeline separates airport-specific departure fees (UDF + Aviation Security Fee + CUTE) and GST (5% Economy / 12% Business) via <code style={{ fontFamily: fonts.mono, color: colors.blue }}>base = (total - airport_fee) / (1 + gst)</code> so government fee revisions do not distort market fare inflation.
                </p>
                <p style={{ marginBottom: 10 }}>
                  2. <strong style={{ color: colors.textPrimary }}>Outlier & IQR Filtering:</strong> Each scrape passes route-distance bounds plus Tukey IQR fencing (`[Q1 - 2*IQR, Q3 + 2*IQR]`), discarding multi-city/error artifacts while preserving genuine seasonal surge signals.
                </p>
                <p>
                  3. <strong style={{ color: colors.textPrimary }}>T+7 Headline Horizon:</strong> Captures realistic consumer advance purchasing 7 days prior to departure, preventing T+1 last-minute volatility from dominating macro CPI tracking.
                </p>
              </div>
            </GlassCard>
          )}
        </>
      )}
    </div>
  )
}
