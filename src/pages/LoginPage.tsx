import { AuthError } from '@supabase/supabase-js'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '../auth/authContext'
import { Sparkle, Stars } from '../components/Celebration'
import { EVENT } from '../config'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

function toFriendlyMessage(error: unknown): string {
  if (error instanceof AuthError) {
    if (error.code === 'invalid_credentials') return 'Email or password is incorrect.'
    if (error.code === 'email_not_confirmed') return 'This account is not confirmed yet. Confirm it in Supabase → Authentication → Users.'
    if (error.status === 429) return 'Too many attempts. Wait a minute, then try again.'
    if (error.name === 'AuthRetryableFetchError') return "Can't reach the server. Check your internet connection."
    return error.message
  }
  return "Can't reach the server. Check your internet connection."
}

// Admin sign-in (for the admin page and the big screen). Guests never see this.
export function LoginPage() {
  const { session } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/admin'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (session) return <Navigate to={from} replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      })
      if (signInError) setError(toFriendlyMessage(signInError))
    } catch (caught) {
      setError(toFriendlyMessage(caught))
    } finally {
      setSubmitting(false)
    }
  }

  const input = 'h-12 w-full rounded-xl border border-white/15 bg-night-900/70 px-4 text-base text-cream outline-none transition placeholder:text-cream-faint focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20'

  return (
    <main className="gala-bg relative grid min-h-dvh place-items-center overflow-hidden px-5">
      <Stars count={24} />
      <form onSubmit={handleSubmit} noValidate className="relative w-full max-w-sm animate-rise rounded-3xl border border-white/10 bg-night-800/70 p-7 shadow-glow backdrop-blur">
        <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.25em] text-gold-400 uppercase">
          <Sparkle className="h-3 w-3" /> Organizers
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold">{EVENT.name}</h1>
        <p className="mt-1 text-sm text-cream-soft">Sign in to manage the guest list and the big screen.</p>

        {!isSupabaseConfigured && (
          <p className="mt-4 rounded-xl bg-rose-400/15 p-3 text-sm text-rose-400">
            The app is missing its Supabase settings. Check <code>.env.local</code> or the GitHub variables.
          </p>
        )}

        <label htmlFor="email" className="mt-6 mb-1.5 block text-sm font-medium">Email</label>
        <input id="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
          value={email} onChange={(e) => setEmail(e.target.value)} className={input} />

        <label htmlFor="password" className="mt-4 mb-1.5 block text-sm font-medium">Password</label>
        <input id="password" type="password" autoComplete="current-password"
          value={password} onChange={(e) => setPassword(e.target.value)} className={input} />

        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-400/15 p-3 text-sm text-rose-400">{error}</p>}

        <button type="submit" disabled={submitting}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-gold-500 via-gold-400 to-gold-300 font-bold text-night-900 transition hover:brightness-105 disabled:cursor-wait disabled:opacity-70">
          {submitting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-night-900 border-t-transparent" />}
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
