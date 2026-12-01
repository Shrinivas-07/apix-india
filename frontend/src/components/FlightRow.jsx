import { colors, fonts } from "../styles/theme"

const AIRLINE_DOTS = {
  "IndiGo":            "#38bdf8",
  "Air India":         "#f43f5e",
  "Akasa Air":         "#f59e0b",
  "Akasa":             "#f59e0b",
  "SpiceJet":          "#fb923c",
  "Air India Express": "#ec4899",
  "Vistara":           "#a78bfa",
  "Alliance Air":      "#818cf8",
  "Star Air":          "#22d3ee",
}

function formatDuration(mins) {
  if (!mins || mins <= 0) return null
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export default function FlightRow({ flight, onBook, isCheapest = false }) {
  const airline = flight.carrier || "Domestic Airline"
  const dot = AIRLINE_DOTS[airline] || colors.blue
  const dep = flight.dep_time_local || flight.departure_time
  const arr = flight.arr_time_local || flight.arrival_time
  const durStr = formatDuration(flight.duration_mins) || flight.duration
  const stops = flight.stops ?? 0
  const layovers = Array.isArray(flight.layover_airports) ? flight.layover_airports : []

  return (
    <div
      className="surface-card"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "14px 18px",
        background: isCheapest ? "rgba(16, 185, 129, 0.06)" : "rgba(16, 24, 41, 0.7)",
        border: `1px solid ${isCheapest ? "rgba(16, 185, 129, 0.3)" : colors.glassBorder}`,
        borderRadius: 14,
        gap: 14,
        flexWrap: "wrap",
      }}
    >
      {/* Airline + Flight Number + Aircraft Model */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 200 }}>
        <div
          style={{
            width: 4,
            height: 40,
            borderRadius: 99,
            background: dot,
            flexShrink: 0,
          }}
        />
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: colors.textPrimary }}>
              {airline}
            </span>
            {flight.flight_number && (
              <span
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 10,
                  color: colors.blue,
                  background: "rgba(56, 189, 248, 0.12)",
                  padding: "1px 6px",
                  borderRadius: 6,
                }}
              >
                {flight.flight_number}
              </span>
            )}
            {isCheapest && (
              <span
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 9,
                  fontWeight: 700,
                  color: colors.green,
                  background: "rgba(16, 185, 129, 0.14)",
                  padding: "2px 6px",
                  borderRadius: 99,
                }}
              >
                LOWEST
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 3 }}>
            <span style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted }}>
              {flight.origin} → {flight.destination}
            </span>
            {flight.aircraft_type && (
              <span
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 10,
                  color: colors.textSecondary,
                  background: "rgba(255,255,255,0.05)",
                  padding: "1px 6px",
                  borderRadius: 5,
                }}
              >
                ✈ {flight.aircraft_type}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Timings, Stops & CO2 / Baggage */}
      <div style={{ flex: 1, minWidth: 165 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontFamily: fonts.mono, fontSize: 12.5, fontWeight: 600, color: colors.textPrimary }}>
            {dep && arr ? `${dep} → ${arr}` : flight.travel_date ? `Travel: ${flight.travel_date}` : "Scheduled"}
          </span>
          {durStr && (
            <span style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted }}>
              · {durStr}
            </span>
          )}
        </div>
        <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 3, display: "flex", gap: 8, flexWrap: "wrap" }}>
          <span style={{ color: stops === 0 ? colors.green : colors.amber }}>
            {stops === 0 ? "Nonstop" : `${stops} stop${stops > 1 ? "s" : ""}${layovers.length ? ` (${layovers.join(", ")})` : ""}`}
          </span>
          {flight.co2_kg && <span>· {flight.co2_kg} kg CO₂</span>}
          {flight.baggage_checkin_kg && <span>· {flight.baggage_checkin_kg}kg check-in</span>}
          <span>
            · {flight.provider_source === "amadeus_gds" ? "Amadeus GDS" : flight.provider_source === "google_flights" || flight.source === "google_flights" ? "Live Scrape" : "DB History"}
          </span>
        </div>
      </div>

      {/* Pricing */}
      <div style={{ textAlign: "right", minWidth: 115 }}>
        <div
          style={{
            fontFamily: fonts.mono,
            fontSize: 20,
            fontWeight: 700,
            color: isCheapest ? colors.green : colors.textPrimary,
          }}
        >
          ₹{(flight.total_fare ?? Math.round((flight.base_fare || 0) * 1.18)).toLocaleString("en-IN")}
        </div>
        <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>
          Base ₹{(flight.base_fare || 0).toLocaleString("en-IN")} + Tax ₹{(flight.taxes || 0).toLocaleString("en-IN")}
        </div>
      </div>

      <button
        onClick={() => onBook && onBook(flight)}
        style={{
          background: isCheapest
            ? "linear-gradient(135deg, #059669, #10b981)"
            : "rgba(56, 189, 248, 0.14)",
          border: `1px solid ${isCheapest ? "rgba(16,185,129,0.5)" : "rgba(56,189,248,0.3)"}`,
          borderRadius: 10,
          color: isCheapest ? "#fff" : colors.blue,
          padding: "9px 16px",
          fontSize: 12,
          fontWeight: 700,
          cursor: "pointer",
          whiteSpace: "nowrap",
          transition: "all 0.15s",
        }}
      >
        Book / Track →
      </button>
    </div>
  )
}
