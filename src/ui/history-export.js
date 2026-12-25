const FORMULA_PREFIX = /^[=+\-@\t\r]/

export function csvCell(value, literal = false) {
  let text = value == null ? '' : String(value)
  if (!literal && FORMULA_PREFIX.test(text)) text = "'" + text
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}

function formatMinutes(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0'
  return seconds % 60 === 0 ? String(seconds / 60) : Math.max(0.01, seconds / 60).toFixed(2)
}

function rowStatusKey(row) {
  if (row.state === 'draft') return 'rowDraft'
  if (row.state === 'finalized') return row.finalizationReason === 'manualKeep' ? 'rowManual' : 'rowArchived'
  return 'hisMissing'
}

export function buildHistoryCsv(monthData, { hideMoney = false, checking = false, T } = {}) {
  const redact = Boolean(hideMoney || checking || !monthData?.moneyAllowed)
  const headers = [
    T('csvDate'), T('csvStatus'), T('csvDayType'), T('csvPlannedMin'),
    T('csvEstimate'), T('csvOvertimeCount'), T('csvOvertimeMin'),
  ]
  const lines = [headers.map(label => csvCell(label)).join(',')]
  const rows = Array.isArray(monthData?.rows) ? monthData.rows : []
  for (const row of rows) {
    if (!row.state && !row.overtimeCount) continue
    const dayType = !row.state ? '' : row.dayType === 'rest' ? T('calRest') : T('calWork')
    const plannedMin = !row.state ? '' : row.dayType === 'rest' ? '0' : formatMinutes(row.plannedSeconds)
    let estimate = ''
    let estimateLiteral = true
    if (row.state) {
      if (redact) {
        estimate = T('hisHidden')
        estimateLiteral = false
      } else if (Number.isSafeInteger(row.estimatedIncomeMinor)) {
        estimate = (row.estimatedIncomeMinor / 100).toFixed(2)
      }
    }
    const overtimeCount = String(row.overtimeCount || 0)
    const overtimeMin = row.overtimeCount ? formatMinutes(row.overtimeSeconds) : '0'
    lines.push([
      csvCell(row.date, true),
      csvCell(T(rowStatusKey(row)), false),
      csvCell(dayType, false),
      csvCell(plannedMin, true),
      csvCell(estimate, estimateLiteral),
      csvCell(overtimeCount, true),
      csvCell(overtimeMin, true),
    ].join(','))
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
