import { dateKey } from '../../src/core/date.js'
import { scheduleSignature } from '../../src/core/overtime.js'
import { nextClockTime } from '../../src/core/reminder.js'
import { createServices } from '../../src/services/index.js'
import { createDiagnostics } from '../../src/ui/components/diagnostics.js'
import { keepDialogFocus, observeLayout } from '../../src/ui/layout.js'
import { CLIENT_VERSION } from '../../src/version.js'

const clock = { now: Date.now }
const services = createServices(globalThis, () => clock.now())
const { diagnosticData } = createDiagnostics({ React: {} }, CLIENT_VERSION)

// Bundled only by the test server, outside the release entry graph.
window.timer = {
  ...services.store, ...services.reminders, ...services.overtime,
  history:services.history, clock, subscribeClock: services.clock.subscribeClock,
  dateKey, scheduleSignature, nextClockTime, keepDialogFocus, observeLayout, diagnosticData,
}
