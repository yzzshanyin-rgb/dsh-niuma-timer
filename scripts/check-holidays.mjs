import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { validDateKey } from '../src/core/date.js'
import { cnCalendar } from '../src/data/holidays.js'

export function missingCalendarYears(calendar, currentYear) {
  return [currentYear, currentYear + 1].filter(year => !Object.hasOwn(calendar, year))
}

export async function validateHolidayDatasets() {
  const directory = new URL('../src/data/holidays/CN/', import.meta.url)
  const filenames = (await readdir(directory)).filter(name => name.endsWith('.json'))
  assert.deepEqual(filenames.sort(), Object.keys(cnCalendar).map(year => year + '.json').sort())
  for (const file of filenames) {
    const raw = await readFile(new URL(file, directory), 'utf8')
    const dataset = JSON.parse(raw)
    const dates = [...raw.matchAll(/"(\d{4}-\d{2}-\d{2})"\s*:/g)].map(([, date]) => date)
    const url = new URL(dataset.sourceUrl)
    assert.equal(file, dataset.year + '.json')
    assert.equal(dataset.region, 'CN')
    assert(Number.isInteger(dataset.datasetVersion) && dataset.datasetVersion > 0)
    assert.equal(url.protocol, 'https:')
    assert(url.hostname.endsWith('.gov.cn'))
    assert(dataset.sourceTitle.includes(String(dataset.year)))
    assert(validDateKey(dataset.publishedAt) && validDateKey(dataset.verifiedAt) && dataset.publishedAt <= dataset.verifiedAt)
    assert(dates.length > 0 && dates.length === new Set(dates).size)
    assert.deepEqual(dates.sort(), Object.keys(dataset.days).sort())
    for (const [day, value] of Object.entries(dataset.days)) {
      assert(validDateKey(day) && day.startsWith(dataset.year + '-'))
      assert(['holiday','makeupWorkday'].includes(value.kind) && typeof value.name === 'string' && value.name.trim())
    }
  }
  const currentYear = Number(new Intl.DateTimeFormat('en', { timeZone:'Asia/Shanghai', year:'numeric' }).format(new Date()))
  for (const year of missingCalendarYears(cnCalendar, currentYear)) {
    console.warn(`::warning::China holiday data for ${year} is missing. Add it once the official schedule is published.`)
  }
}
