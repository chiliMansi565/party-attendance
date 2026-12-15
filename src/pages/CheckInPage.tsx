import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Confetti, Sparkle, Stars } from '../components/Celebration'
import { EVENT } from '../config'
import { api, formatTime, type CheckInResult, type Department } from '../lib/api'
import { toFriendlyError } from '../lib/errors'
import { isSupabaseConfigured } from '../lib/supabase'

const REMEMBER_KEY = 'attendance:checked-in'
type Done = { name: string; department: string; at: string; fresh: boolean }

function remembered(): Done | null {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY)
    return raw ? { ...(JSON.parse(raw) as Done), fresh: false } : null
  } catch {
    return null
  }
}

// The page the QR code opens on a guest's phone.
export function CheckInPage() {
  const [departments, setDepartments] = useState<Department[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  const [name, setName] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [touched, setTouched] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<CheckInResult | null>(null)
  const [done, setDone] = useState<Done | null>(remembered)

  useEffect(() => {
    let cancelled = false
    api.listDepartments()
      .then((d) => { if (!cancelled) { setDepartments(d); setLoadError(null) } })
      .catch((e) => { if (!cancelled) setLoadError(toFriendlyError(e)) })
    return () => { cancelled = true }
  }, [reload])

  const nameError = touched && name.trim().length < 2 ? 'Please enter your full name.' : null
  const deptError = touched && !departmentId ? 'Please choose your department.' : null

  async function submit(nameToUse: string, deptToUse: string) {
    setTouched(true)
    if (nameToUse.trim().length < 2 || !deptToUse || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const r = await api.checkIn(nameToUse.trim(), Number(deptToUse))
      if (r.status === 'checked_in' || r.status === 'already') {
        const d: Done = {
          name: r.name,
          department: r.department,
          at: r.status === 'already' ? r.checked_in_at : new Date().toISOString(),
          fresh: r.status === 'checked_in',
        }
        localStorage.setItem(REMEMBER_KEY, JSON.stringify(d))
        setDone(d)
        setResult(null)
      } else if (r.status === 'invalid') {
        setError('Please enter your full name.')
      } else {
        setResult(r)
      }
    } catch (e) {
      setError(toFriendlyError(e))
    } finally {
      setSubmitting(false)
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void submit(name, departmentId)
  }

  function startOver() {
    localStorage.removeItem(REMEMBER_KEY)
    setDone(null)
    setResult(null)
    setName('')
    setDepartmentId('')
    setTouched(false)
    setError(null)
  }

  if (done) return <Welcome done={done} onAnother={startOver} />

  const departmentName = departments?.find((d) => String(d.id) === departmentId)?.name

  return (
    <Shell>
      <header className="animate-rise text-center">
        <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.25em] text-gold-400 uppercase">
          <Sparkle className="h-3 w-3" /> Guest check-in <Sparkle className="h-3 w-3" />
        </p>
        <h1 className="gold-text mt-3 animate-shimmer font-display text-4xl leading-tight font-semibold sm:text-5xl">
          {EVENT.name}
        </h1>
        <p className="mt-2 font-display text-lg text-cream-soft italic">{EVENT.tagline}</p>
      </header>

      <div className="mt-8 animate-rise rounded-3xl border border-white/10 bg-night-800/70 p-6 shadow-glow backdrop-blur [animation-delay:120ms] sm:p-8">
        {!isSupabaseConfigured && (
          <Notice tone="danger">The app is missing its Supabase settings. Check <code>.env.local</code> or the GitHub variables.</Notice>
        )}

        {loadError ? (
          <div className="text-center">
            <Notice tone="danger">{loadError}</Notice>
            <button onClick={() => setReload((n) => n + 1)} className="mt-4 font-semibold text-gold-400 underline underline-offset-4">
              Try again
            </button>
          </div>
        ) : departments === null ? (
          <div className="grid place-items-center py-10 text-gold-300" role="status">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-current border-t-transparent" />
            <span className="sr-only">Loading</span>
          </div>
        ) : departments.length === 0 ? (
          <p className="py-6 text-center text-cream-soft">Check-in isn't open yet. Please ask the registration desk.</p>
        ) : result ? (
          <Clarify
            result={result}
            typedName={name}
            departmentName={departmentName}
            busy={submitting}
            error={error}
            onPickName={(picked) => { setName(picked); void submit(picked, departmentId) }}
            onPickDepartment={(id) => { setDepartmentId(String(id)); void submit(name, String(id)) }}
            onBack={() => { setResult(null); setError(null) }}
          />
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            <div>
              <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-cream">Your full name</label>
              <input
                id="name"
                type="text"
                autoComplete="name"
                autoCapitalize="words"
                enterKeyHint="next"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={Boolean(nameError)}
                aria-describedby={nameError ? 'name-error' : undefined}
                placeholder="e.g. Juan Dela Cruz"
                className={fieldClass(Boolean(nameError))}
              />
              {nameError && <p id="name-error" className="mt-1.5 text-sm text-rose-400">{nameError}</p>}
            </div>

            <div>
              <label htmlFor="department" className="mb-1.5 block text-sm font-medium text-cream">Department</label>
              <select
                id="department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                aria-invalid={Boolean(deptError)}
                aria-describedby={deptError ? 'dept-error' : undefined}
                className={`${fieldClass(Boolean(deptError))} ${departmentId ? '' : 'text-cream-faint'}`}
              >
                <option value="" disabled>Select your department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              {deptError && <p id="dept-error" className="mt-1.5 text-sm text-rose-400">{deptError}</p>}
            </div>

            {error && <Notice tone="danger">{error}</Notice>}

            <GoldButton type="submit" busy={submitting}>{submitting ? 'Checking in…' : 'Check in'}</GoldButton>
          </form>
        )}
      </div>
    </Shell>
  )
}

function Clarify({ result, typedName, departmentName, busy, error, onPickName, onPickDepartment, onBack }: {
  result: CheckInResult
  typedName: string
  departmentName?: string
  busy: boolean
  error: string | null
  onPickName: (name: string) => void
  onPickDepartment: (id: number) => void
  onBack: () => void
}) {
  if (result.status === 'wrong_department') {
    return (
      <div className="text-center">
        <p className="font-display text-2xl font-semibold">Is this you?</p>
        <p className="mt-2 text-cream-soft">
          We found <strong className="text-cream">{typedName.trim()}</strong> in{' '}
          <strong className="text-gold-300">{result.department}</strong>, not {departmentName}.
        </p>
        {error && <div className="mt-4"><Notice tone="danger">{error}</Notice></div>}
        <div className="mt-6 space-y-3">
          <GoldButton busy={busy} onClick={() => onPickDepartment(result.department_id)}>Yes, check me in</GoldButton>
          <GhostButton onClick={onBack}>No, go back</GhostButton>
        </div>
      </div>
    )
  }

  const suggestions = result.status === 'not_found' ? result.suggestions : []
  return (
    <div className="text-center">
      <p className="font-display text-2xl font-semibold">
        {suggestions.length ? 'Did you mean…' : "We couldn't find you"}
      </p>
      {suggestions.length > 0 ? (
        <>
          <p className="mt-2 text-sm text-cream-soft">Tap your name in {departmentName}:</p>
          <div className="mt-5 space-y-2.5">
            {suggestions.map((s) => (
              <button
                key={s}
                disabled={busy}
                onClick={() => onPickName(s)}
                className="flex h-13 w-full items-center justify-between rounded-xl border border-gold-400/40 bg-night-900/60 px-4 text-left font-semibold text-cream transition hover:border-gold-400 hover:bg-night-700 disabled:opacity-60"
              >
                {s}
                <span className="text-gold-400" aria-hidden>→</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="mt-2 text-cream-soft">
          "{typedName.trim()}" isn't on the {departmentName} guest list. Check the spelling, or try your name as it appears on your company ID.
        </p>
      )}
      {error && <div className="mt-4"><Notice tone="danger">{error}</Notice></div>}
      <div className="mt-6"><GhostButton onClick={onBack}>{suggestions.length ? 'None of these, edit my name' : 'Edit my name'}</GhostButton></div>
      <p className="mt-5 text-xs text-cream-faint">Still stuck? The registration desk will check you in.</p>
    </div>
  )
}

function Welcome({ done, onAnother }: { done: Done; onAnother: () => void }) {
  const firstName = done.name.split(' ')[0]
  return (
    <Shell>
      {done.fresh && <Confetti seed={done.name.length * 7 + 3} pieces={60} />}
      <div className="animate-welcome text-center">
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-gold-400/15 text-gold-400 shadow-glow">
          <svg viewBox="0 0 24 24" className="h-10 w-10" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </div>
        <p className="mt-6 text-xs font-semibold tracking-[0.25em] text-gold-400 uppercase">
          {done.fresh ? "You're checked in" : 'Already checked in'}
        </p>
        <h1 className="gold-text mt-3 animate-shimmer font-display text-5xl leading-tight font-semibold">
          Welcome, {firstName}!
        </h1>
        <p className="mt-3 text-lg text-cream">{done.name}</p>
        <p className="mt-1 inline-block rounded-full border border-gold-400/40 px-3 py-1 text-sm text-gold-300">{done.department}</p>
        <p className="mt-8 font-display text-xl text-cream-soft italic">
          {done.fresh ? 'Look up at the big screen ✨' : `Checked in at ${formatTime(done.at)}. Enjoy the party!`}
        </p>
      </div>
      <button onClick={onAnother} className="mx-auto mt-14 block text-sm text-cream-faint underline underline-offset-4 hover:text-cream">
        Check in someone else on this phone
      </button>
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="gala-bg relative min-h-dvh overflow-hidden">
      <Stars count={28} />
      <div className="relative mx-auto max-w-md px-5 pt-[max(3rem,env(safe-area-inset-top))] pb-12">{children}</div>
    </main>
  )
}

function Notice({ tone, children }: { tone: 'danger'; children: ReactNode }) {
  return (
    <div role="alert" className={`rounded-xl p-3 text-sm ${tone === 'danger' ? 'bg-rose-400/15 text-rose-400' : ''}`}>
      {children}
    </div>
  )
}

function GoldButton({ children, busy, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button
      {...props}
      disabled={busy || props.disabled}
      className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-gold-500 via-gold-400 to-gold-300 text-lg font-bold text-night-900 shadow-[0_10px_30px_-10px_var(--color-gold-400)] transition hover:brightness-105 active:translate-y-px disabled:cursor-wait disabled:opacity-70"
    >
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-night-900 border-t-transparent" />}
      {children}
    </button>
  )
}

function GhostButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="h-12 w-full rounded-xl border border-white/15 font-semibold text-cream transition hover:bg-white/5"
    />
  )
}

function fieldClass(hasError: boolean) {
  return [
    'h-13 w-full rounded-xl border bg-night-900/70 px-4 text-base text-cream placeholder:text-cream-faint',
    'outline-none transition focus:ring-4',
    hasError ? 'border-rose-400 focus:ring-rose-400/20' : 'border-white/15 focus:border-gold-400 focus:ring-gold-400/20',
  ].join(' ')
}
