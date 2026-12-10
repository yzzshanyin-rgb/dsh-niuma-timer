export function pad2(n) { return n < 10 ? '0' + n : '' + n }
export function dateKey(d) {
  return String(d.getFullYear()).padStart(4, '0') + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}
export function validDateKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key.slice(0, 4) === '0000') { return false }
  var date = new Date(key + 'T00:00:00.000Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key
}

export function parseLocalDate(key) {
  if (typeof key !== 'string' || !validDateKey(key)) return null
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(0)
  date.setFullYear(year, month - 1, day)
  date.setHours(12, 0, 0, 0)
  return date
}

function civilDate(key) {
  const [year, month, day] = key.split('-').map(Number)
  const utc = new Date(0)
  utc.setUTCFullYear(year, month - 1, day)
  return utc
}

export function addDays(key, count) {
  const date = civilDate(key)
  date.setUTCDate(date.getUTCDate() + count)
  return String(date.getUTCFullYear()).padStart(4,'0') + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate())
}

// Compare civil day numbers without counting the hours in a local day.
export function civilDaysBetween(first, last) {
  return (civilDate(last) - civilDate(first)) / 86400000
}

export function isoWeekday(key) {
  return civilDate(key).getUTCDay() || 7
}
