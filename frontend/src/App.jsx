import { Suspense, lazy, useEffect, useState } from "react"
import { Route, Routes, useLocation } from "react-router-dom"
import { AnimatePresence } from "framer-motion"
import { fetchLatestIndex, wakeServer } from "./api"
import CopilotModal from "./components/CopilotModal"
import Footer from "./components/Footer"
import Navbar from "./components/Navbar"
import PageTransition from "./components/PageTransition"
import Skeleton from "./components/Skeleton"
import { gradients } from "./styles/theme"

const Home       = lazy(() => import("./pages/Home"))
const IndexPage  = lazy(() => import("./pages/Index"))
const RoutesPage = lazy(() => import("./pages/Routes"))
const RoutePage  = lazy(() => import("./pages/RoutePage"))
const AirportHub = lazy(() => import("./pages/AirportHub"))
const DgcaStats  = lazy(() => import("./pages/DgcaStats"))
const Search     = lazy(() => import("./pages/Search"))
const Analytics  = lazy(() => import("./pages/Analytics"))
const Compare    = lazy(() => import("./pages/Compare"))
const Backtest   = lazy(() => import("./pages/Backtest"))
const ApiDocs    = lazy(() => import("./pages/ApiDocs"))
const Alerts     = lazy(() => import("./pages/Alerts"))
const Status     = lazy(() => import("./pages/Status"))
const NotFound   = lazy(() => import("./pages/NotFound"))

function PageLoader() {
  return (
    <div style={{ maxWidth: 1280, margin: "0 auto", padding: "32px 20px" }}>
      <Skeleton h={140} radius={16} />
    </div>
  )
}

export default function App() {
  const location = useLocation()
  const [apix, setApix] = useState(null)
  const [copilotOpen, setCopilotOpen] = useState(false)

  useEffect(() => {
    wakeServer()
    fetchLatestIndex()
      .then((d) => setApix(d?.apix_value))
      .catch(() => {})
  }, [])

  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setCopilotOpen((v) => !v)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const routeMatch = location.pathname.startsWith("/route/")
    ? location.pathname.replace("/route/", "")
    : null

  return (
    <div className="aviation-grid-bg" style={{ minHeight: "100vh", background: gradients.hero, position: "relative" }}>
      <div style={{ position: "fixed", inset: 0, background: gradients.mesh, pointerEvents: "none", zIndex: 0 }} />

      <div style={{ position: "relative", zIndex: 1 }}>
        <Navbar apix={apix} onOpenCopilot={() => setCopilotOpen(true)} />

        <Suspense fallback={<PageLoader />}>
          <AnimatePresence mode="wait">
            <Routes location={location} key={location.pathname}>
              <Route path="/" element={<PageTransition><Home onOpenCopilot={() => setCopilotOpen(true)} /></PageTransition>} />
              <Route path="/index" element={<PageTransition><IndexPage /></PageTransition>} />
              <Route path="/routes" element={<PageTransition><RoutesPage /></PageTransition>} />
              <Route path="/route/:id" element={<PageTransition><RoutePage /></PageTransition>} />
              <Route path="/airport" element={<PageTransition><AirportHub /></PageTransition>} />
              <Route path="/airport/:iata" element={<PageTransition><AirportHub /></PageTransition>} />
              <Route path="/dgca" element={<PageTransition><DgcaStats /></PageTransition>} />
              <Route path="/search" element={<PageTransition><Search /></PageTransition>} />
              <Route path="/compare" element={<PageTransition><Compare /></PageTransition>} />
              <Route path="/analytics" element={<PageTransition><Analytics /></PageTransition>} />
              <Route path="/backtest" element={<PageTransition><Backtest /></PageTransition>} />
              <Route path="/api" element={<PageTransition><ApiDocs /></PageTransition>} />
              <Route path="/alerts" element={<PageTransition><Alerts /></PageTransition>} />
              <Route path="/status" element={<PageTransition><Status /></PageTransition>} />
              <Route path="*" element={<PageTransition><NotFound /></PageTransition>} />
            </Routes>
          </AnimatePresence>
        </Suspense>

        <Footer />
      </div>

      <CopilotModal
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        contextRoute={routeMatch}
      />
    </div>
  )
}
