import { Link } from 'react-router'
import { Sparkle } from '../components/Celebration'
import { QrCode } from '../components/QrCode'
import { EVENT } from '../config'
import { checkInUrl } from '../lib/api'

// Printable poster for the entrance / tables. Print → "Save as PDF" also works.
export function QrPage() {
  const url = checkInUrl()
  return (
    <main className="theme-light min-h-dvh bg-paper text-ink print:bg-white">
      <div className="no-print mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
        <Link to="/admin" className="text-sm font-semibold text-ink-soft underline underline-offset-4">← Admin</Link>
        <button onClick={() => window.print()} className="h-10 rounded-lg bg-ink px-4 text-sm font-semibold text-cream">Print poster</button>
      </div>

      <section className="mx-auto flex max-w-2xl flex-col items-center px-6 pt-6 pb-12 text-center print:pt-16">
        <p className="flex items-center gap-2 text-sm font-semibold tracking-[0.3em] text-gold-600 uppercase">
          <Sparkle className="h-3.5 w-3.5" /> Welcome <Sparkle className="h-3.5 w-3.5" />
        </p>
        <h1 className="mt-3 font-display text-5xl leading-tight font-semibold sm:text-6xl">{EVENT.name}</h1>
        <p className="mt-2 font-display text-xl text-ink-soft italic">{EVENT.tagline}</p>

        <div className="mt-10 rounded-3xl border-4 border-gold-400 bg-white p-5 shadow-card">
          <QrCode value={url} className="h-72 w-72 sm:h-80 sm:w-80" />
        </div>

        <ol className="mt-10 space-y-2 text-xl">
          <li><strong>1.</strong> Scan with your phone camera</li>
          <li><strong>2.</strong> Enter your name and department</li>
          <li><strong>3.</strong> Look for your name on the big screen ✨</li>
        </ol>
        <p className="mt-8 text-xs break-all text-ink-faint">{url}</p>
      </section>
    </main>
  )
}
