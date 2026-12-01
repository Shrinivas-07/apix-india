import { colors, fonts } from "../styles/theme"

const AIRLINE_DOTS = {
  "IndiGo":            "#38bdf8",
  "Air India":         "#f43f5e",
  "Akasa Air":         "#f59e0b",
  "Akasa":             "#f59e0b",
  "SpiceJet":          "#fb923c",
  "Air India Express": "#ec4899",
  "Vistara":           "#a78bfa",
}

export default function FlightRow({ flight, onBook, isCheapest = false }) {
  const airline = flight.carrier || "Domestic Airline"
  const dot = AIRLINE_DOTS[airline] || colors.blue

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
      {/* Airline + route */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 165 }}>
        <div
          style={{
            width: 4,
            height: 34,
            borderRadius: 99,
            background: dot,
            flexShrink: 0,
          }}
        />
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: colors.textPrimary }}>
              {airline}
            </span>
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
          <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
            {flight.origin} → {flight.destination} · {flight.fare_class || "Economy"}
          </div>
        </div>
      </div>

      {/* Advance / date info */}
      <div style={{ flex: 1, minWidth: 130 }}>
        <div style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.textSecondary }}>
          {flight.travel_date ? `Travel: ${flight.travel_date}` : "Scheduled"}
        </div>
        <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
          {flight.advance_days ? `T+${flight.advance_days} advance window` : "Direct / Standard"} ·{" "}
          {flight.source === "google_flights" ? "Verified Scrape" : "Historical Baseline"}
        </div>
      </div>

      {/* Pricing */}
      <div style={{ textAlign: "right", minWidth: 110 }}>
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
