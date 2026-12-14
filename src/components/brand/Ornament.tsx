export function OrnamentLine({ className = '' }: { className?: string }) {
  return (
    <div className={`ornament-band ${className}`} aria-hidden="true">
      <svg width="118" height="14" viewBox="0 0 118 14" fill="none">
        <path d="M4 7h34" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1" />
        <path d="M80 7h34" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1" />
        <path d="M59 1.5 64.5 7 59 12.5 53.5 7Z" stroke="currentColor" strokeWidth="1.1" />
        <path d="M59 4.4 61.6 7 59 9.6 56.4 7Z" fill="currentColor" />
        <path d="M46 3.5 49.5 7 46 10.5 42.5 7Z" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1" />
        <path d="M72 3.5 75.5 7 72 10.5 68.5 7Z" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1" />
        <circle cx="37.5" cy="7" r="1.2" fill="currentColor" fillOpacity="0.7" />
        <circle cx="80.5" cy="7" r="1.2" fill="currentColor" fillOpacity="0.7" />
      </svg>
    </div>
  );
}

/** Subtle Illyrian textile-style diamond motif strip. */
export function OrnamentStrip({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 240 12"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <path d="M0 6h240" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" />
      {Array.from({ length: 12 }).map((_, i) => (
        <g key={i} transform={`translate(${i * 20 + 10} 6)`}>
          <path d="M0 -4.5 4.5 0 0 4.5 -4.5 0Z" stroke="currentColor" strokeWidth="0.9" />
          <circle r="1.1" fill="currentColor" />
          <path d="M7 -3 10 0 7 3" stroke="currentColor" strokeOpacity="0.6" strokeWidth="0.9" />
        </g>
      ))}
    </svg>
  );
}
