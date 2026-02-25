export default function Logo() {
  return (
    <div className="logo-mark">
      <svg viewBox="0 0 48 48" role="img" aria-label="Tempo logo">
        <rect x="4" y="4" width="40" height="40" rx="12" fill="#0b0b0b" />
        <path
          d="M16 28c4-7 12-11 20-12"
          stroke="#f6c90e"
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="30" cy="18" r="5" fill="#ffffff" />
      </svg>
      <div className="logo-text">
        <span className="logo-name">Tempo</span>
        <span className="logo-tag">Scheduler</span>
      </div>
    </div>
  )
}
