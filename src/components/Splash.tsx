export function Splash({ label = 'Loading…', light = false }: { label?: string; light?: boolean }) {
  return (
    <div className={`grid min-h-dvh place-items-center ${light ? 'bg-paper text-ink-soft' : 'gala-bg text-gold-300'}`} role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3">
        <span className="h-10 w-10 animate-spin rounded-full border-2 border-current border-t-transparent" />
        <span className="font-display text-lg italic">{label}</span>
      </div>
    </div>
  )
}
