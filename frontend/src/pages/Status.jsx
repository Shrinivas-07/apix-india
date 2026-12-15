import { useEffect, useState } from "react"
import { fetchSystemHealth } from "../api"
import GlassCard from "../components/GlassCard"
import { IconShieldCheck } from "../components/Icons"
import Skeleton from "../components/Skeleton"
import StatCard from "../components/StatCard"
import { colors, fonts } from "../styles/theme"

export default function Status() {
  const [loading, setLoading] = useState(true)
  const [health, setHealth] = useState(null)

  useEffect(() => {
    fetchSystemHealth()
      .then(setHealth)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const pipe = health?.pipeline || {}
  const stats = health?.stats || {}

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <IconShieldCheck size={24} color={colors.green} />
        <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary }}>
          Pipeline Observability & Data Trust
        </h1>
      </div>
      <p style={{ fontSize: 13.5, color: colors.textSecondary, marginBottom: 24 }}>
        Live Supabase sync verification, pagination integrity, and ETL schedule status.
      </p>

      {loading ? (
        <Skeleton h={240} radius={16} />
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 20 }}>
            <StatCard label="API Status" value={(health?.status || "unknown").toUpperCase()} sub={`v${health?.version || "2.0.0"}`} accentColor={colors.green} />
            <StatCard label="Database Backend" value={(health?.database || "supabase").toUpperCase()} sub={`Key mode: ${health?.key_mode}`} accentColor={colors.blue} />
            <StatCard label="Total DB Records" value={(stats.total_fare_records || 0).toLocaleString()} sub={`${(stats.clean_market_records || 0).toLocaleString()} clean`} accentColor={colors.purple} />
            <StatCard label="Live Scrapes" value={(stats.live_scraped_records || 0).toLocaleString()} sub={`Last route: ${pipe.last_route || "—"}`} accentColor={colors.amber} />
          </div>

          <GlassCard>
            <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
              ETL & Index Sync Telemetry
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, fontFamily: fonts.mono, fontSize: 12 }}>
              <div>
                <div style={{ color: colors.textMuted, fontSize: 10 }}>LAST LIVE SCRAPE</div>
                <div style={{ color: colors.textPrimary, marginTop: 4 }}>{pipe.last_scrape || "—"}</div>
              </div>
              <div>
                <div style={{ color: colors.textMuted, fontSize: 10 }}>FRESHNESS STATE</div>
                <div style={{ color: colors.green, marginTop: 4 }}>{(pipe.status || "—").toUpperCase()}</div>
              </div>
              <div>
                <div style={{ color: colors.textMuted, fontSize: 10 }}>LATEST INDEX DATE</div>
                <div style={{ color: colors.blue, marginTop: 4 }}>
                  {health?.latest_index?.date} (Index {health?.latest_index?.apix_value})
                </div>
              </div>
              <div>
                <div style={{ color: colors.textMuted, fontSize: 10 }}>AUTOMATION SCHEDULE</div>
                <div style={{ color: colors.textPrimary, marginTop: 4 }}>{pipe.schedule || "Daily 11:30 PM IST"}</div>
              </div>
            </div>
          </GlassCard>

          {typeof window !== "undefined" && window.FareSyncAndroid && (
            <GlassCard style={{ marginTop: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <div style={{ fontFamily: fonts.display, fontSize: 15, fontWeight: 700, color: colors.textPrimary }}>
                    Android Live Auto-Sync Engine
                  </div>
                  <div style={{ fontFamily: fonts.mono, fontSize: 11.5, color: colors.textMuted, marginTop: 4 }}>
                    Active source: {window.FareSyncAndroid.getActiveSource?.() || "bundled"} · APK v{window.FareSyncAndroid.getAppVersion?.() || "3.0.0"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => window.FareSyncAndroid.openSyncSettings()}
                  style={{
                    padding: "9px 14px",
                    borderRadius: 10,
                    background: "rgba(56, 189, 248, 0.14)",
                    border: "1px solid rgba(56, 189, 248, 0.35)",
                    color: colors.blue,
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Configure Live Vercel URL
                </button>
              </div>
            </GlassCard>
          )}
        </>
      )}
    </div>
  )
}
