// Unified API service client + WebSocket URL resolver (no fake Math.random fallbacks)

export const BACKEND_URL = (
  import.meta.env?.VITE_API_URL ||
  import.meta.env?.VITE_BACKEND_URL ||
  (typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ? `http://${window.location.hostname}:8000`
    : "https://apix-india-api.onrender.com")
).replace(/\/$/, "")

export const WS_URL = BACKEND_URL.replace(/^http/, "ws") + "/ws/live"

export const AIRPORTS = [
  { code: "DEL", name: "Indira Gandhi International",      city: "Delhi",       state: "Delhi",           region: "North" },
  { code: "BOM", name: "Chhatrapati Shivaji Maharaj Intl", city: "Mumbai",      state: "Maharashtra",     region: "West"  },
  { code: "BLR", name: "Kempegowda International",         city: "Bengaluru",   state: "Karnataka",       region: "South" },
  { code: "CCU", name: "Netaji Subhas Chandra Bose Intl",  city: "Kolkata",     state: "West Bengal",     region: "East"  },
  { code: "MAA", name: "Chennai International",            city: "Chennai",     state: "Tamil Nadu",      region: "South" },
  { code: "HYD", name: "Rajiv Gandhi International",       city: "Hyderabad",   state: "Telangana",       region: "South" },
  { code: "GOI", name: "Goa Dabolim International",        city: "Goa",         state: "Goa",             region: "West"  },
  { code: "AMD", name: "Sardar Vallabhbhai Patel Intl",    city: "Ahmedabad",   state: "Gujarat",         region: "West"  },
  { code: "PNQ", name: "Pune International",               city: "Pune",        state: "Maharashtra",     region: "West"  },
  { code: "JAI", name: "Jaipur International",             city: "Jaipur",      state: "Rajasthan",       region: "North" },
  { code: "COK", name: "Cochin International",             city: "Kochi",       state: "Kerala",          region: "South" },
  { code: "SXR", name: "Sheikh ul-Alam International",     city: "Srinagar",    state: "Jammu & Kashmir", region: "North" },
  { code: "GAU", name: "Lokpriya Gopinath Bordoloi Intl",  city: "Guwahati",    state: "Assam",           region: "East"  },
  { code: "ATQ", name: "Sri Guru Ram Dass Jee Intl",       city: "Amritsar",    state: "Punjab",          region: "North" },
  { code: "LKO", name: "Chaudhary Charan Singh Intl",      city: "Lucknow",     state: "Uttar Pradesh",   region: "North" },
  { code: "BBI", name: "Biju Patnaik International",       city: "Bhubaneswar", state: "Odisha",          region: "East"  },
]

async function apiFetch(path, options = {}) {
  const res = await fetch(`${BACKEND_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const err = await res.json()
      detail = err.detail || detail
    } catch {}
    throw new Error(detail)
  }
  return res.json()
}

export const wakeServer          = () => apiFetch("/").catch(() => null)
export const fetchHealth         = () => apiFetch("/")
export const fetchSystemHealth   = () => apiFetch("/api/system/health")
export const fetchStats          = () => apiFetch("/api/stats")
export const fetchLiveStatus     = () => apiFetch("/api/live/status")
export const fetchLiveFeed       = (limit = 20) => apiFetch(`/api/live/feed?limit=${limit}`)

export const fetchLatestIndex    = () => apiFetch("/api/index/latest")
export const fetchIndexHistory   = (days = 60) => apiFetch(`/api/index/history?days=${days}`)
export const fetchAnomalies      = (days = 90) => apiFetch(`/api/anomalies?days=${days}`)
export const fetchBacktest       = () => apiFetch("/api/backtest")

export const fetchRoutes         = (includeExtended = true) => apiFetch(`/api/routes?include_extended=${includeExtended}`)
export const fetchAirports       = () => apiFetch("/api/airports")
export const fetchRouteDetail    = (origin, destination) => apiFetch(`/api/route/${origin}/${destination}`)
export const fetchRouteFares     = (origin, destination, advanceDays = 7, limit = 40) =>
  apiFetch(`/api/route/${origin}/${destination}/fares?advance_days=${advanceDays}&limit=${limit}`)

export const fetchSearchFares    = (origin, destination, date, limit = 60) => {
  const params = new URLSearchParams({ origin, destination, limit: String(limit) })
  if (date) params.set("date", date)
  return apiFetch(`/api/search?${params}`)
}

export const fetchAnalyticsSummary = () => apiFetch("/api/analytics/summary")
export const fetchAnalyticsFull    = () => apiFetch("/api/analytics/full")

// Applied AI Endpoints
export const fetchRoutePrediction  = (origin, destination, travelDate = null) => {
  const q = travelDate ? `?travel_date=${encodeURIComponent(travelDate)}` : ""
  return apiFetch(`/api/ai/predict/${origin}/${destination}${q}`)
}
export const fetchDailyAiBrief     = () => apiFetch("/api/ai/brief")
export const queryCopilot          = (query, contextRoute = null) =>
  apiFetch("/api/ai/copilot", {
    method: "POST",
    body: JSON.stringify({ query, context_route: contextRoute }),
  })
export const runMacroSimulation    = (payload) =>
  apiFetch("/api/ai/simulate", {
    method: "POST",
    body: JSON.stringify(payload),
  })

// SaaS Business Endpoints (Alerts & Developer API Keys)
export const fetchAlerts         = (route = null) =>
  apiFetch(route ? `/api/alerts?route=${encodeURIComponent(route)}` : "/api/alerts")
export const createAlert         = (payload) =>
  apiFetch("/api/alerts", { method: "POST", body: JSON.stringify(payload) })
export const deleteAlert         = (id) =>
  apiFetch(`/api/alerts/${encodeURIComponent(id)}`, { method: "DELETE" })

export const fetchDeveloperTiers = () => apiFetch("/api/developer/tiers")
export const fetchDeveloperKeys  = () => apiFetch("/api/developer/keys")
export const createDeveloperKey  = (payload) =>
  apiFetch("/api/developer/keys", { method: "POST", body: JSON.stringify(payload) })

export const getIndexCsvExportUrl = (days = 90) => `${BACKEND_URL}/api/export/index.csv?days=${days}`
