// Unified API service client v3 + WebSocket URL resolver (no fake Math.random fallbacks)

export const BACKEND_URL = (
  import.meta.env?.VITE_API_URL ||
  import.meta.env?.VITE_BACKEND_URL ||
  (typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ? `http://${window.location.hostname}:8000`
    : "https://apix-india-api.onrender.com")
).replace(/\/$/, "")

export const WS_URL = BACKEND_URL.replace(/^http/, "ws") + "/ws/live"

// Lightweight instant-boot fallback list while /api/airports loads all 116+ scheduled Indian airports
export const AIRPORTS = [
  { code: "DEL", iata: "DEL", name: "Indira Gandhi International",      city: "Delhi",       state: "Delhi",           region: "North", hub_tier: 1, latitude: 28.5562, longitude: 77.1000 },
  { code: "BOM", iata: "BOM", name: "Chhatrapati Shivaji Maharaj Intl", city: "Mumbai",      state: "Maharashtra",     region: "West",  hub_tier: 1, latitude: 19.0896, longitude: 72.8656 },
  { code: "BLR", iata: "BLR", name: "Kempegowda International",         city: "Bengaluru",   state: "Karnataka",       region: "South", hub_tier: 1, latitude: 13.1986, longitude: 77.7066 },
  { code: "CCU", iata: "CCU", name: "Netaji Subhas Chandra Bose Intl",  city: "Kolkata",     state: "West Bengal",     region: "East",  hub_tier: 1, latitude: 22.6547, longitude: 88.4467 },
  { code: "MAA", iata: "MAA", name: "Chennai International",            city: "Chennai",     state: "Tamil Nadu",      region: "South", hub_tier: 1, latitude: 12.9941, longitude: 80.1709 },
  { code: "HYD", iata: "HYD", name: "Rajiv Gandhi International",       city: "Hyderabad",   state: "Telangana",       region: "South", hub_tier: 1, latitude: 17.2403, longitude: 78.4294 },
  { code: "GOI", iata: "GOI", name: "Goa Dabolim International",        city: "Goa",         state: "Goa",             region: "West",  hub_tier: 2, latitude: 15.3808, longitude: 73.8314 },
  { code: "AMD", iata: "AMD", name: "Sardar Vallabhbhai Patel Intl",    city: "Ahmedabad",   state: "Gujarat",         region: "West",  hub_tier: 2, latitude: 23.0772, longitude: 72.6347 },
  { code: "PNQ", iata: "PNQ", name: "Pune International",               city: "Pune",        state: "Maharashtra",     region: "West",  hub_tier: 2, latitude: 18.5822, longitude: 73.9197 },
  { code: "COK", iata: "COK", name: "Cochin International",             city: "Kochi",       state: "Kerala",          region: "South", hub_tier: 2, latitude: 10.1520, longitude: 76.4019 },
  { code: "SXR", iata: "SXR", name: "Sheikh ul-Alam International",     city: "Srinagar",    state: "Jammu & Kashmir", region: "North", hub_tier: 2, latitude: 33.9871, longitude: 74.7742 },
  { code: "GAU", iata: "GAU", name: "Lokpriya Gopinath Bordoloi Intl",  city: "Guwahati",    state: "Assam",           region: "East",  hub_tier: 2, latitude: 26.1061, longitude: 91.5859 },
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
export const fetchNetworkRoutes  = (limit = 150) => apiFetch(`/api/network/routes?limit=${limit}`)
export const fetchAirports       = ({ q = "", tier = null, scheduledOnly = true, limit = 200 } = {}) => {
  const p = new URLSearchParams({ scheduled_only: String(scheduledOnly), limit: String(limit) })
  if (q) p.set("q", q)
  if (tier) p.set("tier", String(tier))
  return apiFetch(`/api/airports?${p}`)
}
export const fetchAirportHub     = (iata) => apiFetch(`/api/airports/${encodeURIComponent(iata)}/hub`)

export const fetchRouteDetail    = (origin, destination) => apiFetch(`/api/route/${origin}/${destination}`)
export const fetchRouteFares     = (origin, destination, advanceDays = 7, limit = 40) =>
  apiFetch(`/api/route/${origin}/${destination}/fares?advance_days=${advanceDays}&limit=${limit}`)

export const fetchSearchFares    = (origin, destination, date, limit = 60) => {
  const params = new URLSearchParams({ origin, destination, limit: String(limit) })
  if (date) params.set("date", date)
  return apiFetch(`/api/flights/search?${params}`)
}

export const triggerLiveFlightFetch = (origin, destination, travel_date) =>
  apiFetch("/api/flights/live-fetch", {
    method: "POST",
    body: JSON.stringify({ origin, destination, travel_date }),
  })

export const fetchAnalyticsSummary = () => apiFetch("/api/analytics/summary")
export const fetchAnalyticsFull    = () => apiFetch("/api/analytics/full")

// 10+ Year DGCA & Macro Fuel Data Endpoints
export const fetchDgcaOverview   = () => apiFetch("/api/dgca/overview")
export const fetchDgcaRoute      = (origin, destination) => apiFetch(`/api/dgca/route/${origin}/${destination}`)
export const fetchDgcaCarriers   = (airline = null) =>
  apiFetch(airline ? `/api/dgca/carriers?airline=${encodeURIComponent(airline)}` : "/api/dgca/carriers")

// Applied AI & Dual-Stage ML Endpoints
export const fetchMlPrediction   = (origin, destination, travelDate = null) => {
  const q = travelDate ? `?travel_date=${encodeURIComponent(travelDate)}` : ""
  return apiFetch(`/api/ml/predict/${origin}/${destination}${q}`)
}
export const fetchMlMetrics      = () => apiFetch("/api/ml/metrics")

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
