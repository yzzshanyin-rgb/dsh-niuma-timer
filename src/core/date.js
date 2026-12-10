export function pad2(n) { return n < 10 ? '0' + n : '' + n }
export function dateKey(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}
export function validDateKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key.slice(0, 4) === '0000') { return false }
  var date = new Date(key + 'T00:00:00.000Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key
}
