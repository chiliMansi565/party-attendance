import { useMemo, type CSSProperties } from 'react'

const COLORS = ['#e9c46a', '#f4dc9c', '#fff6dc', '#ef8a80', '#9fb4ff', '#d9a93f']

// Deterministic pseudo-random so a given seed always looks the same.
function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

/** One burst of falling confetti. Change `seed` (e.g. the guest id) to replay it. */
export function Confetti({ seed, pieces = 70 }: { seed: number; pieces?: number }) {
  const items = useMemo(() => Array.from({ length: pieces }, (_, i) => {
    const r = (k: number) => rand(seed * 131 + i * 17 + k)
    return {
      '--x': `${r(1) * 100}%`,
      '--w': `${8 + r(2) * 10}px`,
      '--c': COLORS[Math.floor(r(3) * COLORS.length)],
      '--d': `${2.6 + r(4) * 2.4}s`,
      '--delay': `${r(5) * 0.9}s`,
      '--drift': `${(r(6) - 0.5) * 30}vw`,
      '--rot': `${(r(7) - 0.5) * 1440}deg`,
    } as CSSProperties
  }), [seed, pieces])

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {items.map((style, i) => <span key={`${seed}-${i}`} className="confetti" style={style} />)}
    </div>
  )
}

/** Slowly twinkling gold stars for the background. */
export function Stars({ count = 40 }: { count?: number }) {
  const stars = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: `${rand(i + 1) * 100}%`,
    top: `${rand(i + 101) * 100}%`,
    size: 2 + rand(i + 201) * 3,
    delay: `${rand(i + 301) * 3}s`,
    duration: `${2.5 + rand(i + 401) * 3}s`,
  })), [count])

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {stars.map((s, i) => (
        <span
          key={i}
          className="absolute animate-twinkle rounded-full bg-gold-300"
          style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay, animationDuration: s.duration, boxShadow: '0 0 8px rgb(244 220 156 / 0.8)' }}
        />
      ))}
    </div>
  )
}

export function Sparkle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M12 1.5l2.6 7.9 7.9 2.6-7.9 2.6L12 22.5l-2.6-7.9L1.5 12l7.9-2.6z" />
    </svg>
  )
}
