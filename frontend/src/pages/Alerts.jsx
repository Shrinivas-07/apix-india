import { useEffect, useState } from "react"
import { createAlert, deleteAlert, fetchAlerts, fetchRoutes } from "../api"
import GlassCard from "../components/GlassCard"
import { IconBell } from "../components/Icons"
import { colors, fonts } from "../styles/theme"

export default function Alerts() {
  const [alerts, setAlerts] = useState([])
  const [routes, setRoutes] = useState([])
  const [selectedRoute, setSelectedRoute] = useState("DEL-BOM")
  const [targetFare, setTargetFare] = useState(4200)
  const [contact, setContact] = useState("")
  const [channel, setChannel] = useState("email")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    Promise.allSettled([fetchAlerts(), fetchRoutes(true)]).then(([a, r]) => {
      if (a.status === "fulfilled") setAlerts(a.value?.alerts || [])
      if (r.status === "fulfilled") setRoutes(r.value?.routes || [])
    })
  }, [])

  async function handleAdd(e) {
    e.preventDefault()
    if (!contact.trim()) return
    setSubmitting(true)
    try {
      const [origin, destination] = selectedRoute.split("-")
      const res = await createAlert({
        origin,
        destination,
        target_fare: Number(targetFare),
        contact,
        channel,
        ai_auto_buy: true,
      })
      if (res?.alert) setAlerts((prev) => [res.alert, ...prev])
      setContact("")
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(id) {
    await deleteAlert(id)
    setAlerts((prev) => prev.filter((a) => a.id !== id))
  }

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.02em", marginBottom: 6 }}>
          Smart Fare Drop Watchlist & AI Alerts
        </h1>
        <p style={{ fontSize: 13.5, color: colors.textSecondary }}>
          Get notified automatically when a corridor hits your target price or when the AI Fare Oracle triggers a Buy-Now floor signal.
        </p>
      </div>

      <div className="grid-2-col">
        <GlassCard>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <IconBell size={16} color={colors.green} />
            <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary }}>
              Create New Price Watch
            </div>
          </div>

          <form onSubmit={handleAdd} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, marginBottom: 5 }}>CORRIDOR</div>
              <select
                value={selectedRoute}
                onChange={(e) => setSelectedRoute(e.target.value)}
                style={{ width: "100%", background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 10, padding: "10px 12px", color: colors.textPrimary, fontFamily: fonts.mono }}
              >
                {(routes.length ? routes : [{ route: "DEL-BOM", name: "Delhi -> Mumbai" }]).map((r) => (
                  <option key={r.route} value={r.route}>
                    {r.route} — {r.name} {r.avg_fare ? `(avg ₹${r.avg_fare.toLocaleString("en-IN")})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 130 }}>
                <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, marginBottom: 5 }}>TARGET BASE FARE (INR)</div>
                <input
                  type="number"
                  value={targetFare}
                  onChange={(e) => setTargetFare(e.target.value)}
                  style={{ width: "100%", background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 10, padding: "10px 12px", color: colors.textPrimary, fontFamily: fonts.mono }}
                />
              </div>
              <div style={{ flex: 1, minWidth: 130 }}>
                <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, marginBottom: 5 }}>CHANNEL</div>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  style={{ width: "100%", background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 10, padding: "10px 12px", color: colors.textPrimary }}
                >
                  <option value="email">Email</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="webhook">Webhook URL</option>
                </select>
              </div>
            </div>

            <div>
              <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted, marginBottom: 5 }}>DESTINATION CONTACT</div>
              <input
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="you@domain.com or +91-98..."
                required
                style={{ width: "100%", background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 10, padding: "10px 12px", color: colors.textPrimary }}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{
                background: "linear-gradient(135deg, #059669, #10b981)",
                border: "none",
                borderRadius: 10,
                color: "#fff",
                padding: "11px 18px",
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              {submitting ? "Activating..." : "Activate AI Alert"}
            </button>
          </form>
        </GlassCard>

        <GlassCard>
          <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary, marginBottom: 14 }}>
            Active Watchlist ({alerts.length})
          </div>
          {alerts.length === 0 ? (
            <div style={{ padding: 28, textAlign: "center", fontSize: 13, color: colors.textMuted }}>
              No active price alerts yet. Create one to monitor corridor dips.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {alerts.map((a) => (
                <div
                  key={a.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "12px 14px",
                    borderRadius: 11,
                    background: "rgba(255,255,255,0.03)",
                    border: `1px solid ${colors.border}`,
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontFamily: fonts.mono, fontSize: 14, fontWeight: 700, color: colors.blue }}>
                      {a.route} ≤ ₹{Number(a.target_fare).toLocaleString("en-IN")}
                    </div>
                    <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                      {a.channel} · {a.contact}
                    </div>
                  </div>
                  <button
                    onClick={() => handleDelete(a.id)}
                    style={{
                      background: "rgba(244,63,94,0.12)",
                      border: "1px solid rgba(244,63,94,0.3)",
                      color: colors.red,
                      borderRadius: 8,
                      padding: "6px 10px",
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  )
}
