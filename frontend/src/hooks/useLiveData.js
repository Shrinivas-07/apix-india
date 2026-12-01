// WebSocket live telemetry hook connecting cleanly to backend stream

import { useState, useEffect, useRef, useCallback } from "react"
import { WS_URL } from "../api"

export default function useLiveData() {
  const [data, setData]             = useState(null)
  const [connected, setConnected]   = useState(false)
  const [lastUpdate, setLastUpdate] = useState(null)
  const [error, setError]           = useState(null)

  const wsRef      = useRef(null)
  const pingRef    = useRef(null)
  const retryRef   = useRef(null)
  const retryCount = useRef(0)

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return

    try {
      const ws = new WebSocket(WS_URL)
      wsRef.current = ws

      ws.onopen = () => {
        setConnected(true)
        setError(null)
        retryCount.current = 0
        pingRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send("ping")
        }, 30000)
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          if (msg.type === "pong" || msg.type === "keepalive") return
          if (msg.type === "update") {
            setData(msg)
            setLastUpdate(new Date())
          }
        } catch {}
      }

      ws.onclose = () => {
        setConnected(false)
        clearInterval(pingRef.current)
        const delay = Math.min(1500 * Math.pow(2, retryCount.current), 30000)
        retryCount.current += 1
        retryRef.current = setTimeout(connect, delay)
      }

      ws.onerror = () => {
        setError("WebSocket unavailable — REST mode active")
        ws.close()
      }
    } catch {
      setError("Could not initialize live stream")
    }
  }, [])

  useEffect(() => {
    connect()
    return () => {
      clearInterval(pingRef.current)
      clearTimeout(retryRef.current)
      if (wsRef.current) wsRef.current.close(1000, "Unmounted")
    }
  }, [connect])

  return { data, connected, lastUpdate, error }
}
