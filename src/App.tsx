import { createHashRouter, Link } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAdmin } from './auth/RequireAdmin'
import { AdminPage } from './pages/AdminPage'
import { CheckInPage } from './pages/CheckInPage'
import { LivePage } from './pages/LivePage'
import { LoginPage } from './pages/LoginPage'
import { QrPage } from './pages/QrPage'

// Hash URLs (#/admin) so GitHub Pages never returns 404 on refresh.
//   #/        guest check-in form (the QR code points here)
//   #/live    big screen
//   #/admin   upload list, see who's here
//   #/qr      printable QR poster
const router = createHashRouter([
  { index: true, element: <CheckInPage /> },
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAdmin />,
    children: [
      { path: '/admin', element: <AdminPage /> },
      { path: '/live', element: <LivePage /> },
      { path: '/qr', element: <QrPage /> },
    ],
  },
  { path: '*', element: <NotFound /> },
])

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  )
}

function NotFound() {
  return (
    <main className="gala-bg grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <p className="gold-text font-display text-6xl font-semibold">404</p>
        <p className="mt-2 text-cream-soft">This page doesn't exist.</p>
        <Link to="/" className="mt-6 inline-block font-semibold text-gold-400 underline underline-offset-4">
          Go to check-in
        </Link>
      </div>
    </main>
  )
}
