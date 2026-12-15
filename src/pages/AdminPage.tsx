import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { EVENT } from '../config'
import { api, formatTime, type Employee, type ImportResult } from '../lib/api'
import { downloadFile, parseTable, toCsv, toImportRows } from '../lib/csv'
import { toFriendlyError } from '../lib/errors'
import { supabase } from '../lib/supabase'

const REFRESH_MS = 10_000

export function AdminPage() {
  const [employees, setEmployees] = useState<Employee[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setEmployees(await api.listEmployees())
      setError(null)
    } catch (e) {
      setError(toFriendlyError(e))
    }
  }, [])

  useEffect(() => {
    void load()
    const t = window.setInterval(() => { if (!document.hidden) void load() }, REFRESH_MS)
    return () => window.clearInterval(t)
  }, [load])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 3500)
    return () => window.clearTimeout(t)
  }, [toast])

  const stats = useMemo(() => {
    const list = employees ?? []
    const byDept = new Map<string, { total: number; arrived: number }>()
    for (const e of list) {
      const s = byDept.get(e.department) ?? { total: 0, arrived: 0 }
      s.total++
      if (e.checked_in_at) s.arrived++
      byDept.set(e.department, s)
    }
    return {
      total: list.length,
      arrived: list.filter((e) => e.checked_in_at).length,
      departments: [...byDept.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    }
  }, [employees])

  const pct = stats.total ? Math.round((stats.arrived / stats.total) * 100) : 0

  return (
    <main className="theme-light min-h-dvh bg-paper text-ink">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-gold-600 uppercase">Admin</p>
            <h1 className="font-display text-2xl font-semibold">{EVENT.name}</h1>
          </div>
          <nav className="flex flex-wrap gap-2">
            <a href="#/live" target="_blank" rel="noreferrer" className={btn('dark')}>Open big screen ↗</a>
            <Link to="/qr" className={btn('outline')}>QR poster</Link>
            <a href="#/" target="_blank" rel="noreferrer" className={btn('outline')}>Guest form ↗</a>
            <button onClick={() => supabase.auth.signOut()} className={btn('ghost')}>Sign out</button>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-5 py-6">
        {error && <Banner tone="danger">{error}</Banner>}

        {/* stats */}
        <section className="grid gap-4 sm:grid-cols-3">
          <Stat label="Arrived" value={`${stats.arrived}`} sub={`of ${stats.total} guests`} />
          <Stat label="Attendance" value={`${pct}%`} sub={<Progress value={pct} />} />
          <Stat label="Still expected" value={`${stats.total - stats.arrived}`} sub={`${stats.departments.length} departments`} />
        </section>

        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <GuestList employees={employees} onChanged={load} onToast={setToast} />
          <div className="space-y-6">
            <ImportCard hasGuests={stats.total > 0} onDone={(r) => { setToast(importMessage(r)); void load() }} />
            <WalkInCard departments={stats.departments.map(([d]) => d)} onDone={(msg) => { setToast(msg); void load() }} />
            <Card title="By department">
              {stats.departments.length === 0 ? (
                <p className="text-sm text-ink-faint">Upload the guest list to see departments.</p>
              ) : (
                <ul className="space-y-2.5">
                  {stats.departments.map(([name, s]) => (
                    <li key={name}>
                      <div className="flex justify-between text-sm"><span className="font-medium">{name}</span><span className="tabular-nums text-ink-soft">{s.arrived}/{s.total}</span></div>
                      <Progress value={s.total ? (s.arrived / s.total) * 100 : 0} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <ToolsCard employees={employees ?? []} onDone={(msg) => { setToast(msg); void load() }} />
          </div>
        </div>
      </div>

      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 animate-rise rounded-xl bg-ink px-4 py-3 text-sm font-medium text-cream shadow-card">
          {toast}
        </div>
      )}
    </main>
  )
}

function importMessage(r: ImportResult) {
  const parts = [`${r.added} added`]
  if (r.duplicates) parts.push(`${r.duplicates} already on the list`)
  if (r.invalid) parts.push(`${r.invalid} invalid`)
  return `Upload done: ${parts.join(', ')}.`
}

// ---------------------------------------------------------------------------
function GuestList({ employees, onChanged, onToast }: {
  employees: Employee[] | null
  onChanged: () => Promise<void>
  onToast: (m: string) => void
}) {
  const [query, setQuery] = useState('')
  const [dept, setDept] = useState('')
  const [status, setStatus] = useState<'all' | 'arrived' | 'waiting'>('all')
  const [busyId, setBusyId] = useState<number | null>(null)

  const departments = useMemo(() => [...new Set((employees ?? []).map((e) => e.department))].sort(), [employees])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    return (employees ?? []).filter((e) =>
      (!dept || e.department === dept)
      && (status === 'all' || (status === 'arrived') === Boolean(e.checked_in_at))
      && (!q || e.full_name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)))
  }, [employees, query, dept, status])

  async function act(e: Employee, fn: () => Promise<unknown>, message: string) {
    setBusyId(e.id)
    try {
      await fn()
      onToast(message)
      await onChanged()
    } catch (err) {
      onToast(toFriendlyError(err))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Card title={`Guest list${employees ? ` (${filtered.length})` : ''}`}>
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input type="search" placeholder="Search name…" value={query} onChange={(e) => setQuery(e.target.value)} className={field} />
        <select value={dept} onChange={(e) => setDept(e.target.value)} className={field} aria-label="Department filter">
          <option value="">All departments</option>
          {departments.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={field} aria-label="Status filter">
          <option value="all">Everyone</option>
          <option value="arrived">Arrived</option>
          <option value="waiting">Not yet</option>
        </select>
      </div>

      {employees === null ? (
        <p className="py-10 text-center text-ink-faint">Loading…</p>
      ) : employees.length === 0 ? (
        <p className="py-10 text-center text-ink-faint">No guests yet. Upload your list on the right.</p>
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-ink-faint">Nobody matches these filters.</p>
      ) : (
        <div className="-mx-5 max-h-[70vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-left text-xs tracking-wide text-ink-faint uppercase">
              <tr>
                <th className="px-5 py-2 font-semibold">Name</th>
                <th className="px-2 py-2 font-semibold">Department</th>
                <th className="px-2 py-2 font-semibold">Status</th>
                <th className="px-5 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id} className="border-t border-line/70">
                  <td className="px-5 py-2.5 font-medium">{e.full_name}</td>
                  <td className="px-2 py-2.5 text-ink-soft">{e.department}</td>
                  <td className="px-2 py-2.5">
                    {e.checked_in_at
                      ? <span className="rounded-full bg-moss-50 px-2 py-0.5 text-xs font-semibold text-moss-600">Arrived {formatTime(e.checked_in_at)}</span>
                      : <span className="text-xs text-ink-faint">Not yet</span>}
                  </td>
                  <td className="px-5 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      <button
                        disabled={busyId === e.id}
                        onClick={() => act(e, () => api.setCheckedIn(e.id, !e.checked_in_at),
                          e.checked_in_at ? `Undid check-in for ${e.full_name}.` : `${e.full_name} checked in.`)}
                        className={`${btn(e.checked_in_at ? 'outline' : 'dark')} h-8 px-3 text-xs`}
                      >
                        {e.checked_in_at ? 'Undo' : 'Check in'}
                      </button>
                      <button
                        disabled={busyId === e.id}
                        onClick={() => {
                          if (confirm(`Remove ${e.full_name} from the guest list?`)) {
                            void act(e, () => api.deleteEmployee(e.id), `${e.full_name} removed.`)
                          }
                        }}
                        className={`${btn('ghost')} h-8 px-2 text-xs text-danger-600`}
                        aria-label={`Remove ${e.full_name}`}
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
function ImportCard({ hasGuests, onDone }: { hasGuests: boolean; onDone: (r: ImportResult) => void }) {
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [replace, setReplace] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const parsed = useMemo(() => (text.trim() ? toImportRows(parseTable(text)) : null), [text])
  const deptCount = parsed ? new Set(parsed.rows.map((r) => r.department.toLowerCase())).size : 0

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (/\.xlsx?$/i.test(file.name)) {
      setError('Excel files: open the file, select the Name and Department columns, copy, and paste them in the box. Or save it as CSV.')
      return
    }
    setError(null)
    setFileName(file.name)
    setText(await file.text())
  }

  async function upload() {
    if (!parsed || parsed.rows.length === 0) return
    if (replace && !confirm('Replace the whole guest list? Everyone currently on the list, and every check-in, will be deleted.')) return
    setBusy(true)
    setError(null)
    try {
      const r = await api.importRows(parsed.rows, replace)
      setText('')
      setFileName(null)
      setReplace(false)
      onDone(r)
    } catch (e) {
      setError(toFriendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Upload guest list">
      <p className="text-sm text-ink-soft">
        Two columns: <strong>Name</strong> and <strong>Department</strong>. Paste from Excel / Google Sheets, or choose a CSV file.
      </p>
      <textarea
        value={text}
        onChange={(e) => { setText(e.target.value); setFileName(null) }}
        rows={6}
        placeholder={'Name\tDepartment\nJuan Dela Cruz\tFinance\nMaria Santos\tHR'}
        className={`${field} mt-3 h-auto py-2 font-mono text-xs`}
        aria-label="Paste guest list"
      />
      <div className="mt-2 flex items-center justify-between gap-2 text-sm">
        <label className="cursor-pointer font-semibold text-gold-600 underline underline-offset-4">
          Choose CSV file…
          <input type="file" accept=".csv,.txt,.tsv,.xlsx,.xls,text/csv" onChange={onFile} className="sr-only" />
        </label>
        <button
          type="button"
          onClick={() => downloadFile('guest-list-template.csv', toCsv([['Name', 'Department'], ['Juan Dela Cruz', 'Finance'], ['Maria Santos', 'HR']]))}
          className="text-xs text-ink-faint underline underline-offset-4"
        >
          Download template
        </button>
      </div>
      {fileName && <p className="mt-1 text-xs text-ink-faint">Loaded {fileName}</p>}

      {parsed && (
        <div className="mt-4 rounded-xl bg-paper p-3 text-sm">
          <p><strong>{parsed.rows.length}</strong> guests in <strong>{deptCount}</strong> departments{parsed.hasHeader ? ' (header row detected)' : ''}.</p>
          {parsed.rows.slice(0, 3).map((r, i) => (
            <p key={i} className="truncate text-xs text-ink-soft">{r.name} · {r.department}</p>
          ))}
          {parsed.problems.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs text-danger-600">
              {parsed.problems.slice(0, 4).map((p) => <li key={p}>{p}</li>)}
              {parsed.problems.length > 4 && <li>…and {parsed.problems.length - 4} more skipped lines</li>}
            </ul>
          )}
        </div>
      )}

      {hasGuests && (
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="mt-0.5 h-4 w-4 accent-danger-600" />
          <span>Replace the whole list <span className="text-ink-faint">(otherwise new names are added; existing ones are skipped)</span></span>
        </label>
      )}

      {error && <div className="mt-3"><Banner tone="danger">{error}</Banner></div>}

      <button
        onClick={upload}
        disabled={busy || !parsed || parsed.rows.length === 0}
        className={`${btn(replace ? 'danger' : 'dark')} mt-4 w-full`}
      >
        {busy ? 'Uploading…' : replace ? 'Replace list' : `Upload${parsed?.rows.length ? ` ${parsed.rows.length} guests` : ''}`}
      </button>
    </Card>
  )
}

// ---------------------------------------------------------------------------
function WalkInCard({ departments, onDone }: { departments: string[]; onDone: (m: string) => void }) {
  const [name, setName] = useState('')
  const [dept, setDept] = useState('')
  const [checkIn, setCheckIn] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || !dept.trim()) { setError('Enter a name and a department.'); return }
    setBusy(true)
    setError(null)
    try {
      const r = await api.importRows([{ name: name.trim(), department: dept.trim() }], false)
      if (r.added === 0) {
        setError(r.duplicates ? 'This person is already on the list. Use the guest list to check them in.' : 'Invalid name or department.')
        return
      }
      if (checkIn) {
        const deptList = await api.listDepartments()
        const d = deptList.find((x) => x.name.toLowerCase() === dept.trim().toLowerCase())
        if (d) await api.checkIn(name.trim(), d.id)
      }
      onDone(checkIn ? `${name.trim()} added and checked in.` : `${name.trim()} added.`)
      setName('')
    } catch (err) {
      setError(toFriendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Add a walk-in guest">
      <form onSubmit={submit} className="space-y-2.5">
        <input placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} className={field} aria-label="Full name" maxLength={120} />
        <input placeholder="Department" list="dept-options" value={dept} onChange={(e) => setDept(e.target.value)} className={field} aria-label="Department" maxLength={80} />
        <datalist id="dept-options">{departments.map((d) => <option key={d} value={d} />)}</datalist>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={checkIn} onChange={(e) => setCheckIn(e.target.checked)} className="h-4 w-4 accent-ink" />
          Check them in now (shows on the big screen)
        </label>
        {error && <Banner tone="danger">{error}</Banner>}
        <button type="submit" disabled={busy} className={`${btn('dark')} w-full`}>{busy ? 'Adding…' : 'Add guest'}</button>
      </form>
    </Card>
  )
}

// ---------------------------------------------------------------------------
function ToolsCard({ employees, onDone }: { employees: Employee[]; onDone: (m: string) => void }) {
  const [busy, setBusy] = useState(false)

  function exportCsv() {
    const rows = [['Name', 'Department', 'Status', 'Checked in at']]
    for (const e of employees) {
      rows.push([e.full_name, e.department, e.checked_in_at ? 'Arrived' : 'Not yet',
        e.checked_in_at ? new Date(e.checked_in_at).toLocaleString() : ''])
    }
    downloadFile(`attendance-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows))
  }

  async function reset() {
    if (!confirm('Clear ALL check-ins? The guest list stays, but everyone goes back to "Not yet". Use this after a test run.')) return
    setBusy(true)
    try {
      const n = await api.resetCheckIns()
      onDone(`Cleared ${n} check-ins.`)
    } catch (e) {
      onDone(toFriendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Tools">
      <div className="space-y-2">
        <button onClick={exportCsv} disabled={employees.length === 0} className={`${btn('outline')} w-full`}>Export attendance (CSV)</button>
        <button onClick={reset} disabled={busy} className={`${btn('ghost')} w-full text-danger-600`}>Clear all check-ins…</button>
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------------------
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-5 shadow-card">
      <h2 className="mb-3 font-display text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-5 shadow-card">
      <p className="text-xs font-semibold tracking-[0.15em] text-ink-faint uppercase">{label}</p>
      <p className="mt-1 font-display text-4xl font-semibold tabular-nums">{value}</p>
      <div className="mt-1 text-sm text-ink-soft">{sub}</div>
    </div>
  )
}

function Progress({ value }: { value: number }) {
  return (
    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full bg-gold-500 transition-[width] duration-500" style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  )
}

function Banner({ tone, children }: { tone: 'danger'; children: ReactNode }) {
  return <div role="alert" className={`rounded-xl p-3 text-sm ${tone === 'danger' ? 'bg-danger-50 text-danger-600' : ''}`}>{children}</div>
}

const field = 'h-10 w-full rounded-lg border border-line bg-paper/60 px-3 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-gold-500 focus:bg-card focus:ring-4 focus:ring-gold-400/20'

function btn(kind: 'dark' | 'outline' | 'ghost' | 'danger') {
  const base = 'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50'
  switch (kind) {
    case 'dark': return `${base} bg-ink text-cream hover:bg-night-700`
    case 'outline': return `${base} border border-line bg-card text-ink hover:bg-paper`
    case 'ghost': return `${base} text-ink-soft hover:bg-paper`
    case 'danger': return `${base} bg-danger-600 text-white hover:brightness-110`
  }
}
