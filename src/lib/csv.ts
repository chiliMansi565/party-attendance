import type { ImportRow } from './api'

// Parses CSV (comma / semicolon) or text pasted from Excel / Google Sheets (tabs).
// Quoted fields ("Dela Cruz, Juan") are supported.
export function parseTable(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = firstLine.includes('\t') ? '\t'
    : count(firstLine, ';') > count(firstLine, ',') ? ';' : ','

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"' && field === '') quoted = true
    else if (ch === delimiter) { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += ch
  }
  row.push(field)
  rows.push(row)
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

function count(s: string, ch: string) {
  return s.split(ch).length - 1
}

export type ParsedImport = { rows: ImportRow[]; problems: string[]; hasHeader: boolean }

// Finds the name + department columns. Accepts a header row such as
// "Name, Department" or "First Name, Last Name, Dept"; without a header,
// column 1 = name and column 2 = department.
export function toImportRows(table: string[][]): ParsedImport {
  const problems: string[] = []
  if (table.length === 0) return { rows: [], problems: ['The file is empty.'], hasHeader: false }

  const header = table[0].map((h) => h.trim().toLowerCase())
  const find = (...patterns: RegExp[]) => header.findIndex((h) => patterns.some((p) => p.test(h)))
  const dept = find(/^dep/, /department/, /^dept/, /team/, /division/, /unit/)
  const first = find(/^first/, /given/)
  const last = find(/^last/, /surname/, /family/)
  const full = find(/^(full\s*)?name$/, /employee/, /^name/)
  const hasHeader = dept !== -1 && (full !== -1 || (first !== -1 && last !== -1))

  const body = hasHeader ? table.slice(1) : table
  const rows: ImportRow[] = []
  body.forEach((cells, index) => {
    const line = index + (hasHeader ? 2 : 1)
    const get = (i: number) => (i >= 0 ? (cells[i] ?? '').trim() : '')
    let name: string
    let department: string
    if (hasHeader) {
      name = full !== -1 && !(first !== -1 && last !== -1)
        ? get(full)
        : `${get(first)} ${get(last)}`.trim()
      department = get(dept)
    } else {
      if (cells.length < 2) {
        problems.push(`Line ${line}: needs a name and a department.`)
        return
      }
      name = get(0)
      department = get(1)
    }
    if (!name || !department) {
      problems.push(`Line ${line}: ${!name ? 'name' : 'department'} is empty.`)
      return
    }
    // "Dela Cruz, Juan" -> "Juan Dela Cruz" so the big screen reads naturally
    const lastFirst = name.match(/^([^,]+),\s*([^,]+)$/)
    // (but leave "Juan Dela Cruz, Jr." alone)
    if (lastFirst && !/^(jr|sr|[ivx]+)\.?$/i.test(lastFirst[2].trim())) name = `${lastFirst[2]} ${lastFirst[1]}`
    rows.push({ name: name.replace(/\s+/g, ' '), department: department.replace(/\s+/g, ' ') })
  })
  if (!hasHeader && table[0].length >= 2 && /name/i.test(table[0][0])) {
    problems.unshift('The first row looks like a header but no department column was found. Name it "Department".')
  }
  return { rows, problems, hasHeader }
}

export function toCsv(rows: (string | number | null)[][]): string {
  return rows
    .map((r) => r.map((v) => {
      const s = v == null ? '' : String(v)
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }).join(','))
    .join('\r\n')
}

export function downloadFile(filename: string, content: string, type = 'text/csv;charset=utf-8') {
  const blob = new Blob(['\uFEFF', content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
