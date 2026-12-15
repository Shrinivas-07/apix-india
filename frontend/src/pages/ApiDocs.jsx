import { useEffect, useState } from "react"
import {
  BACKEND_URL,
  createDeveloperKey,
  fetchDeveloperKeys,
  fetchDeveloperTiers,
  getIndexCsvExportUrl,
} from "../api"
import GlassCard from "../components/GlassCard"
import { IconDownload, IconTerminal } from "../components/Icons"
import { colors, fonts, glass } from "../styles/theme"

const ENDPOINTS = [
  { method: "GET",  path: "/api/index/latest",          desc: "Headline FareSync Index value & DGCA route breakdown" },
  { method: "GET",  path: "/api/index/history?days=30", desc: "Chronological FareSync Index historical trend" },
  { method: "GET",  path: "/api/routes",                desc: "All 20 corridors with live averages & deltas" },
  { method: "GET",  path: "/api/route/DEL/BOM",         desc: "Elasticity curve, carriers, and 45d calendar" },
  { method: "GET",  path: "/api/ai/predict/DEL/BOM",    desc: "ML Buy-Now-vs-Wait verdict & P10/P50/P90 fan" },
  { method: "POST", path: "/api/ai/copilot",            desc: "Natural-language aviation analyst query" },
  { method: "POST", path: "/api/ai/simulate",           desc: "ATF jet fuel & capacity CPI shock simulator" },
  { method: "GET",  path: "/api/export/index.csv",      desc: "Downloadable CSV for NSO / RBI pipelines" },
]

export default function ApiDocs() {
  const [tiers, setTiers] = useState({})
  const [keys, setKeys] = useState([])
  const [name, setName] = useState("")
  const [org, setOrg] = useState("")
  const [tier, setTier] = useState("free")
  const [newKeySecret, setNewKeySecret] = useState(null)

  const [testPath, setTestPath] = useState("/api/index/latest")
  const [testOut, setTestOut] = useState("")
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    Promise.allSettled([fetchDeveloperTiers(), fetchDeveloperKeys()]).then(([t, k]) => {
      if (t.status === "fulfilled") setTiers(t.value?.tiers || {})
      if (k.status === "fulfilled") setKeys(k.value?.keys || [])
    })
  }, [])

  async function handleCreateKey(e) {
    e.preventDefault()
    if (!name.trim()) return
    const res = await createDeveloperKey({ name, organization: org || "Individual", tier })
    if (res?.key) {
      setNewKeySecret(res.key.raw_key)
      setKeys((prev) => [res.key, ...prev])
      setName("")
      setOrg("")
    }
  }

  async function runPlayground(pathToTest) {
    const p = pathToTest || testPath
    setTestPath(p)
    setTesting(true)
    try {
      const res = await fetch(`${BACKEND_URL}${p}`)
      const json = await res.json()
      setTestOut(JSON.stringify(json, null, 2).slice(0, 2200))
    } catch (err) {
      setTestOut(`Error: ${err.message}`)
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="page-container" style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px 80px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 14, marginBottom: 24 }}>
        <div>
          <h1 style={{ fontFamily: fonts.display, fontSize: "clamp(24px, 4vw, 34px)", fontWeight: 800, color: colors.textPrimary, letterSpacing: "-0.02em", marginBottom: 6 }}>
            Developer API & Commercial SaaS Portal
          </h1>
          <p style={{ fontSize: 13.5, color: colors.textSecondary }}>
            Programmatic aviation telemetry for MoSPI, RBI, airlines, OTAs, and travel intelligence apps.
          </p>
        </div>

        <a
          href={getIndexCsvExportUrl(365)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 16px",
            borderRadius: 10,
            background: "rgba(56,189,248,0.12)",
            border: "1px solid rgba(56,189,248,0.3)",
            color: colors.blue,
            fontFamily: fonts.mono,
            fontSize: 12,
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          <IconDownload size={14} />
          Download Full Index CSV
        </a>
      </div>

      {/* Pricing Tiers */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(250px, 100%), 1fr))", gap: 14, marginBottom: 24 }}>
        {[
          { key: "free", title: "Public Explorer", price: "₹0", sub: "60 req/min · 1,000/day", desc: "Ideal for students, researchers, and consumer demos.", accent: colors.blue },
          { key: "pro", title: "Pro Aviation", price: "₹2,499/mo", sub: "300 req/min · 25,000/day", desc: "AI Buy/Wait forecasts, route calendars, and price alerts.", accent: colors.green },
          { key: "enterprise", title: "Institutional Terminal", price: "₹14,999/mo", sub: "2,000 req/min · 500k/day", desc: "MoSPI/RBI SLA, webhooks, CSV/JSON bulk feeds & macro simulator.", accent: colors.amber },
        ].map((p) => (
          <GlassCard key={p.key} style={{ borderTop: `2px solid ${p.accent}` }}>
            <div style={{ fontFamily: fonts.mono, fontSize: 10, color: p.accent, textTransform: "uppercase", marginBottom: 6 }}>
              {p.key} tier
            </div>
            <div style={{ fontFamily: fonts.display, fontSize: 18, fontWeight: 700, color: colors.textPrimary }}>{p.title}</div>
            <div style={{ fontFamily: fonts.mono, fontSize: 26, fontWeight: 700, color: colors.textPrimary, margin: "8px 0 4px" }}>{p.price}</div>
            <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginBottom: 10 }}>
              {tiers[p.key] ? `${tiers[p.key].rpm} rpm · ${tiers[p.key].daily_calls.toLocaleString()} calls/day` : p.sub}
            </div>
            <div style={{ fontSize: 12.5, color: colors.textSecondary, lineHeight: 1.55 }}>{p.desc}</div>
          </GlassCard>
        ))}
      </div>

      <div className="grid-equal-2" style={{ marginBottom: 24 }}>
        {/* Self-Serve API Key Provisioner */}
        <GlassCard>
          <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary, marginBottom: 6 }}>
            Self-Serve API Key Provisioning
          </div>
          <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 14 }}>
            Pass header <code style={{ fontFamily: fonts.mono, color: colors.blue }}>X-API-Key: apix_...</code> to unlock higher sliding-window quotas.
          </div>

          <form onSubmit={handleCreateKey} style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Key label (e.g. RBI Research Desk)"
              required
              style={{ background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 9, padding: "9px 12px", color: colors.textPrimary, fontSize: 13 }}
            />
            <div style={{ display: "flex", gap: 10 }}>
              <input
                value={org}
                onChange={(e) => setOrg(e.target.value)}
                placeholder="Organization"
                style={{ flex: 1, background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 9, padding: "9px 12px", color: colors.textPrimary, fontSize: 13 }}
              />
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value)}
                style={{ background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 9, padding: "9px 12px", color: colors.textPrimary, fontFamily: fonts.mono, fontSize: 12 }}
              >
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>
            <button type="submit" style={{ background: "linear-gradient(135deg, #0ea5e9, #0284c7)", border: "none", borderRadius: 9, color: "#fff", padding: "10px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
              Generate API Key
            </button>
          </form>

          {newKeySecret && (
            <div style={{ padding: 12, borderRadius: 10, background: "rgba(16,185,129,0.10)", border: "1px solid rgba(16,185,129,0.35)", marginBottom: 14 }}>
              <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.green, marginBottom: 4 }}>COPY NOW (SHOWN ONCE)</div>
              <code style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.textPrimary, wordBreak: "break-all" }}>{newKeySecret}</code>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {keys.slice(0, 5).map((k) => (
              <div key={k.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", borderRadius: 8, background: "rgba(255,255,255,0.025)", border: `1px solid ${colors.border}` }}>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: colors.textPrimary }}>{k.name}</div>
                  <div style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.textMuted }}>{k.prefix} · {k.organization}</div>
                </div>
                <span style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.blue, textTransform: "uppercase" }}>{k.tier}</span>
              </div>
            ))}
          </div>
        </GlassCard>

        {/* Live Interactive API Playground */}
        <GlassCard>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <IconTerminal size={16} color={colors.blue} />
            <div style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: 700, color: colors.textPrimary }}>
              Live Endpoint Playground
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <input
              value={testPath}
              onChange={(e) => setTestPath(e.target.value)}
              style={{ flex: 1, background: colors.bg, border: `1px solid ${colors.borderStrong}`, borderRadius: 9, padding: "8px 12px", color: colors.blue, fontFamily: fonts.mono, fontSize: 12 }}
            />
            <button
              onClick={() => runPlayground()}
              disabled={testing}
              style={{ background: colors.blue, border: "none", borderRadius: 9, color: "#060911", padding: "8px 16px", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
            >
              {testing ? "Running..." : "Send"}
            </button>
          </div>

          <pre style={{ ...glass.subtle, padding: 14, minHeight: 220, maxHeight: 280, overflow: "auto", fontFamily: fonts.mono, fontSize: 11.5, color: "#a7f3d0", lineHeight: 1.55 }}>
            {testOut || "// Click Send or pick an endpoint below to inspect live JSON"}
          </pre>
        </GlassCard>
      </div>

      {/* Endpoint Catalog */}
      <GlassCard>
        <div style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>
          REST API Reference ({BACKEND_URL})
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {ENDPOINTS.map((ep) => (
            <div
              key={ep.path}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
                padding: "11px 14px",
                borderRadius: 10,
                background: "rgba(255,255,255,0.025)",
                border: `1px solid ${colors.border}`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontFamily: fonts.mono, fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 6, background: ep.method === "GET" ? "rgba(16,185,129,0.14)" : "rgba(56,189,248,0.14)", color: ep.method === "GET" ? colors.green : colors.blue }}>
                  {ep.method}
                </span>
                <code style={{ fontFamily: fonts.mono, fontSize: 12.5, color: colors.textPrimary, overflowWrap: "anywhere" }}>{ep.path}</code>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 12, color: colors.textSecondary }}>{ep.desc}</span>
                {ep.method === "GET" && ep.path !== "/api/export/index.csv" && (
                  <button
                    onClick={() => runPlayground(ep.path)}
                    style={{ background: "transparent", border: `1px solid ${colors.borderStrong}`, borderRadius: 7, color: colors.blue, padding: "4px 10px", fontFamily: fonts.mono, fontSize: 11, cursor: "pointer" }}
                  >
                    Try
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  )
}
