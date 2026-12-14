import { dateKey } from '../core/date.js'

export function createClock(pruneReminderMemory, environment = globalThis, now = Date.now) {
  var clockSubscribers = new Set()
  var clockTimer = null

  function planClock(now) {
    environment.clearTimeout(clockTimer)
    clockTimer = null
    if (!clockSubscribers.size) { return }
    pruneReminderMemory(dateKey(new Date(now)))
    var next = Infinity
    clockSubscribers.forEach(function (entry) { next = Math.min(next, entry.next(now)) })
    clockTimer = environment.setTimeout(refreshClock, Math.max(1, next - now))
  }

  function refreshClock(event) {
    var at = now()
    clockSubscribers.forEach(function (entry) { entry.refresh(at,event?.type) })
    planClock(at)
  }

  function subscribeClock(entry) {
    if (!clockSubscribers.size) {
      environment.document.addEventListener('visibilitychange', refreshClock)
      environment.window.addEventListener('focus', refreshClock)
      environment.window.addEventListener('pageshow', refreshClock)
    }
    clockSubscribers.add(entry)
    planClock(now())
    return function () {
      if (!clockSubscribers.delete(entry)) { return }
      if (!clockSubscribers.size) { removeListeners() }
      planClock(now())
    }
  }

  function removeListeners() {
    environment.document.removeEventListener('visibilitychange', refreshClock)
    environment.window.removeEventListener('focus', refreshClock)
    environment.window.removeEventListener('pageshow', refreshClock)
  }

  function close() {
    if (clockSubscribers.size) { removeListeners() }
    clockSubscribers.clear()
    environment.clearTimeout(clockTimer)
    clockTimer = null
  }

  return { now, planClock, subscribeClock, close, getSnapshot: now }
}
