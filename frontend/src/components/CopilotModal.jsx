import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { queryCopilot } from "../api"
import { colors, fonts, glass } from "../styles/theme"
import { IconClose, IconSparkles } from "./Icons"

const QUICK_PROMPTS = [
  "Should I buy DEL to BOM flights now or wait?",
  "Why did the National Fare Index change recently?",
  "Which day of the week is cheapest to fly in India?",
  "Simulate a 12% ATF jet fuel price hike",
]

export default function CopilotModal({ open, onClose, contextRoute = null }) {
  const navigate = useNavigate()
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: "Ask anything about Indian airfare trends, Buy-vs-Wait predictions, cheapest booking windows, or macro fuel shocks — grounded directly in live Supabase data.",
      highlights: [],
      followups: QUICK_PROMPTS,
    },
  ])

  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        if (open) onClose()
      } else if (e.key === "Escape" && open) {
        onClose()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!open) return null

  async function ask(textToSend) {
    const q = (textToSend ?? input).trim()
    if (!q || loading) return
    setInput("")
    setMessages((prev) => [...prev, { role: "user", text: q }])
    setLoading(true)

    try {
      const res = await queryCopilot(q, contextRoute)
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: res.answer,
          highlights: res.highlights || [],
          suggestedRoute: res.suggested_route,
          followups: res.followups || [],
        },
      ])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: `Could not reach intelligence engine (${err.message}). Verify the FastAPI server is online.`,
          highlights: [],
          followups: [],
        },
      ])
    } finally {
      setLoading(false)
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
          zIndex: 2500,
        }}
      />
      <div
        style={{
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "min(680px, 94vw)",
          maxHeight: "82vh",
          zIndex: 2501,
          ...glass.strong,
          borderRadius: 20,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 24px 80px rgba(0,0,0,0.7)",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: `1px solid ${colors.border}`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                background: "rgba(56, 189, 248, 0.14)",
                border: "1px solid rgba(56, 189, 248, 0.3)",
                color: colors.blue,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <IconSparkles size={15} />
            </span>
            <div>
              <div style={{ fontFamily: fonts.display, fontSize: 15, fontWeight: 700, color: colors.textPrimary }}>
                FareSync Aviation Copilot
              </div>
              <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>
                TOOL-GROUNDED REALTIME INTELLIGENCE · ESC TO CLOSE
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: `1px solid ${colors.border}`,
              color: colors.textSecondary,
              borderRadius: 8,
              width: 30,
              height: 30,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <IconClose size={14} />
          </button>
        </div>

        {/* Thread */}
        <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          {messages.map((m, idx) => (
            <div
              key={idx}
              style={{
                alignSelf: m.role === "user" ? "flex-end" : "stretch",
                maxWidth: m.role === "user" ? "82%" : "100%",
                background:
                  m.role === "user"
                    ? "rgba(56, 189, 248, 0.14)"
                    : "rgba(255, 255, 255, 0.03)",
                border: `1px solid ${m.role === "user" ? "rgba(56, 189, 248, 0.3)" : colors.border}`,
                borderRadius: 14,
                padding: "12px 16px",
              }}
            >
              {m.highlights?.length > 0 && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                  {m.highlights.map((h) => (
                    <div
                      key={h.label}
                      style={{
                        background: "rgba(16, 24, 41, 0.9)",
                        border: `1px solid ${colors.borderStrong}`,
                        borderRadius: 8,
                        padding: "5px 10px",
                      }}
                    >
                      <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, textTransform: "uppercase" }}>
                        {h.label}
                      </div>
                      <div style={{ fontFamily: fonts.mono, fontSize: 13, fontWeight: 700, color: colors.blue }}>
                        {h.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div
                style={{
                  fontSize: 13,
                  lineHeight: 1.65,
                  color: colors.textPrimary,
                  whiteSpace: "pre-line",
                }}
              >
                {m.text.replace(/\*\*/g, "")}
              </div>

              {m.suggestedRoute && (
                <div style={{ marginTop: 10 }}>
                  <button
                    onClick={() => {
                      onClose()
                      navigate(`/route/${m.suggestedRoute}`)
                    }}
                    style={{
                      background: "rgba(56, 189, 248, 0.12)",
                      border: "1px solid rgba(56, 189, 248, 0.3)",
                      color: colors.blue,
                      borderRadius: 8,
                      padding: "6px 12px",
                      fontSize: 11,
                      fontWeight: 700,
                      fontFamily: fonts.mono,
                      cursor: "pointer",
                    }}
                  >
                    Open {m.suggestedRoute} Terminal →
                  </button>
                </div>
              )}

              {m.followups?.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
                  {m.followups.map((fp) => (
                    <button
                      key={fp}
                      onClick={() => ask(fp)}
                      style={{
                        background: "rgba(255,255,255,0.04)",
                        border: `1px solid ${colors.border}`,
                        color: colors.textSecondary,
                        borderRadius: 99,
                        padding: "5px 10px",
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    >
                      {fp}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.blue }}>
              Querying Supabase analytics & predictive fare oracle...
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask()
          }}
          style={{
            padding: 14,
            borderTop: `1px solid ${colors.border}`,
            display: "flex",
            gap: 10,
            background: "rgba(6, 9, 17, 0.7)",
          }}
        >
          <input
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about any Indian corridor, forecast, or CPI shock..."
            style={{
              flex: 1,
              background: colors.bgSecondary,
              border: `1px solid ${colors.borderStrong}`,
              borderRadius: 10,
              padding: "10px 14px",
              color: colors.textPrimary,
              fontSize: 13,
              outline: "none",
            }}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            style={{
              background: "linear-gradient(135deg, #0ea5e9, #0284c7)",
              border: "none",
              borderRadius: 10,
              color: "#fff",
              padding: "0 18px",
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
              opacity: !input.trim() ? 0.5 : 1,
            }}
          >
            Ask
          </button>
        </form>
      </div>
    </>
  )
}
