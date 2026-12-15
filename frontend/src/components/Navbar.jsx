import { useEffect, useState } from "react"
import { NavLink, useNavigate } from "react-router-dom"
import { fetchLiveStatus, fetchRoutes } from "../api"
import { colors, fonts, glass } from "../styles/theme"
import BrandLogo from "./BrandLogo"
import {
  IconActivity,
  IconBell,
  IconClose,
  IconHome,
  IconMap,
  IconMenu,
  IconSearch,
  IconSparkles,
} from "./Icons"

const PRIMARY_LINKS = [
  { to: "/",            label: "Overview" },
  { to: "/search",      label: "Search" },
  { to: "/airport/DEL", label: "Airports" },
  { to: "/routes",      label: "Corridors" },
  { to: "/dgca",        label: "Govt 10Y" },
  { to: "/index",       label: "APIx" },
  { to: "/analytics",   label: "Analytics" },
  { to: "/backtest",    label: "ML & Proof" },
  { to: "/alerts",      label: "Alerts" },
  { to: "/api",         label: "API" },
]

export default function Navbar({ apix, onOpenCopilot }) {
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [status, setStatus] = useState(null)
  const [tickerRoutes, setTickerRoutes] = useState([])

  useEffect(() => {
    async function loadBar() {
      try {
        const [st, rt] = await Promise.allSettled([fetchLiveStatus(), fetchRoutes(false)])
        if (st.status === "fulfilled") setStatus(st.value)
        if (rt.status === "fulfilled") setTickerRoutes(rt.value?.routes || [])
      } catch {}
    }
    loadBar()
    const timer = setInterval(loadBar, 180000)
    return () => clearInterval(timer)
  }, [])

  function statusBadge() {
    if (!status) return { label: "SYNCING", color: colors.textMuted }
    if (status.status === "fresh") return { label: "LIVE", color: colors.green }
    if (status.status === "daily_sync") return { label: "DAILY SYNC", color: colors.blue }
    return { label: "HISTORICAL", color: colors.amber }
  }

  const badge = statusBadge()

  return (
    <>
      {/* Top Navigation + Ticker */}
      <header
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          paddingTop: "env(safe-area-inset-top)",
          zIndex: 1000,
          background: "rgba(6, 9, 17, 0.90)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        <div
          style={{
            maxWidth: 1280,
            margin: "0 auto",
            padding: "0 14px",
            height: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          {/* Brand */}
          <div
            onClick={() => navigate("/")}
            style={{ display: "flex", alignItems: "center", gap: 9, cursor: "pointer", flexShrink: 0 }}
          >
            <BrandLogo size={34} />
            <div>
              <div
                style={{
                  fontFamily: fonts.display,
                  fontSize: 15,
                  fontWeight: 700,
                  letterSpacing: "-0.02em",
                  color: colors.textPrimary,
                  whiteSpace: "nowrap",
                }}
              >
                FareSync <span style={{ color: colors.blue }}>APIx</span>
              </div>
              <div
                className="desktop-only"
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 9,
                  color: colors.textMuted,
                  letterSpacing: "0.09em",
                }}
              >
                INDIA AVIATION TERMINAL
              </div>
            </div>
          </div>

          {/* Desktop Nav Links */}
          <nav className="desktop-only" style={{ alignItems: "center", gap: 2 }}>
            {PRIMARY_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === "/"}
                style={({ isActive }) => ({
                  padding: "6px 11px",
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: isActive ? 600 : 500,
                  textDecoration: "none",
                  color: isActive ? colors.textPrimary : colors.textSecondary,
                  background: isActive ? "rgba(56, 189, 248, 0.13)" : "transparent",
                  border: `1px solid ${isActive ? "rgba(56, 189, 248, 0.28)" : "transparent"}`,
                  whiteSpace: "nowrap",
                  transition: "all 0.14s",
                })}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {/* Right Controls: Copilot + Status + APIx Pill */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <button
              onClick={onOpenCopilot}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "rgba(56, 189, 248, 0.10)",
                border: "1px solid rgba(56, 189, 248, 0.28)",
                color: colors.blue,
                borderRadius: 9,
                padding: "6px 10px",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <IconSparkles size={13} />
              <span className="desktop-only">AI Copilot</span>
              <span
                className="desktop-only"
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 9,
                  color: colors.textMuted,
                  background: "rgba(0,0,0,0.35)",
                  padding: "1px 5px",
                  borderRadius: 4,
                }}
              >
                ⌘K
              </span>
            </button>

            <div
              onClick={() => navigate("/status")}
              title="View pipeline health & Supabase sync status"
              style={{
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 10px",
                borderRadius: 99,
                background: "rgba(16, 185, 129, 0.08)",
                border: `1px solid ${colors.borderStrong}`,
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: badge.color,
                  display: "inline-block",
                }}
              />
              <span style={{ fontFamily: fonts.mono, fontSize: 10, fontWeight: 700, color: badge.color }}>
                {badge.label}
              </span>
              {apix != null && (
                <span style={{ fontFamily: fonts.mono, fontSize: 11, fontWeight: 700, color: colors.textPrimary }}>
                  {Number(apix).toFixed(1)}
                </span>
              )}
            </div>

            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="mobile-only"
              aria-label="Toggle navigation"
              style={{
                background: "rgba(255,255,255,0.05)",
                border: `1px solid ${colors.border}`,
                borderRadius: 8,
                color: colors.textPrimary,
                width: 34,
                height: 34,
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              {menuOpen ? <IconClose size={16} /> : <IconMenu size={16} />}
            </button>
          </div>
        </div>

        {/* Live Aviation Market Ticker Strip */}
        {tickerRoutes.length > 0 && (
          <div
            style={{
              height: 28,
              borderTop: `1px solid ${colors.border}`,
              background: "rgba(11, 17, 30, 0.95)",
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
            }}
          >
            <div className="ticker-track">
              {[...tickerRoutes, ...tickerRoutes].map((r, i) => {
                const up = r.change_pct > 0
                return (
                  <span
                    key={`${r.route}-${i}`}
                    onClick={() => navigate(`/route/${r.route}`)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      padding: "0 18px",
                      fontFamily: fonts.mono,
                      fontSize: 11,
                      whiteSpace: "nowrap",
                      cursor: "pointer",
                      borderRight: `1px solid ${colors.border}`,
                    }}
                  >
                    <span style={{ color: colors.textSecondary, fontWeight: 600 }}>{r.route}</span>
                    <span style={{ color: colors.textPrimary, fontWeight: 700 }}>
                      ₹{r.avg_fare?.toLocaleString("en-IN")}
                    </span>
                    <span style={{ color: up ? colors.red : colors.green, fontWeight: 600 }}>
                      {up ? "▲" : "▼"} {Math.abs(r.change_pct)}%
                    </span>
                  </span>
                )
              })}
            </div>
          </div>
        )}
      </header>

      {/* Mobile Overflow Drawer */}
      {menuOpen && (
        <div
          className="mobile-only"
          style={{
            position: "fixed",
            top: 88,
            left: 12,
            right: 12,
            zIndex: 1100,
            ...glass.strong,
            padding: 12,
            flexDirection: "column",
            gap: 4,
            boxShadow: "0 20px 50px rgba(0,0,0,0.7)",
          }}
        >
          {[...PRIMARY_LINKS, { to: "/status", label: "System Status" }].map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              onClick={() => setMenuOpen(false)}
              style={({ isActive }) => ({
                padding: "10px 14px",
                borderRadius: 10,
                fontSize: 14,
                fontWeight: 600,
                textDecoration: "none",
                color: isActive ? colors.blue : colors.textPrimary,
                background: isActive ? "rgba(56, 189, 248, 0.12)" : "transparent",
              })}
            >
              {link.label}
            </NavLink>
          ))}
          {typeof window !== "undefined" && window.FareSyncAndroid && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                window.FareSyncAndroid.openSyncSettings()
              }}
              style={{
                marginTop: 6,
                padding: "10px 14px",
                borderRadius: 10,
                fontSize: 13.5,
                fontWeight: 700,
                textAlign: "left",
                color: colors.green,
                background: "rgba(16, 185, 129, 0.12)",
                border: "1px solid rgba(16, 185, 129, 0.28)",
                cursor: "pointer",
              }}
            >
              Live Web Auto-Sync URL (v{window.FareSyncAndroid.getAppVersion?.() || "3.0.0"})
            </button>
          )}
        </div>
      )}

      {/* Mobile Native Bottom Tab Dock */}
      <div
        className="mobile-only"
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 1050,
          background: "rgba(6, 9, 17, 0.96)",
          backdropFilter: "blur(20px)",
          borderTop: `1px solid ${colors.borderStrong}`,
          padding: "6px 6px calc(6px + env(safe-area-inset-bottom))",
          justifyContent: "space-around",
          alignItems: "center",
        }}
      >
        {[
          { to: "/",       label: "Home",    icon: <IconHome size={18} /> },
          { to: "/search", label: "Search",  icon: <IconSearch size={18} /> },
          { to: "/routes", label: "Routes",  icon: <IconMap size={18} /> },
          { to: "/index",  label: "APIx",    icon: <IconActivity size={18} /> },
          { to: "/alerts", label: "Alerts",  icon: <IconBell size={18} /> },
        ].map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.to === "/"}
            style={({ isActive }) => ({
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 3,
              padding: "4px 10px",
              textDecoration: "none",
              fontSize: 10,
              fontWeight: 600,
              color: isActive ? colors.blue : colors.textMuted,
            })}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </NavLink>
        ))}
      </div>

      {/* Top Spacer */}
      <div style={{ height: tickerRoutes.length > 0 ? 88 : 60 }} />
    </>
  )
}
