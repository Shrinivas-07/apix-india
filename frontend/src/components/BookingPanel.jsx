import { useState } from "react"
import { createAlert } from "../api"
import { colors, fonts, glass } from "../styles/theme"
import { IconBell, IconClose } from "./Icons"

function buildVerifiedBookingMeta(flight) {
  const origin = (flight.origin || "DEL").toUpperCase()
  const dest = (flight.destination || "BOM").toUpperCase()
  const dateStr = (
    flight.travel_date ||
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  ).slice(0, 10)

  const [y, m, d] = dateStr.split("-")
  const yymmdd = `${y.slice(2)}${m}${d}`
  const ddmmyyyy = `${d}${m}${y}`
  const ddSlashMm = `${d}/${m}/${y}`
  const gfQuery = encodeURIComponent(`Flights to ${dest} from ${origin} on ${dateStr} oneway`)

  const serverLinks = flight.booking_links
  const otaLinks = serverLinks?.ota_links || [
    {
      name: "Google Flights",
      tag: "Verified Date Deep Link",
      accent: "#38bdf8",
      url: `https://www.google.com/travel/flights?q=${gfQuery}&curr=INR&hl=en&gl=in`,
    },
    {
      name: "Skyscanner India",
      tag: "Verified Date Deep Link",
      accent: "#0ea5e9",
      url: `https://www.skyscanner.co.in/transport/flights/${origin.toLowerCase()}/${dest.toLowerCase()}/${yymmdd}/?adultsv2=1&cabinclass=economy&rtn=0`,
    },
    {
      name: "Ixigo",
      tag: "Verified DDMMYYYY Link",
      accent: "#10b981",
      url: `https://www.ixigo.com/search/result/flight?from=${origin}&to=${dest}&date=${ddmmyyyy}&returnDate=&adults=1&children=0&infants=0&class=e`,
    },
    {
      name: "Cleartrip",
      tag: "Verified DD/MM/YYYY Link",
      accent: "#f97316",
      url: `https://www.cleartrip.com/flights/results?adults=1&childs=0&infants=0&class=Economy&depart_date=${ddSlashMm}&from=${origin}&to=${dest}&intl=n`,
    },
    {
      name: "MakeMyTrip",
      tag: "OTA Comparison",
      accent: "#818cf8",
      url: `https://www.makemytrip.com/flight/search?itinerary=${origin}-${dest}-${ddSlashMm}&tripType=O&paxType=A-1_C-0_I-0&intl=false&cabinClass=E`,
    },
  ]

  const airlinePortals = serverLinks?.airline_portals || [
    { name: "IndiGo",            tag: "Official Carrier Portal", accent: "#38bdf8", url: "https://www.goindigo.in/" },
    { name: "Air India",         tag: "Official Carrier Portal", accent: "#f43f5e", url: "https://www.airindia.com/" },
    { name: "Akasa Air",         tag: "Official Carrier Portal", accent: "#f59e0b", url: "https://www.akasaair.com/" },
    { name: "Air India Express", tag: "Official Carrier Portal", accent: "#ec4899", url: "https://www.airindiaexpress.com/" },
    { name: "SpiceJet",          tag: "Official Carrier Portal", accent: "#fb923c", url: "https://www.spicejet.com/" },
  ]

  const summaryParts = [flight.carrier || "Flight"]
  if (flight.flight_number) summaryParts.push(flight.flight_number)
  summaryParts.push(`${origin} -> ${dest}`)
  summaryParts.push(dateStr)
  if (flight.dep_time_local) {
    summaryParts.push(
      flight.arr_time_local
        ? `${flight.dep_time_local} - ${flight.arr_time_local}`
        : flight.dep_time_local
    )
  }
  if (flight.total_fare) summaryParts.push(`INR ${Number(flight.total_fare).toLocaleString("en-IN")}`)

  return {
    otaLinks,
    airlinePortals,
    copyText: serverLinks?.itinerary_copy_text || summaryParts.join(" | "),
  }
}

export default function BookingPanel({ flight, onClose }) {
  const [targetFare, setTargetFare] = useState(
    Math.max(1200, Math.round((flight?.total_fare || 4500) * 0.9))
  )
  const [contact, setContact] = useState("")
  const [alertSaved, setAlertSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [copiedPortal, setCopiedPortal] = useState("")

  if (!flight) return null

  const { otaLinks, airlinePortals, copyText } = buildVerifiedBookingMeta(flight)

  async function handleCopyAndLaunch(siteName) {
    try {
      await navigator.clipboard.writeText(copyText)
      setCopiedPortal(siteName)
      setTimeout(() => setCopiedPortal(""), 3500)
    } catch {}
  }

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
          width: "min(460px, 100vw)",
          zIndex: 2001,
          ...glass.strong,
          borderRadius: "20px 0 0 20px",
          padding: 24,
          animation: "slide-in-right 0.25s ease",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ fontFamily: fonts.display, fontSize: 20, fontWeight: 700, color: colors.textPrimary }}>
              Book or Watch Corridor
            </div>
            <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4 }}>
              Verified date-exact metasearch links + direct carrier portals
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

        {/* Summary card with Aircraft & Timing Details */}
        <div
          style={{
            background: "rgba(56, 189, 248, 0.08)",
            border: "1px solid rgba(56, 189, 248, 0.24)",
            borderRadius: 14,
            padding: 16,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div>
              <div style={{ fontFamily: fonts.mono, fontSize: 21, fontWeight: 700, color: colors.textPrimary }}>
                {flight.origin} → {flight.destination}
              </div>
              {(flight.flight_number || flight.aircraft_type) && (
                <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.blue, marginTop: 2 }}>
                  {[flight.flight_number, flight.aircraft_type].filter(Boolean).join(" · ")}
                </div>
              )}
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
                {flight.carrier || "Domestic"}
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
                Baggage
              </div>
              <div style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: 600, color: colors.textPrimary }}>
                {flight.baggage_checkin_kg ? `${flight.baggage_checkin_kg}kg + ${flight.baggage_cabin_kg || 7}kg` : "15kg + 7kg"}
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
            padding: 15,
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
                    width: 112,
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

        {/* Verified OTA & Metasearch Deep Links */}
        <div>
          <div
            style={{
              fontFamily: fonts.mono,
              fontSize: 10,
              color: colors.textMuted,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              marginBottom: 8,
            }}
          >
            Direct Date-Verified Search Links
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {otaLinks.map((site) => (
              <a
                key={site.name}
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 14px",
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
                    <div style={{ fontSize: 10.5, color: colors.textMuted }}>{site.tag}</div>
                  </div>
                </div>
                <span style={{ fontFamily: fonts.mono, fontSize: 12, color: site.accent }}>Search Live ↗</span>
              </a>
            ))}
          </div>
        </div>

        {/* Safe Official Carrier Portals (no broken stateless query strings) */}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div
              style={{
                fontFamily: fonts.mono,
                fontSize: 10,
                color: colors.textMuted,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
              }}
            >
              Official Airline Websites (Fresh Session)
            </div>
            {copiedPortal && (
              <span style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.green }}>
                ✓ Itinerary copied!
              </span>
            )}
          </div>
          <div style={{ fontSize: 11, color: colors.textMuted, marginBottom: 8, lineHeight: 1.45 }}>
            Airline booking engines require an active session cookie. Clicking copies{" "}
            <span style={{ fontFamily: fonts.mono, color: colors.textSecondary }}>{copyText}</span>{" "}
            and opens the official homepage safely without errors.
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
            {airlinePortals.map((airline) => (
              <a
                key={airline.name}
                href={airline.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => handleCopyAndLaunch(airline.name)}
                style={{
                  flex: "1 1 130px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "9px 12px",
                  background: airline.is_primary ? "rgba(56,189,248,0.12)" : "rgba(255,255,255,0.03)",
                  border: `1px solid ${airline.is_primary ? "rgba(56,189,248,0.35)" : colors.border}`,
                  borderRadius: 10,
                  textDecoration: "none",
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 600, color: colors.textPrimary }}>{airline.name}</span>
                <span style={{ fontFamily: fonts.mono, fontSize: 11, color: airline.accent }}>↗</span>
              </a>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
