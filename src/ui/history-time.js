function timeFormat(zone) {
  const options = {
    timeZone:zone || 'UTC', calendar:'iso8601', numberingSystem:'latn', hourCycle:'h23',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit',
  }
  try {
    return new Intl.DateTimeFormat('en-CA',options)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return new Intl.DateTimeFormat('en-CA',{ ...options,timeZone:'UTC' })
  }
}

export function historyZone(zone) {
  return timeFormat(zone).resolvedOptions().timeZone
}

function localParts(at, zone) {
  const parts = timeFormat(zone).formatToParts(new Date(at))
  const fields = Object.fromEntries(parts.map(part => [part.type,part.value]))
  if (fields.hour === '24') fields.hour = '00'
  return fields
}

export function zonedInput(at, zone) {
  const p = localParts(at,zone)
  return p.year.padStart(4,'0') + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':' + p.second
}

export function wallTime(input, zone, original) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(input)) return null
  const text = input.length === 16 ? input + ':00' : input
  if (Number.isFinite(original) && zonedInput(original,zone) === text) return original
  const naive = Date.parse(text + 'Z')
  if (!Number.isFinite(naive) || new Date(naive).toISOString().slice(0,19) !== text) return null
  const offsets = [naive-86400000,naive,naive+86400000].map(probe => Date.parse(zonedInput(probe,zone)+'Z')-probe)
  const candidates = offsets.map(offset => naive-offset).filter(at => zonedInput(at,zone) === text)
  return candidates.length ? Math.min(...candidates) : null
}
