import year2025 from './holidays/CN/2025.json' with { type: 'json' }
import year2026 from './holidays/CN/2026.json' with { type: 'json' }
import year2027 from './holidays/CN/2027.json' with { type: 'json' }

export const cnCalendar = Object.fromEntries([year2025, year2026, year2027].map(dataset => [dataset.year, dataset]))
