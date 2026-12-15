export default function BrandLogo({ size = 34, showGlow = true }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-label="FareSync APIx Logo"
      style={{
        display: "block",
        flexShrink: 0,
        filter: showGlow ? "drop-shadow(0 4px 14px rgba(56, 189, 248, 0.32))" : "none",
      }}
    >
      <defs>
        <linearGradient id="fsBg" x1="44" y1="32" x2="468" y2="480" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f1b33" />
          <stop offset="55%" stopColor="#080e1c" />
          <stop offset="100%" stopColor="#04070e" />
        </linearGradient>
        <linearGradient id="fsRing" x1="64" y1="64" x2="448" y2="448" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.6" />
          <stop offset="50%" stopColor="#22d3ee" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#10b981" stopOpacity="0.52" />
        </linearGradient>
        <linearGradient id="fsWing" x1="112" y1="340" x2="404" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0284c7" />
          <stop offset="48%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
        <linearGradient id="fsTrail" x1="90" y1="360" x2="365" y2="158" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.92" />
        </linearGradient>
      </defs>

      <rect x="20" y="20" width="472" height="472" rx="112" fill="url(#fsBg)" />
      <rect x="24" y="24" width="464" height="464" rx="108" stroke="url(#fsRing)" strokeWidth="6" />
      <circle cx="256" cy="256" r="168" stroke="#38bdf8" strokeOpacity="0.16" strokeWidth="2.5" strokeDasharray="10 12" />
      <circle cx="256" cy="256" r="112" stroke="#10b981" strokeOpacity="0.15" strokeWidth="2" />

      <rect x="116" y="318" width="24" height="58" rx="7" fill="#1e3a5f" />
      <rect x="154" y="286" width="24" height="90" rx="7" fill="#0284c7" />
      <rect x="192" y="246" width="24" height="130" rx="7" fill="#38bdf8" />
      <rect x="230" y="274" width="24" height="102" rx="7" fill="#10b981" fillOpacity="0.88" />

      <path d="M98 312 C 166 250, 240 206, 376 142" stroke="url(#fsTrail)" strokeWidth="12" strokeLinecap="round" />
      <path d="M396 122 L212 184 L286 218 L272 294 L396 122 Z" fill="url(#fsWing)" />
      <path d="M286 218 L396 122 L272 294 L298 232 Z" fill="#ffffff" fillOpacity="0.22" />

      <circle cx="394" cy="124" r="12" fill="#34d399" />
      <circle cx="394" cy="124" r="22" stroke="#34d399" strokeOpacity="0.4" strokeWidth="4" />
    </svg>
  )
}
