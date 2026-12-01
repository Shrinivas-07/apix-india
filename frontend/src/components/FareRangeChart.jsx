import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { colors, fonts, glass } from "../styles/theme"

function RangeTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const d = payload[0]?.payload
  if (!d) return null

  return (
    <div style={{ ...glass.strong, padding: "12px 14px", borderRadius: 12, minWidth: 170 }}>
      <div style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginBottom: 6 }}>
        T+{label} days advance
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {[
          { label: "Max fare", value: d.max_fare, color: colors.red },
          { label: "Avg fare", value: d.avg_fare, color: colors.blue },
          { label: "Min fare", value: d.min_fare, color: colors.green },
          { label: "Samples", value: d.sample_count, color: colors.textMuted, noRs: true },
        ].map((item) => (
          <div key={item.label} style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
            <span style={{ fontSize: 12, color: colors.textSecondary }}>{item.label}</span>
            <span style={{ fontFamily: fonts.mono, fontSize: 12.5, fontWeight: 700, color: item.color }}>
              {item.noRs ? item.value : `₹${item.value?.toLocaleString("en-IN")}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function FareRangeChart({ data = [], height = 260 }) {
  if (!data.length) {
    return (
      <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", color: colors.textMuted }}>
        No range data available
      </div>
    )
  }

  const allVals = data.flatMap((d) => [d.min_fare, d.max_fare]).filter(Boolean)
  const yMin = allVals.length ? Math.floor(Math.min(...allVals) * 0.92) : 0
  const yMax = allVals.length ? Math.ceil(Math.max(...allVals) * 1.05) : 10000

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.07)" />
        <XAxis
          dataKey="advance_days"
          tickFormatter={(v) => `T+${v}`}
          tick={{ fontSize: 11, fill: colors.textMuted, fontFamily: fonts.mono }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          domain={[yMin, yMax]}
          tick={{ fontSize: 10, fill: colors.textMuted, fontFamily: fonts.mono }}
          tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip content={<RangeTooltip />} />
        <Line type="monotone" dataKey="avg_fare" stroke={colors.blue} strokeWidth={2.5} dot={{ r: 4, fill: colors.blue }} name="Avg fare" />
        <Line type="monotone" dataKey="min_fare" stroke={colors.green} strokeWidth={1.5} strokeDasharray="4 4" dot={false} name="Min fare" />
        <Line type="monotone" dataKey="max_fare" stroke={colors.red} strokeWidth={1.5} strokeDasharray="4 4" dot={false} name="Max fare" />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
