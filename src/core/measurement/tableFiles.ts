import writeXlsxFile from 'write-excel-file/node'
import { writeFileAtomic } from '../project/writeFileAtomic'
import type { Cell, Column, Table } from './tables'

// Tables as files: CSV the way Python's csv module writes if-analysis'
// measurements.csv, and a workbook the way the quantification notebook's
// write_excel does (one sheet per table, frozen header, widths from content).

export function toCsv(table: Table): string {
  const lines = [table.columns.map((column) => csvField(column.name))]
  for (const row of table.rows) lines.push(row.map((cell, at) => csvField(formatCell(cell, table.columns[at]))))
  // csv.writer ends every row with \r\n.
  return lines.map((line) => `${line.join(',')}\r\n`).join('')
}

export async function writeCsv(file: string, table: Table): Promise<void> {
  await writeFileAtomic(file, toCsv(table))
}

/** Notebook: width = longest value + 2, kept within 12-24 characters. */
const MIN_WIDTH = 12
const MAX_WIDTH = 24

export async function writeWorkbook(file: string, tables: readonly Table[]): Promise<void> {
  await writeXlsxFile(
    tables.map((table) => ({
      sheet: table.name,
      stickyRowsCount: 1,
      columns: table.columns.map((column, at) => ({
        width: Math.max(
          MIN_WIDTH,
          Math.min(MAX_WIDTH, Math.max(column.name.length, ...table.rows.map((row) => formatCell(row[at], column).length)) + 2),
        ),
      })),
      data: [
        table.columns.map((column) => ({ value: column.name, fontWeight: 'bold' as const })),
        ...table.rows.map((row) => row.map((cell) => (cell === null ? null : { value: cell }))),
      ],
    })),
  ).toFile(file)
}

/** A cell as Python prints it: integers bare, other numbers as float repr. */
export function formatCell(cell: Cell, column: Column): string {
  if (cell === null) return ''
  if (typeof cell === 'string') return cell
  return column.kind === 'real' ? pythonFloat(cell) : String(cell)
}

/**
 * Python's float repr: shortest round-trip digits, like JavaScript, but
 * whole numbers keep ".0" and the exponent form starts below 1e-4 and at
 * 1e16 ("1e-05", "1e+16").
 */
export function pythonFloat(value: number): string {
  if (Number.isNaN(value)) return 'nan'
  if (!Number.isFinite(value)) return value > 0 ? 'inf' : '-inf'
  const magnitude = Math.abs(value)
  if (magnitude !== 0 && (magnitude < 1e-4 || magnitude >= 1e16)) {
    const [digits, exponent] = value.toExponential().split('e')
    const power = Number(exponent)
    return `${digits}e${power < 0 ? '-' : '+'}${String(Math.abs(power)).padStart(2, '0')}`
  }
  const text = String(value)
  return Number.isInteger(value) ? `${text}.0` : text
}

/** csv.writer's minimal quoting. */
function csvField(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
