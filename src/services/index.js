import { createClock } from './clock.js'
import { createHistoryService } from './history-service.js'
import { createOvertimeService } from './overtime-service.js'
import { createReminderService } from './reminder-service.js'
import { createConfigStore } from './storage.js'

export function createServices(environment = globalThis, now = Date.now) {
  const reminders = createReminderService(now, environment)
  const clock = createClock(reminders.pruneReminderMemory, environment, now)
  const store = createConfigStore(now, environment)
  const overtime = createOvertimeService(store, now, environment)

  const history = createHistoryService(store, now, environment)

  return {
    clock, store, overtime, reminders, history,
    close() {
      clock.close()
      store.close()
      reminders.close()
    },
  }
}
