import { useState } from "react"
import { createAlert } from "../api"
import { colors, fonts, glass } from "../styles/theme"
import { IconBell, IconClose } from "./Icons"

function buildBookingUrl(flight, airline) {
  const origin = flight.origin || "DEL"
  const dest = flight.destination || "BOM"
  const date =
    flight.travel_date ||
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  const d = new Date(date)
  const ddmm = `${String(d.getDate()).padStart(2, "0")}${String(d.getMonth() + 1).padStart(2, "0")}${d.getFullYear()}`

  const urls = {
    "IndiGo":     `https://www.goindigo.in/flight-booking.html?origin=${origin}&destination=${dest}&departure=${date}&adult=1&child=0&infant=0&travelClass=ECONOMY&tripType=O`,
    "Air India":  `https://www.airindia.com/in/en/book/flights.html?tripType=O&src=${origin}&dst=${dest}&departDate=${date}&adult=1&child=0&infant=0&cabin=E`,
    "Akasa Air":  `https://www.akasaair.com/booking?from=${origin}&to=${dest}&depart=${date}&adults=1&type=OW`,
    "SpiceJet":   `https://book.spicejet.com/?from=${origin}&to=${dest}&depart_date=${date}&adults=1&child=0&infant=0&way=O`,
    "MakeMyTrip": `https://www.makemytrip.com/flight/search?itinerary=${origin}-${dest}-${ddmm}&tripType=O&paxType=A-1_C-0_I-0&intl=false`,
    "Ixigo":      `https://www.ixigo.com/search/result/flight?from=${origin}&to=${dest}&date=${date}&adults=1&children=0&infants=0&class=e`,
  }
  return urls[airline] || urls["MakeMyTrip"]
}

export default function BookingPanel({ flight, onClose }) {
  const [targetFare, setTargetFare] = useState(
    Math.max(1200, Math.round((flight?.total_fare || 4500) * 0.9))
  )
  const [contact, setContact] = useState("")
  const [alertSaved, setAlertSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  if (!flight) return null

  const bookingLinks = [
    { name: "IndiGo",     tag: "Direct Airline", accent: "#38bdf8" },
    { name: "Air India",  tag: "Direct Airline", accent: "#f43f5e" },
    { name: "Akasa Air",  tag: "Direct Airline", accent: "#f59e0b" },
    { name: "SpiceJet",   tag: "Direct Airline", accent: "#fb923c" },
    { name: "MakeMyTrip", tag: "OTA Comparison", accent: "#818cf8" },
    { name: "Ixigo",      tag: "OTA Comparison", accent: "#10b981" },
  ]

  async function handleSaveAlert(e) {
    e.preventDefault()
    if (!contact.trim()) return
    setSaving(true)
    try {
      await createAlert({
        origin: flight.origin || "DEL",
        destination: flight.destination || "BOM",
        target_fare: Number(targetFare),
        contact,
        channel: contact.includes("@") ? "email" : "whatsapp",
        ai_auto_buy: true,
      })
      setAlertSaved(true)
    } catch {
      setAlertSaved(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(2, 6, 23, 0.72)",
          backdropFilter: "blur(6px)",
          zIndex: 2000,
        }}
      />
      <div
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(450px, 100vw)",
          zIndex: 2001,
          ...glass.strong,
          borderRadius: "20px 0 0 20px",
          padding: 26,
          animation: "slide-in-right 0.25s ease",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ fontFamily: fonts.display, fontSize: 20, fontWeight: 700, color: colors.textPrimary }}>
              Book or Watch Corridor
            </div>
            <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4 }}>
              Official airline redirects + automated AI price-drop alert
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close panel"
            style={{
              background: "rgba(255,255,255,0.06)",
              border: `1px solid ${colors.borderStrong}`,
              borderRadius: 10,
              color: colors.textPrimary,
              width: 34,
              height: 34,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <IconClose size={16} />
          </button>
        </div>

        {/* Summary card */}
        <div
          style={{
            background: "rgba(56, 189, 248, 0.08)",
            border: "1px solid rgba(56, 189, 248, 0.24)",
            borderRadius: 14,
            padding: 18,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ fontFamily: fonts.mono, fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>
              {flight.origin} → {flight.destination}
            </div>
            <div style={{ fontFamily: fonts.mono, fontSize: 22, fontWeight: 700, color: colors.blue }}>
              ₹{(flight.total_fare || 0).toLocaleString("en-IN")}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
            <div>
              <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>
                Carrier
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, color: colors.textPrimary }}>
                {flight.carrier || "Best"}
              </div>
            </div>
            <div>
              <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>
                Travel Date
              </div>
              <div style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: 600, color: colors.textPrimary }}>
                {flight.travel_date || "Flexible"}
              </div>
            </div>
            <div>
              <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>
                Base Fare
              </div>
              <div style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: 600, color: colors.textPrimary }}>
                ₹{(flight.base_fare || 0).toLocaleString("en-IN")}
              </div>
            </div>
          </div>
        </div>

        {/* Price Alert Quick Setup */}
        <form
          onSubmit={handleSaveAlert}
          style={{
            background: "rgba(16, 185, 129, 0.06)",
            border: "1px solid rgba(16, 185, 129, 0.24)",
            borderRadius: 14,
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: colors.green }}>
            <IconBell size={15} />
            Set Price Drop & AI Buy Alert
          </div>
          {alertSaved ? (
            <div style={{ fontSize: 12, color: colors.textPrimary }}>
              Alert active for {flight.origin}-{flight.destination} below ₹{Number(targetFare).toLocaleString("en-IN")}.
            </div>
          ) : (
            <>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="number"
                  value={targetFare}
                  onChange={(e) => setTargetFare(e.target.value)}
                  placeholder="Target INR"
                  style={{
                    width: 115,
                    background: colors.bg,
                    border: `1px solid ${colors.borderStrong}`,
                    borderRadius: 8,
                    padding: "8px 10px",
                    color: colors.textPrimary,
                    fontFamily: fonts.mono,
                    fontSize: 13,
                    outline: "none",
                  }}
                />
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Email or WhatsApp number"
                  required
                  style={{
                    flex: 1,
                    background: colors.bg,
                    border: `1px solid ${colors.borderStrong}`,
                    borderRadius: 8,
                    padding: "8px 10px",
                    color: colors.textPrimary,
                    fontSize: 12,
                    outline: "none",
                  }}
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                style={{
                  background: "linear-gradient(135deg, #059669, #10b981)",
                  border: "none",
                  borderRadius: 8,
                  color: "#fff",
                  padding: "9px 14px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {saving ? "Activating..." : "Notify Me on Drop"}
              </button>
            </>
          )}
        </form>

        {/* Booking links */}
        <div>
          <div
            style={{
              fontFamily: fonts.mono,
              fontSize: 10,
              color: colors.textMuted,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              marginBottom: 10,
            }}
          >
            Continue to Official Carrier / OTA
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {bookingLinks.map((site) => (
              <a
                key={site.name}
                href={buildBookingUrl(flight, site.name)}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 14px",
                  background: "rgba(255,255,255,0.03)",
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  textDecoration: "none",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: site.accent }} />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: colors.textPrimary }}>{site.name}</div>
                    <div style={{ fontSize: 11, color: colors.textMuted }}>{site.tag}</div>
                  </div>
                </div>
                <span style={{ fontFamily: fonts.mono, fontSize: 12, color: site.accent }}>Open ↗</span>
              </a>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
