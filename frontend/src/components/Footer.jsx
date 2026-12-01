import { Link } from "react-router-dom"
import { colors, fonts } from "../styles/theme"
import { IconPlane } from "./Icons"

const SECTIONS = {
  "Traveller Tools": [
    { label: "Flight Search & AI Oracle", to: "/search" },
    { label: "Corridor Explorer", to: "/routes" },
    { label: "Route Comparison", to: "/compare" },
    { label: "Fare Drop Alerts", to: "/alerts" },
  ],
  "Institutional": [
    { label: "National APIx Index", to: "/index" },
    { label: "Market Intelligence", to: "/analytics" },
    { label: "DGCA Back-test", to: "/backtest" },
    { label: "System Health & SLA", to: "/status" },
  ],
  "Developers & Data": [
    { label: "API Keys & Pricing", to: "/api" },
    { label: "DGCA Stats ↗", to: "https://dgca.gov.in", external: true },
    { label: "MoSPI CPI ↗", to: "https://mospi.gov.in", external: true },
    { label: "RBI Data ↗", to: "https://rbi.org.in", external: true },
  ],
}

export default function Footer() {
  return (
    <footer
      style={{
        background: "rgba(11, 17, 30, 0.85)",
        borderTop: `1px solid ${colors.border}`,
        marginTop: 72,
        padding: "48px 20px 88px",
      }}
    >
      <div style={{ maxWidth: 1280, margin: "0 auto" }}>
        <div className="footer-grid" style={{ marginBottom: 36 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: "linear-gradient(135deg, #0ea5e9, #0284c7)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#fff",
                }}
              >
                <IconPlane size={17} />
              </div>
              <div>
                <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 800, color: colors.textPrimary }}>
                  FareSync APIx
                </div>
                <div style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.textMuted, letterSpacing: "0.08em" }}>
                  REAL-TIME AVIATION ECONOMICS
                </div>
              </div>
            </div>
            <p style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 1.7, maxWidth: 320 }}>
              India's real-time domestic Airfare Price Index & predictive booking advisor. Designed for travellers, airlines, and macroeconomic policy institutions.
            </p>
          </div>

          {Object.entries(SECTIONS).map(([title, items]) => (
            <div key={title}>
              <div
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 10,
                  fontWeight: 700,
                  color: colors.textMuted,
                  textTransform: "uppercase",
                  letterSpacing: "0.09em",
                  marginBottom: 14,
                }}
              >
                {title}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                {items.map((item) =>
                  item.external ? (
                    <a
                      key={item.label}
                      href={item.to}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: 13, color: colors.textSecondary, textDecoration: "none" }}
                    >
                      {item.label}
                    </a>
                  ) : (
                    <Link
                      key={item.label}
                      to={item.to}
                      style={{ fontSize: 13, color: colors.textSecondary, textDecoration: "none" }}
                    >
                      {item.label}
                    </Link>
                  )
                )}
              </div>
            </div>
          ))}
        </div>

        <div
          style={{
            borderTop: `1px solid ${colors.border}`,
            paddingTop: 20,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            fontFamily: fonts.mono,
            fontSize: 11,
            color: colors.textMuted,
          }}
        >
          <span>© 2026 FareSync APIx India · Built for MoSPI · NSO · RBI & Indian Travellers</span>
          <span>FastAPI · Supabase · React · Playwright ETL</span>
        </div>
      </div>
    </footer>
  )
}
