// All-India Airport Picker searching 116+ scheduled airports dynamically via /api/airports

import { useEffect, useRef, useState } from "react"
import { AIRPORTS, fetchAirports } from "../api"
import { colors, fonts } from "../styles/theme"

let cachedAirportsPromise = null
let cachedAirportsList = AIRPORTS

function loadAirportsOnce() {
  if (!cachedAirportsPromise) {
    cachedAirportsPromise = fetchAirports({ scheduledOnly: true, limit: 220 })
      .then((res) => {
        if (res?.airports?.length) {
          cachedAirportsList = res.airports
        }
        return cachedAirportsList
      })
      .catch(() => cachedAirportsList)
  }
  return cachedAirportsPromise
}

const TIER_LABEL = {
  1: { text: "METRO", color: colors.blue },
  2: { text: "HUB", color: colors.green },
  3: { text: "UDAN", color: colors.amber },
}

export default function AirportPicker({ value, onChange, label = "Origin", exclude }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [airports, setAirports] = useState(cachedAirportsList)
  const ref = useRef(null)

  useEffect(() => {
    loadAirportsOnce().then(setAirports)
  }, [])

  useEffect(() => {
    function handleOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handleOutside)
    return () => document.removeEventListener("mousedown", handleOutside)
  }, [])

  const upVal = (value || "").toUpperCase()
  const selected = airports.find((a) => (a.iata || a.code) === upVal)

  const qLower = query.trim().toLowerCase()
  const filtered = airports
    .filter((a) => {
      const code = (a.iata || a.code || "").toUpperCase()
      if (code === (exclude || "").toUpperCase()) return false
      if (!qLower) return true
      return (
        code.toLowerCase().includes(qLower) ||
        (a.city || "").toLowerCase().includes(qLower) ||
        (a.name || "").toLowerCase().includes(qLower) ||
        (a.state_name || a.state || "").toLowerCase().includes(qLower)
      )
    })
    .slice(0, 14)

  return (
    <div ref={ref} style={{ position: "relative", flex: "1 1 200px", minWidth: 0, zIndex: open ? 40 : 1 }}>
      <div
        onClick={() => setOpen((o) => !o)}
        style={{
          padding: "12px 38px 12px 14px",
          borderRadius: 12,
          cursor: "pointer",
          background: colors.bgTertiary,
          border: `1px solid ${open ? colors.blue : colors.borderStrong}`,
          position: "relative",
          transition: "border-color 0.15s",
        }}
      >
        <div
          style={{
            fontFamily: fonts.mono,
            fontSize: 9,
            color: colors.textMuted,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            marginBottom: 4,
          }}
        >
          {label} ({airports.length} India Airports)
        </div>
        {selected ? (
          <div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontFamily: fonts.mono, fontSize: 20, fontWeight: 700, color: colors.textPrimary }}>
                {selected.iata || selected.code}
              </span>
              <span style={{ fontSize: 13, fontWeight: 600, color: colors.textSecondary }}>
                {selected.city}
              </span>
            </div>
            <div
              style={{
                fontSize: 11,
                color: colors.textMuted,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {selected.name}
            </div>
          </div>
        ) : (
          <div>
            <div style={{ fontFamily: fonts.mono, fontSize: 18, fontWeight: 700, color: colors.textPrimary }}>
              {upVal || "Select Airport"}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted }}>Search any Indian IATA airport</div>
          </div>
        )}
        <span
          style={{
            position: "absolute",
            right: 14,
            top: "50%",
            transform: "translateY(-50%)",
            fontSize: 10,
            color: open ? colors.blue : colors.textMuted,
          }}
        >
          {open ? "▲" : "▼"}
        </span>
      </div>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            right: 0,
            zIndex: 9999,
            background: colors.bgSecondary,
            border: `1px solid ${colors.borderStrong}`,
            borderRadius: 14,
            padding: 8,
            maxHeight: 320,
            overflowY: "auto",
            boxShadow: "0 20px 50px rgba(0,0,0,0.72)",
          }}
        >
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search IATA, city, or state (e.g. AYJ, Goa, Leh)..."
            style={{
              width: "100%",
              background: colors.bg,
              border: `1px solid ${colors.borderStrong}`,
              borderRadius: 8,
              padding: "8px 10px",
              color: colors.textPrimary,
              fontSize: 12,
              outline: "none",
              marginBottom: 6,
            }}
          />
          {filtered.length === 0 ? (
            <div style={{ padding: 12, textAlign: "center", fontSize: 12, color: colors.textMuted }}>
              No matching Indian airports
            </div>
          ) : (
            filtered.map((a) => {
              const code = a.iata || a.code
              const tInfo = TIER_LABEL[a.hub_tier] || TIER_LABEL[3]
              const isSel = code === upVal
              return (
                <div
                  key={code}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    onChange(code)
                    setOpen(false)
                    setQuery("")
                  }}
                  style={{
                    padding: "9px 10px",
                    borderRadius: 8,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    background: isSel ? "rgba(56, 189, 248, 0.14)" : "transparent",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <span
                      style={{
                        fontFamily: fonts.mono,
                        fontSize: 13,
                        fontWeight: 700,
                        color: colors.blue,
                        minWidth: 34,
                      }}
                    >
                      {code}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: colors.textPrimary }}>
                        {a.city}{" "}
                        <span style={{ fontSize: 11, fontWeight: 400, color: colors.textMuted }}>
                          · {a.state_name || a.state}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 10.5,
                          color: colors.textMuted,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {a.name}
                      </div>
                    </div>
                  </div>
                  <span
                    style={{
                      fontFamily: fonts.mono,
                      fontSize: 9,
                      color: tInfo.color,
                      background: "rgba(255,255,255,0.04)",
                      padding: "2px 6px",
                      borderRadius: 6,
                      flexShrink: 0,
                    }}
                  >
                    {tInfo.text}
                  </span>
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
