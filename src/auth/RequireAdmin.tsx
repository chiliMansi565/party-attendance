import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { Splash } from '../components/Splash'
import { api } from '../lib/api'
import { supabase } from '../lib/supabase'
import { useAuth } from './authContext'

// Route guard for the admin page, big screen and QR poster.
// UX only: the database refuses non-admins on every call anyway.
export function RequireAdmin() {
  const { session, loading } = useAuth()
  const location = useLocation()
  const userId = session?.user.id
  const [admin, setAdmin] = useState<{ userId: string; ok: boolean } | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    api.isAdmin()
      .then((ok) => { if (!cancelled) setAdmin({ userId, ok }) })
      .catch(() => { if (!cancelled) setAdmin({ userId, ok: false }) })
    return () => { cancelled = true }
  }, [userId])

  if (loading) return <Splash light />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!admin || admin.userId !== userId) return <Splash light label="Checking access…" />
  if (!admin.ok) {
    return (
      <main className="theme-light grid min-h-dvh place-items-center bg-paper px-6 text-center text-ink">
        <div className="max-w-sm">
          <p className="font-display text-3xl font-semibold">Not an admin</p>
          <p className="mt-2 text-ink-soft">
            {session.user.email} is signed in but is not on the admin list. Add it in Supabase (see README → Admin account).
          </p>
          <button onClick={() => supabase.auth.signOut()} className="mt-6 rounded-xl bg-ink px-5 py-3 font-semibold text-cream">
            Sign out
          </button>
        </div>
      </main>
    )
  }
  return <Outlet />
}
