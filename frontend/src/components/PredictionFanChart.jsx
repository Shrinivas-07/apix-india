import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { colors, fonts, glass } from "../styles/theme"

function ForecastTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  if (!row) return null

  return (
    <div style={{ ...glass.strong, padding: "12px 14px", borderRadius: 12, minWidth: 180 }}>
      <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginBottom: 6 }}>
        {label} (T+{row.advance_days})
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
        <span style={{ color: colors.textSecondary }}>Upper (P90)</span>
        <span style={{ fontFamily: fonts.mono, color: colors.red, fontWeight: 600 }}>
          ₹{row.p90?.toLocaleString("en-IN")}
        </span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 3 }}>
        <span style={{ color: colors.textPrimary, fontWeight: 600 }}>Expected (P50)</span>
        <span style={{ fontFamily: fonts.mono, color: colors.blue, fontWeight: 700 }}>
          ₹{row.p50?.toLocaleString("en-IN")}
        </span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
        <span style={{ color: colors.textSecondary }}>Floor (P10)</span>
        <span style={{ fontFamily: fonts.mono, color: colors.green, fontWeight: 600 }}>
          ₹{row.p10?.toLocaleString("en-IN")}
        </span>
      </div>
      {row.festival && (
        <div style={{ fontSize: 10, color: colors.amber, marginTop: 6 }}>
          Peak flag: {row.festival}
        </div>
      )}
    </div>
  )
}

export default function PredictionFanChart({ series = [], height = 220 }) {
  if (!series.length) return null

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="aiBandGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={colors.purple} stopOpacity={0.28} />
            <stop offset="95%" stopColor={colors.blue} stopOpacity={0.04} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }}
          tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip content={<ForecastTooltip />} />
        <Area
          type="monotone"
          dataKey="p90"
          stroke={colors.red}
          strokeWidth={1}
          strokeDasharray="3 3"
          fill="url(#aiBandGrad)"
          name="Upper P90"
        />
        <Line
          type="monotone"
          dataKey="p50"
          stroke={colors.blue}
          strokeWidth={2.5}
          dot={{ r: 3, fill: colors.blue }}
          name="Expected P50"
        />
        <Line
          type="monotone"
          dataKey="p10"
          stroke={colors.green}
          strokeWidth={1.5}
          strokeDasharray="4 4"
          dot={false}
          name="Floor P10"
        />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
