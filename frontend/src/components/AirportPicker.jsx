// Reusable accessible Airport Picker replacing duplicate implementations across pages

import { useEffect, useRef, useState } from "react"
import { AIRPORTS } from "../api"
import { colors, fonts } from "../styles/theme"

export default function AirportPicker({ value, onChange, label = "Origin", exclude }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const ref = useRef(null)

  const selected = AIRPORTS.find((a) => a.code === value)
  const filtered = AIRPORTS.filter(
    (a) =>
      a.code !== exclude &&
      (a.code.toLowerCase().includes(query.toLowerCase()) ||
        a.city.toLowerCase().includes(query.toLowerCase()) ||
        a.name.toLowerCase().includes(query.toLowerCase()) ||
        a.state.toLowerCase().includes(query.toLowerCase()))
  ).slice(0, 8)

  useEffect(() => {
    function handleOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handleOutside)
    return () => document.removeEventListener("mousedown", handleOutside)
  }, [])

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
          {label}
        </div>
        {selected ? (
          <div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontFamily: fonts.mono, fontSize: 20, fontWeight: 700, color: colors.textPrimary }}>
                {selected.code}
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
          <div style={{ fontSize: 14, color: colors.textMuted }}>Select airport</div>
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
            maxHeight: 280,
            overflowY: "auto",
            boxShadow: "0 20px 50px rgba(0,0,0,0.7)",
          }}
        >
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search IATA code, city, state..."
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
            filtered.map((a) => (
              <div
                key={a.code}
                onMouseDown={(e) => {
                  e.preventDefault()
                  onChange(a.code)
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
                  gap: 10,
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(56,189,248,0.08)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      fontFamily: fonts.mono,
                      fontSize: 12,
                      fontWeight: 700,
                      color: colors.blue,
                      background: "rgba(56,189,248,0.12)",
                      padding: "4px 8px",
                      borderRadius: 6,
                    }}
                  >
                    {a.code}
                  </span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: colors.textPrimary }}>{a.city}</div>
                    <div style={{ fontSize: 11, color: colors.textMuted }}>{a.name}</div>
                  </div>
                </div>
                <span style={{ fontSize: 10, color: colors.textMuted }}>{a.state}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
