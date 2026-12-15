import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Confetti, Sparkle, Stars } from '../components/Celebration'
import { QrCode } from '../components/QrCode'
import { EVENT } from '../config'
import { api, checkInUrl, type Arrival, type LiveFeed } from '../lib/api'

const POLL_MS = 2000

const arrivalKey = (a: Arrival) => `${a.id}@${a.checked_in_at}`

type Stage = { current: { arrival: Arrival; seconds: number } | null; queue: Arrival[] }

// Put the next waiting guest on stage. Display time is fixed at that moment:
// shorter when more people are waiting, so a long line doesn't fall behind.
function nextOnStage(queue: Arrival[]): Stage {
  if (queue.length === 0) return { current: null, queue: [] }
  const seconds = Math.max(3, EVENT.welcomeSeconds - (queue.length - 1))
  return { current: { arrival: queue[0], seconds }, queue: queue.slice(1) }
}

// Big screen. Polls the database every 2 s; each new arrival gets a full-screen
// welcome. If several people check in at once they are queued and shown in turn
// (faster when the line is long).
export function LivePage() {
  const [feed, setFeed] = useState<LiveFeed | null>(null)
  const [offline, setOffline] = useState(false)
  const [stage, setStage] = useState<Stage>({ current: null, queue: [] })
  const seen = useRef<Set<string> | null>(null)

  // --- polling ---------------------------------------------------------
  useEffect(() => {
    let cancelled = false
    let timer: number | undefined

    async function tick() {
      try {
        const data = await api.liveFeed(40)
        if (cancelled) return
        setOffline(false)
        setFeed(data)
        if (seen.current === null) {
          // first load: people who arrived before the screen opened are not replayed
          seen.current = new Set(data.recent.map(arrivalKey))
        } else {
          const fresh = data.recent.filter((a) => !seen.current!.has(arrivalKey(a))).reverse() // oldest first
          if (fresh.length) {
            fresh.forEach((a) => seen.current!.add(arrivalKey(a)))
            setStage((s) => (s.current ? { ...s, queue: [...s.queue, ...fresh] } : nextOnStage([...s.queue, ...fresh])))
          }
        }
      } catch {
        if (!cancelled) setOffline(true)
      } finally {
        if (!cancelled) timer = window.setTimeout(tick, POLL_MS)
      }
    }
    void tick()
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [])

  // --- show queued arrivals one at a time ----------------------------------
  const { current, queue } = stage
  const waiting = queue.length

  useEffect(() => {
    if (!current) return
    const t = window.setTimeout(() => setStage((s) => nextOnStage(s.queue)), current.seconds * 1000)
    return () => window.clearTimeout(t)
  }, [current])

  // --- fullscreen + hide the mouse after a while ---------------------------
  const [idleMouse, setIdleMouse] = useState(false)
  useEffect(() => {
    let t: number | undefined
    const wake = () => {
      setIdleMouse(false)
      window.clearTimeout(t)
      t = window.setTimeout(() => setIdleMouse(true), 3000)
    }
    wake()
    window.addEventListener('mousemove', wake)
    return () => { window.removeEventListener('mousemove', wake); window.clearTimeout(t) }
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.()
  }, [])

  const recent = feed?.recent.slice(0, 12) ?? []

  return (
    <main className={`gala-bg relative flex h-dvh flex-col overflow-hidden select-none ${idleMouse ? 'cursor-none' : ''}`}>
      <Stars count={60} />

      {/* top bar */}
      <header className="relative z-10 flex items-start justify-between bg-gradient-to-b from-night-950/85 via-night-950/50 to-transparent px-[3vw] pt-[2.5vh] pb-[4vh]">
        <div>
          <p className="flex items-center gap-2 text-[clamp(0.7rem,1vw,1.1rem)] font-semibold tracking-[0.3em] text-gold-400 uppercase">
            <Sparkle className="h-[0.9em] w-[0.9em]" /> {EVENT.name}
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-[clamp(1.5rem,3vw,3.5rem)] leading-none font-semibold tabular-nums">
            <span className="gold-text">{feed?.arrived ?? '–'}</span>
            <span className="text-cream-faint"> / {feed?.total ?? '–'}</span>
          </p>
          <p className="mt-1 text-[clamp(0.65rem,0.9vw,1rem)] tracking-[0.2em] text-cream-soft uppercase">guests have arrived</p>
        </div>
      </header>

      {/* stage */}
      <section className="relative z-10 flex flex-1 items-center justify-center px-[5vw]">
        {current ? (
          <WelcomeCard key={arrivalKey(current.arrival)} arrival={current.arrival} seconds={current.seconds} waiting={waiting} />
        ) : (
          <Idle />
        )}
      </section>

      {/* recent arrivals ticker */}
      <footer className="relative z-10 border-t border-white/10 bg-night-950/40 px-[3vw] py-[1.6vh] backdrop-blur">
        <div className="flex items-center gap-[2vw] overflow-hidden whitespace-nowrap">
          <span className="shrink-0 text-[clamp(0.65rem,0.9vw,1rem)] font-semibold tracking-[0.25em] text-gold-400 uppercase">Just arrived</span>
          {recent.length === 0 && <span className="text-cream-faint">Be the first to check in!</span>}
          {recent.map((a) => (
            <span key={arrivalKey(a)} className="shrink-0 text-[clamp(0.85rem,1.2vw,1.4rem)]">
              <span className="font-semibold text-cream">{a.name}</span>
              <span className="text-cream-faint"> · {a.department}</span>
            </span>
          ))}
        </div>
      </footer>

      {/* controls (fade away with the mouse) */}
      <div className={`no-print absolute right-4 bottom-20 z-20 flex gap-2 transition-opacity ${idleMouse ? 'opacity-0' : 'opacity-100'}`}>
        <Link to="/admin" className="rounded-lg bg-white/10 px-3 py-2 text-sm text-cream hover:bg-white/20">Admin</Link>
        <button onClick={toggleFullscreen} className="rounded-lg bg-white/10 px-3 py-2 text-sm text-cream hover:bg-white/20">
          Full screen
        </button>
      </div>

      {offline && (
        <div className="absolute bottom-20 left-4 z-20 rounded-lg bg-rose-400/20 px-3 py-2 text-sm text-rose-400" role="status">
          Reconnecting…
        </div>
      )}
    </main>
  )
}

function WelcomeCard({ arrival, seconds, waiting }: { arrival: Arrival; seconds: number; waiting: number }) {
  // shrink very long names so they still fit on one or two lines
  // (all caps Montserrat is wide, so these are a little smaller than you'd think)
  const size = arrival.name.length > 28 ? 'text-[clamp(2.2rem,5vw,6rem)]'
    : arrival.name.length > 18 ? 'text-[clamp(2.6rem,6.5vw,8rem)]'
    : 'text-[clamp(3rem,8vw,10rem)]'

  return (
    <>
      <Confetti seed={arrival.id} />
      <div className="relative w-full animate-welcome text-center">
        <p className="text-[clamp(1.5rem,3.2vw,4rem)] font-medium tracking-[0.2em] text-cream uppercase">Welcome</p>
        <h1 className={`gold-text poster-title mt-[1vh] animate-shimmer leading-[1.05] [text-wrap:balance] ${size}`}>
          {arrival.name}
        </h1>
        <p className="mt-[4vh] inline-flex items-center gap-3 rounded-full border border-gold-400/50 bg-night-950/40 px-[2.2vw] py-[1.2vh] text-[clamp(1.1rem,2.2vw,2.6rem)] font-semibold tracking-wide text-gold-300">
          <Sparkle className="h-[0.7em] w-[0.7em]" />
          {arrival.department}
          <Sparkle className="h-[0.7em] w-[0.7em]" />
        </p>
        {waiting > 0 && (
          <p className="mt-[3vh] text-[clamp(0.8rem,1.1vw,1.2rem)] text-cream-faint">+{waiting} more arriving…</p>
        )}
        <div className="mx-auto mt-[4vh] h-[3px] w-[18vw] origin-left overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-full origin-left animate-progress bg-gold-400" style={{ animationDuration: `${seconds}s` }} />
        </div>
      </div>
    </>
  )
}

function Idle() {
  return (
    // laid out like the poster: everything centred in the empty middle of the artwork
    <div className="flex w-full max-w-[52vw] animate-rise flex-col items-center text-center">
      <h1 className="gold-text poster-title animate-shimmer text-[clamp(2.2rem,min(4.6vw,8vh),6rem)] leading-[1.08]">
        {EVENT.name}
      </h1>
      <p className="mt-[2.5vh] text-[clamp(1rem,min(1.8vw,3.2vh),2.2rem)] leading-snug font-medium text-cream">
        {EVENT.date}<br />{EVENT.venue}
      </p>
      <div className="mt-[3.5vh] rounded-[1.4vw] bg-white p-[1vw] shadow-glow">
        <QrCode value={checkInUrl()} className="h-[min(26vh,20vw)] w-[min(26vh,20vw)]" />
      </div>
      <p className="mt-[2vh] text-[clamp(0.9rem,min(1.3vw,2.3vh),1.7rem)] text-cream-soft">
        Scan to check in, then watch for your name ✨
      </p>
    </div>
  )
}
