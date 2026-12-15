import { supabase } from './supabase'

// Every database call goes through a function (RPC). Guests can only call
// list_departments + check_in; the rest require the admin account.

export type Department = { id: number; name: string }

export type CheckInResult =
  | { status: 'checked_in'; name: string; department: string }
  | { status: 'already'; name: string; department: string; checked_in_at: string }
  | { status: 'wrong_department'; department_id: number; department: string }
  | { status: 'not_found'; suggestions: string[] }
  | { status: 'invalid' }

export type Employee = {
  id: number
  full_name: string
  department_id: number
  department: string
  checked_in_at: string | null
}

export type Arrival = { id: number; name: string; department: string; checked_in_at: string }
export type LiveFeed = { total: number; arrived: number; recent: Arrival[] }
export type ImportRow = { name: string; department: string }
export type ImportResult = { added: number; duplicates: number; invalid: number }

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export const api = {
  listDepartments: () => rpc<Department[]>('list_departments'),
  checkIn: (name: string, departmentId: number) =>
    rpc<CheckInResult>('check_in', { p_name: name, p_department_id: departmentId }),

  isAdmin: () => rpc<boolean>('admin_whoami'),
  importRows: (rows: ImportRow[], replace: boolean) =>
    rpc<ImportResult>('admin_import', { p_rows: rows, p_replace: replace }),
  listEmployees: () => rpc<Employee[]>('admin_list_employees'),
  setCheckedIn: (id: number, checkedIn: boolean) =>
    rpc<null>('admin_set_checked_in', { p_id: id, p_checked_in: checkedIn }),
  deleteEmployee: (id: number) => rpc<null>('admin_delete_employee', { p_id: id }),
  resetCheckIns: () => rpc<number>('admin_reset_checkins'),
  liveFeed: (limit = 40) => rpc<LiveFeed>('live_feed', { p_limit: limit }),
}

/** The URL the QR code points to: this site's check-in form. */
export function checkInUrl(): string {
  return `${window.location.origin}${window.location.pathname}#/`
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}
