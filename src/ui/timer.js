import { accessPolicy } from '../core/access.js'
import { dueReminders, formatBoundary, monthPlan, rosterDay, timelineAt } from '../core/roster.js'
import { normalizeRoster } from '../core/roster-config.js'
import { CLIENT_VERSION } from '../version.js'
import { getDayType, monthWorkdays, workdaysBeforeToday } from '../core/calendar.js'
import { blankConfig, CHIP_FIELDS, cloneDefaults, draftErrorField, draftOf, ERR_KEY, sameDraft, validSalary, validateDraft } from '../core/config.js'
import { dateKey, parseLocalDate } from '../core/date.js'
import { compute } from '../core/income.js'
import { assessActivity, eligibleOvertime } from '../core/overtime-history.js'
import { nextClockTime, reminderKind, sameReminder } from '../core/reminder.js'
import { timelineOf } from '../core/schedule.js'
import { resolveTheme, systemPrefersDark } from '../host/theme.js'
import { HISTORY_SIGNAL } from '../services/history-db.js'
import { OVERTIME_SIGNAL } from '../services/overtime-service.js'
import { DATA_SIGNAL } from '../services/storage.js'
import { clockTxt, countdownTxt, currency, describeConflict, durTxt, estimateLabelKey, money } from './format.js'
import { overlayBottom, watchAnchor } from './layout.js'
import { createLatestCallback } from './hooks/latest-callback.js'
import { chipFields, createChip } from './components/chip.js'
import { createDiagnostics } from './components/diagnostics.js'
import { createEstimate } from './components/estimate.js'
import { createOverlays } from './components/overlays.js'
import { createSettings } from './components/settings.js'
import { createHistoryPanel } from './components/history.js'
import { createOvertimeControls } from './components/overtime.js'

export function createTimer(host, services) {
  const { React, h, readLocale, subscribeLocale, translate, systemNotify } = host
  const { clock, store, overtime, reminders, history } = services
  const { loadConfig, commitPatch, exportOriginal } = store
  const { changeOvertime } = overtime
  const { deliverReminder, localReminders, pendingLedgerSync, syncPendingLedger } = reminders
  const { planClock, subscribeClock } = clock
  const { DiagnosticCopy, layoutDiagnostics, PluginBoundary, DiagnosticContext } = createDiagnostics(host, CLIENT_VERSION)
  const { Chip } = createChip(host, layoutDiagnostics)
  const { Timeline, Preview, EstimateBasis } = createEstimate(host)
  const { Settings, ScheduleFields, DisplaySettings, NotifySettings, Day } = createSettings(host, Chip, Preview)
  const { FloatingPanel, LeaveConfirm, Onboard, Reminder, Toast } = createOverlays(host, layoutDiagnostics, Preview, ScheduleFields)
  const useLatestCallback = createLatestCallback(React)
  const HistoryPanel = createHistoryPanel(host,history,overtime)
  const OvertimeControls = createOvertimeControls(host)

  function NiumaTimer() {
    var report = layoutDiagnostics()
    var cfgState = React.useState(function () {
      return { cfg: blankConfig(), state: 'empty', revision: 0 }
    })
    var snapshot = cfgState[0], setSnapshot = cfgState[1]
    var cfg = snapshot.cfg
    const [mainIO,setMainIO] = React.useState('loading')
    const [reminderIO,setReminderIO] = React.useState('loading')
    const guideDraft = React.useRef(null)
    const configRequest = React.useRef(0)
    const ledgerRequest = React.useRef(0)
    const access = accessPolicy(snapshot,mainIO,reminderIO)
    const trusted = access.valid
    var openState = React.useState(false)
    var open = openState[0]
    var setOpen = openState[1]
    var formState = React.useState(false)
    var showForm = formState[0]
    var setShowForm = formState[1]
    var displayState = React.useState(false)
    var showDisplay = displayState[0]
    var setShowDisplay = displayState[1]
    var notifyState = React.useState(false)
    var showNotify = notifyState[0]
    var setShowNotify = notifyState[1]
    const [showHistory,setShowHistory] = React.useState(false)
    const [historyRevision,setHistoryRevision] = React.useState(0)
    const [historyError,setHistoryError] = React.useState(false)
    const historySchedule = React.useRef({ next:Infinity })
    const historyTick = React.useRef(() => {})
    const clockSample = React.useRef(null)
    const overtimeIntent = React.useRef(null)
    const [overtimeBusy,setOvertimeBusy] = React.useState(false)
    var bannerState = React.useState(null)
    var banner = bannerState[0]
    var setBanner = bannerState[1]
    var tickState = React.useState(function () { return clock.now() })
    var tick = tickState[0]
    var setTick = tickState[1]
    var overtimeState = React.useState(null)
    var overtimeRecord = overtimeState[0]
    var overtime = overtimeRecord?.entry
    var overtimePending = React.useRef(false)
    var overtimeError = React.useState('')
    // 草稿放在这里而不是 Settings 里面：切分区、关面板都不会丢，
    // 「继续编辑」才能真的回到原处；「放弃修改」只要重设草稿即可。
    var draftState = React.useState(function () { return draftOf(cfg) })
    var draft = draftState[0]
    const [maskResetKey,resetMask] = React.useReducer(key => key + 1, 0)
    var draftRef = React.useRef(draft)
    const setDraft = React.useCallback(function (update) {
      var next = typeof update === 'function' ? update(draftRef.current) : update
      draftRef.current = next
      draftState[1](next)
    }, [draftState[1]])
    var errState = React.useState('')
    var errMsg = errState[0]
    var setErr = errState[1]
    var savedState = React.useState(false)
    var savedFlag = savedState[0]
    var setSavedFlag = savedState[1]
    var leaveState = React.useState(false)
    var askLeave = leaveState[0]
    var setAskLeave = leaveState[1]
    var pendState = React.useState('none')
    var pending = pendState[0]
    var setPending = pendState[1]
    var guideState = React.useState(false)
    var showGuide = guideState[0]
    var setShowGuide = guideState[1]
    var chipRef = React.useRef(null)
    var visibilityFocus = React.useRef(null)
    React.useLayoutEffect(function () {
      // Only a local, successfully saved visibility change moves focus.
      if (visibilityFocus.current !== cfg.hidden) { return }
      visibilityFocus.current = null
      if (chipRef.current) { chipRef.current.focus({ preventScroll: true }) }
    }, [cfg.hidden])

    // 外观：跟随系统时监听 prefers-color-scheme 的 change，系统切换无需刷新。
    var sysState = React.useState(systemPrefersDark)
    var sysDark = sysState[0]
    var setSysDark = sysState[1]
    // 轻提示：同一时刻只有一条，新的替换旧的（不堆叠）。
    var toastState = React.useState(null)
    var toast = toastState[0]
    var setToast = toastState[1]
    var toastTimer = React.useRef(null)
    var toastSeq = React.useRef(0)
    // REQ-02：提醒条可见时，Toast 抬到提醒上方；高度用实测值，不写死。
    var remHState = React.useState(0)
    var reminderH = remHState[0]
    var setReminderH = remHState[1]
    var toastHeight = React.useState(0)
    var overlayGap = banner && toast ? 12 : 0
    var toastExtra = banner ? reminderH + overlayGap : 0
    var overlayHeight = (banner ? reminderH : 0) + (toast ? toastHeight[0] : 0) + overlayGap
    var overlayOffset = React.useState(12)
    var overlayVisible = Boolean(banner || toast)
    React.useLayoutEffect(function () {
      if (!overlayVisible) { return }
      var anchor = chipRef.current
      return watchAnchor(anchor, function () {
        overlayOffset[1](overlayBottom(anchor, window.innerHeight, overlayHeight))
      }, report)
    }, [overlayVisible, overlayHeight, cfg.hidden, cfg.place, open, report])

    function showToast(text, kind) {
      if (!text) { return }
      if (toastTimer.current) { clearTimeout(toastTimer.current) }
      toastSeq.current = toastSeq.current + 1
      setToast({ text: text, kind: kind === 'err' ? 'err' : 'ok', seq: toastSeq.current })
      toastTimer.current = setTimeout(function () {
        setToast(null)
        toastTimer.current = null
      }, 2400)
    }

    React.useEffect(function () {
      try {
        if (typeof window === 'undefined' || !window.matchMedia) { return undefined }
        var mq = window.matchMedia('(prefers-color-scheme: dark)')
        var onChange = function (e) { setSysDark(e && e.matches === true) }
        setSysDark(mq.matches === true)
        if (mq.addEventListener) { mq.addEventListener('change', onChange) }
        else if (mq.addListener) { mq.addListener(onChange) }
        return function () {
          if (mq.removeEventListener) { mq.removeEventListener('change', onChange) }
          else if (mq.removeListener) { mq.removeListener(onChange) }
        }
      } catch (e) { return undefined }
    }, [])

    React.useEffect(function () {
      return function () { if (toastTimer.current) { clearTimeout(toastTimer.current) } }
    }, [])

    var mounted = React.useRef(false)
    var mountVersion = React.useRef(0)
    var channel = React.useRef(null)
    var snapshotRef = React.useRef(snapshot)
    var draftBase = React.useRef(snapshot)
    var readyState = React.useState(false)
    var ready = readyState[0], setReady = readyState[1]
    var problemState = React.useState('')
    var problem = problemState[0], setProblem = problemState[1]
    var newerState = React.useState(false)
    var newer = newerState[0], setNewer = newerState[1]
    var conflictState = React.useState(null)
    var conflict = conflictState[0], setConflict = conflictState[1]
    var conflictRef = React.useRef(null)
    React.useLayoutEffect(function () {
      if (conflict && open && conflictRef.current) { conflictRef.current.focus() }
    }, [conflict, open])
    var retryWrite = React.useRef(null)
    var busy = React.useRef(false)
    var openedRef = React.useRef(false)

    var reminderTick = React.useRef(function () {})
    var clockPolicy = React.useRef(null)
    var visibleFields = CHIP_FIELDS[cfg.mode]
    var liveClock = open || !cfg.hidden && (
      !cfg.hideMoney && (cfg.fields.amount || visibleFields.includes('month') && cfg.fields.month) ||
      visibleFields.includes('progress') && cfg.fields.progress
    )
    clockPolicy.current = {
      cfg: cfg, live: liveClock, trusted: trusted && ready,
      visible: !cfg.hidden || open
    }

    React.useEffect(function () {
      return subscribeClock({
        next: function (at) {
          var policy = clockPolicy.current
          var visible = document.visibilityState === 'visible' && policy.visible
          return Math.min(historySchedule.current.next, nextClockTime(at, policy.cfg, visible, policy.live, policy.trusted, localReminders))
        },
        refresh: function (at) {
          if (document.visibilityState === 'visible') { setTick(at) }
          reminderTick.current()
          historyTick.current(at)
        }
      })
    }, [])

    React.useEffect(function () {
      planClock(clock.now())
      if (document.visibilityState === 'visible') { setTick(clock.now()) }
      reminderTick.current()
    }, [cfg, ready, open, reminderIO])

    var localeState = React.useState(readLocale)
    var locale = localeState[0]
    var setLocale = localeState[1]
    React.useEffect(function () {
      return subscribeLocale(setLocale)
    }, [])
    var T = React.useCallback(function (key, vars) {
      return translate(locale, key, vars)
    }, [locale])

    var now = new Date(tick)
    var estimateConfig = trusted ? cfg : Object.assign({}, cfg, { salary: '', start: '', end: '', schedule: null })
    var tl = estimateConfig.schedule ? timelineAt(estimateConfig.schedule, now) : timelineOf(estimateConfig, now)
    var todayKey = dateKey(now)
    const calendarDay = React.useMemo(() => now, [todayKey])
    const serviceDate = tl.serviceDate || todayKey
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    var calendar = React.useMemo(function () {
      if (estimateConfig.schedule) return monthPlan(estimateConfig.schedule, serviceDate)
      return { total: monthWorkdays(now, cfg.overrides), elapsed: workdaysBeforeToday(now, cfg.overrides) }
    }, [todayKey, cfg.overrides, estimateConfig.schedule, serviceDate, timeZone])
    var r = compute(estimateConfig, now, tl, calendar)
    var active = Boolean(overtime)
    const canStart = React.useMemo(() => Boolean(trusted && eligibleOvertime(cfg,tick)),
      [trusted,cfg,todayKey,r.status,tl.previous?.serviceDate,timeZone])
    var statusKey = active ? 'stOvertime' : !trusted ? 'tlNoSchedule' : {
      working: 'stWorking', break: tl.serviceDate && !tl.simple ? 'scheduleIntervalBreak' : 'stBreak', off: 'stOff', idle: 'stIdle',
      rest: 'stRest', invalid: 'tlNoSchedule'
    }[r.status]
    var stampClass = 'nt-stamp' + (r.status === 'break' ? ' blue' : r.status === 'off' ? ' green'
      : r.status === 'working' ? '' : ' grey')
    var moneyHidden = !access.money
    var nt = resolveTheme(cfg.theme, sysDark)
    var subLine = r.incomeIssue ? T(r.incomeIssue)
      : r.status === 'rest' ? T('restLine')
        : r.status === 'idle' ? T('idleLine', { t: tl.serviceDate ? boundary(tl.start, tl.serviceDate) : cfg.start })
          : r.status === 'off' ? T('offLineHid')
            : T('workedLine', { a: durTxt(r.worked, T), b: durTxt(r.remainingWork, T) })
    var capped = r.status === 'off' || r.status === 'rest'
    var monthRatio = r.incomeIssue ? null : r.monthEarn / r.salary
    var pastEndMins = Math.floor(r.pastEnd / 60)
    var otLine = cfg.notify.overtime && r.status === 'off' && r.pastEnd > 0
      ? h('div', { className: 'nt-ot' }, pastEndMins < 1
        ? T('otJustNow') : T('otOvertime', { n: pastEndMins }))
      : null

    React.useEffect(function () {
      if (ready && access.business) {
        refreshOvertime()
        refreshHistory()
      }
    }, [todayKey, snapshot.revision, ready, timeZone])

    React.useEffect(function () {
      if (!overtime || overtime.state !== 'active' || document.visibilityState !== 'visible') {
        clockSample.current = null
        return
      }
      const perf = performance.now()
      const last = clockSample.current
      clockSample.current = { tick, perf, id:overtime.id }
      const elapsed = last && perf-last.perf
      const drift = Boolean(last?.id === overtime.id && elapsed <= 120000 &&
        Math.abs(tick-last.tick-elapsed) >= 300000)
      if (assessActivity(overtime,cfg,tick,drift)==='needsConfirmation') refreshOvertime(drift)
    }, [tick,overtime,cfg])

    function acceptConfig(saved, keepDraft, revalidated) {
      var previous = snapshotRef.current
      if (!saved) return
      if (!revalidated && saved.revision < previous.revision && !keepDraft && !['corrupt','unsupported'].includes(saved.state) && ready) return
      var edited = !sameDraft(draftRef.current, draftOf(draftBase.current.cfg))
      if (!edited && !keepDraft) {
        draftBase.current = saved
        setDraft(draftOf(saved.cfg))
        if (saved.revision !== previous.revision || saved.state !== previous.state) resetMask()
      } else if (saved.revision !== draftBase.current.revision) {
        setNewer(true)
      }
      snapshotRef.current = saved
      setSnapshot(saved)
      setProblem(saved.state === 'unavailable' ? 'storageUnavailable' : '')
      if (saved.state !== 'empty' || saved.cfg.onboard === 'skipped') { setShowGuide(false); guideDraft.current = null }
    }

    function mask(reason) {
      configRequest.current++
      const clear = () => {
        setReady(false)
        setMainIO(reason)
        setShowGuide(false)
        setBanner(null)
        setToast(null)
        resetMask()
      }
      if (mounted.current && host.ReactDOM?.flushSync && snapshotRef.current.authoritative) host.ReactDOM.flushSync(clear)
      else clear()
    }
    async function refreshConfig() {
      mask('loading')
      const id = configRequest.current
      const live = () => mounted.current && id === configRequest.current
      try {
        const saved = await loadConfig(true)
        if (!live()) return
        if (saved.state === 'unavailable') { mask('unavailable'); return }
        acceptConfig(saved,false,true)
        setMainIO('ready')
        setReady(true)
        setShowGuide(saved.authoritative && saved.state === 'empty' && saved.cfg.onboard === 'none' && !openedRef.current)
      } catch {
        if (live()) mask(store.mainIO() === 'unsupported' ? 'unsupported' : 'unavailable')
      }
    }

    async function checkLedger() {
      const id = ++ledgerRequest.current
      setReminderIO('loading')
      try { await reminders.openReminderDB() } catch { /* IO state distinguishes newer data. */ }
      if (mounted.current && ledgerRequest.current === id) {
        setReminderIO(reminders.state())
        ledgerHealthy[1](reminders.state()==='ready')
      }
    }
    React.useEffect(function () {
      mounted.current = true
      mountVersion.current++
      const offMain = store.subscribe(({ reason }) => {
        if (reason === 'unavailable' || reason === 'unsupported' && store.mainIO() !== 'ready') mask(reason)
        else refreshConfig()
      })
      const offLedger = reminders.subscribe(checkLedger)
      checkLedger()
      function onHistorySignal() {
        refreshConfig()
        refreshOvertime()
        setHistoryRevision(value=>value+1)
      }
      try {
        if (typeof BroadcastChannel === 'function') {
          channel.current = new BroadcastChannel(DATA_SIGNAL)
          channel.current.onmessage = function (event) {
            if (event.data === OVERTIME_SIGNAL) { refreshOvertime() }
            else if (event.data === HISTORY_SIGNAL) { onHistorySignal() }
            else { refreshConfig() }
          }
        }
      } catch (e) { /* Focus and storage events also refresh the authoritative record. */ }
      function onStorage(event) {
        if (event.key === HISTORY_SIGNAL || event.key === null) { onHistorySignal() }
        else if (event.key === OVERTIME_SIGNAL) { refreshOvertime() }
        else if (event.key === DATA_SIGNAL) { refreshConfig() }
      }
      function resetClockSample() { clockSample.current = null; if (!document.hidden) onResume() }
      function onResume() {
        clockSample.current = null
        setHistoryRevision(value=>value+1)
        refreshConfig()
        refreshOvertime()
        refreshHistory()
      }
      window.addEventListener('storage', onStorage)
      window.addEventListener('focus', onResume)
      window.addEventListener('pageshow', onResume)
      document.addEventListener('visibilitychange', resetClockSample)
      refreshConfig()
      return function () {
        mounted.current = false
        configRequest.current++
        ledgerRequest.current++
        offMain()
        offLedger()
        window.removeEventListener('storage', onStorage)
        window.removeEventListener('focus', onResume)
        window.removeEventListener('pageshow', onResume)
        document.removeEventListener('visibilitychange', resetClockSample)
        if (channel.current) { channel.current.close(); channel.current = null }
      }
    }, [])

    function announceRevision(revision) {
      if (channel.current) {
        try { channel.current.postMessage(revision) } catch (e) { /* storage event fallback */ }
      }
      try { localStorage.setItem(DATA_SIGNAL, JSON.stringify([revision, clock.now()])) }
      catch (e) { /* Focus and pageshow still reload the record. */ }
    }

    function announceHistory() {
      setHistoryRevision(value=>value+1)
      try { channel.current?.postMessage(HISTORY_SIGNAL) } catch {}
      try { localStorage.setItem(HISTORY_SIGNAL, String(clock.now())) } catch {}
    }

    const historyChanged = useLatestCallback(function () {
      announceHistory()
      refreshConfig()
      refreshOvertime()
      refreshHistory()
    })

    async function refreshHistory() {
      const plan = historySchedule.current
      if (!mounted.current || plan.pending || !access.business) return
      plan.pending = true
      // While a transaction is pending the shared clock must use its normal cadence.
      plan.next = Infinity
      const version = mountVersion.current
      const live = () => mounted.current && version===mountVersion.current
      try {
        let result = await history.reconcile(plan.generation)
        if (result.status==='conflict' && live()) result = await history.reconcile()
        if (!live()) return
        if (result.status==='blocked') return
        plan.generation = result.generation
        setHistoryError(false)
        const next = new Date(clock.now())
        next.setHours(24,0,0,0)
        plan.next = Math.min(result.nextAtMs ?? Infinity, snapshotRef.current.cfg.historyEnabled ? next.getTime() : Infinity)
        if (result.changed) announceHistory()
      } catch {
        if (live() && (snapshotRef.current.cfg.historyEnabled || showHistory)) setHistoryError(true)
        if (live() && snapshotRef.current.cfg.historyEnabled) plan.next = clock.now()+60000
      } finally {
        plan.pending = false
        if (live()) planClock(clock.now())
      }
    }
    historyTick.current = at => { if (at >= historySchedule.current.next) refreshHistory() }

    function acceptOvertime(result) {
      if (!result.record) return
      overtimeState[1](previous => !previous || result.record.revision > previous.revision ? result.record : previous)
      if (result.status !== 'saved') return
      try { channel.current?.postMessage(OVERTIME_SIGNAL) } catch {}
      try { localStorage.setItem(OVERTIME_SIGNAL, String(result.record.revision)) } catch {}
    }

    async function refreshOvertime(drift = false) {
      if (!mounted.current || overtimePending.current || !access.business) return
      const version = mountVersion.current
      try {
        const result = await changeOvertime('recover',undefined,undefined,{ clockDrift:drift })
        if (mounted.current && version===mountVersion.current) acceptOvertime(result)
      } catch {
        if (mounted.current && version===mountVersion.current) overtimeError[1]('otSaveFailed')
      }
    }

    const mutateOvertime = useLatestCallback(async function (action, options) {
      if (overtimePending.current) return false
      const version = mountVersion.current
      const live=()=>mounted.current && version===mountVersion.current
      const id = overtime?.id
      const prior = overtimeIntent.current
      const operationId = prior && prior.action===action && prior.id===id ? prior.operationId : services.overtime.operationId()
      if (!operationId) { overtimeError[1]('otSaveFailed'); return false }
      overtimeIntent.current={ action,id,operationId }
      overtimePending.current=true
      setOvertimeBusy(true)
      try {
        const known = overtimeRecord?.revision ? overtimeRecord : (await changeOvertime('recover')).record
        const result = await changeOvertime(action,known.revision,undefined,{ ...options,id,operationId })
        if (!live()) return false
        acceptOvertime(result)
        setTick(clock.now())
        const done = result.status==='saved' && (action==='start' ? Boolean(result.record.entry) : !result.record.entry) ||
          result.status==='unchanged'
        overtimeError[1](done ? '' : result.status==='conflict' ? 'otConflict' :
          result.status==='invalid' ? 'hisInvalidTimes' : 'otSaveFailed')
        if (done) {
          overtimeIntent.current=null
          if (result.status==='saved') showToast(T(action==='start' ? 'otStarted' : 'otStopped'))
          if (action!=='start') announceHistory()
        }
        return done
      } catch {
        if (live()) overtimeError[1]('otSaveFailed')
        return false
      } finally {
        overtimePending.current=false
        if (live()) setOvertimeBusy(false)
      }
    })

    const overtimeControls = ready && access.business ? h(OvertimeControls,{ T,activity:overtime,tick,now:clock.now,
      canStart:canStart && !problem,busy:overtimeBusy,error:overtimeError[0],mutate:mutateOvertime }) : null

    function boundary(at, serviceDate) {
      const label = formatBoundary(at, serviceDate)
      return label.nextDay ? T('scheduleNextTime', { time: label.time }) : label.time
    }

    var ledgerHealthy = React.useState(true)
    function reminderCandidates(saved, at) {
      if (!mounted.current || saved.state !== 'valid' || !saved.authoritative ||
          !saved.cfg.notify.preEnd && !saved.cfg.notify.atEnd) return []
      const date = new Date(at)
      if (saved.cfg.schedule) {
        return dueReminders(saved.cfg.schedule, saved.cfg.notify, date).map(due => ({
          day: due.day, kind: due.kind, revision: saved.revision, cfg: saved.cfg,
          endAtMs: due.plan.end, lead: saved.cfg.notify.lead,
          untilEnd: due.left, end: boundary(due.plan.end, due.day),
        }))
      }
      if (getDayType(saved.cfg.overrides, date) === 'rest') return []
      const timeline = timelineOf(saved.cfg, date)
      if (timeline.scheduleIssue) return []
      const untilEnd = Math.max(0, timeline.endSec - timeline.nowSec)
      const kind = reminderKind(saved.cfg.notify, { untilEnd, pastEnd: timeline.nowSec - timeline.endSec })
      if (!kind) return []
      const day = dateKey(date)
      const endAtMs = date.setHours(0, 0, timeline.endSec, 0)
      return [{ day, kind, revision: saved.revision, cfg: saved.cfg, endAtMs, lead: saved.cfg.notify.lead,
        untilEnd, end: saved.cfg.end }]
    }

    const lastReminderCheck = React.useRef(new Map())
    const lastLedgerSync = React.useRef(0)
    reminderTick.current = function () {
      const at = clock.now()
      if (!ready || !access.remind) return
      const check = configRequest.current
      const ledger = ledgerRequest.current
      const candidates = ready ? reminderCandidates(snapshotRef.current, at) : []
      const version = mountVersion.current
      const live = () => mounted.current && version === mountVersion.current &&
        check === configRequest.current && ledger === ledgerRequest.current
      const storageStatus = healthy => { if (live()) ledgerHealthy[1](healthy) }
      const valid = candidates.filter(candidate => !localReminders.has(candidate.day + ':' + candidate.kind))
      const recent = lastReminderCheck.current
      for (const [key, previous] of recent) {
        if (at < previous.at || at - previous.at >= 15000) recent.delete(key)
      }
      if (!valid.length && pendingLedgerSync.size && at - lastLedgerSync.current >= 15000) {
        lastLedgerSync.current = at
        syncPendingLedger(dateKey(new Date(at)), storageStatus)
      }
      for (const candidate of valid) {
        const key = candidate.day + ':' + candidate.kind
        if (sameReminder(recent.get(key)?.candidate, candidate)) continue
        recent.set(key, { at, candidate })
        deliverReminder(candidate, async function () {
          if (!live()) return null
          const latest = await loadConfig(false)
          return live() ? reminderCandidates(latest, clock.now()).find(item => sameReminder(item, candidate)) : null
        }, function (latest) {
          if (!live()) return false
          const current = snapshotRef.current
          const checked = current.revision > latest.revision ? current
            : { state:'valid', authoritative:true, cfg:latest.cfg, revision:latest.revision }
          const actual = reminderCandidates(checked, clock.now()).find(item => sameReminder(item, latest))
          if (!actual) return false
          const text = actual.kind === 'preEnd' ? T('remPreEnd', { t: countdownTxt(actual.untilEnd, T) })
            : T('remAtEnd', { t: actual.end })
          setBanner({ kind: actual.kind, text })
          systemNotify(T('notifyTitle'), text, actual.kind)
          return true
        }, storageStatus).then(function () {
          if (live() && localReminders.has(key)) planClock(clock.now())
        })
      }
    }

    // Rebuild the calendar cells only when the panel is visible and the day or overrides change.
    var dots = React.useMemo(function () {
      if (!open) { return [] }
      var ovMap = cfg.overrides || {}
      var dots = []
      const day = parseLocalDate(serviceDate)
      const monthEnd = new Date(day)
      monthEnd.setMonth(day.getMonth() + 1, 0)
      for (var d = 1; d <= monthEnd.getDate(); d++) {
        const date = new Date(day)
        date.setDate(d)
        var dayType = cfg.schedule ? rosterDay(cfg.schedule, dateKey(date)).kind : getDayType(ovMap, date)
        var kind = dayType === 'rest' ? 'rest'
          : (d < day.getDate() ? 'done' : (d === day.getDate() ? 'today' : 'pending'))
        dots.push(h(Day, { key: d, kind: kind }))
      }
      return dots
    }, [open, serviceDate, cfg.overrides, cfg.schedule])

    // ---------- 分区切换与未保存保护 ----------
    var focusState = React.useState(null)
    var focusRequest = focusState[0]
    var setFocusRequest = focusState[1]

    function repairEstimate() {
      var code = !validSalary(cfg.salary) ? 'salary' : tl.scheduleIssue
      var field = r.incomeIssue === 'pvZeroDays' ? 'calendar' : r.incomeIssue === 'scheduleUnavailable' ? 'schedule'
        : draftErrorField(code, tl) || 'salary'
      goto('form')
      setFocusRequest({ field: field })
    }

    var dirty = !sameDraft(draft, draftOf(draftBase.current.cfg))
    var isSample = !trusted

    function applySection(section) {
      setAskLeave(false)
      setPending('none')
      setShowForm(section === 'form')
      setFocusRequest(null)
      setShowDisplay(section === 'display')
      setShowNotify(section === 'notify')
      setShowHistory(section === 'history')
      if (section === 'close') { setOpen(false) }
    }

    // 只要草稿有未保存修改，任何「离开基础设置」的动作都先确认一次。
    function goto(section) {
      if (showForm && dirty && section !== 'form') {
        setPending(section)
        setAskLeave(true)
        return
      }
      applySection(section)
    }

    function focusField(id) {
      try {
        var el = document.getElementById('nt-in-' + id)
        if (el && el.focus) { el.focus() }
      } catch (e) { /* 聚焦只是锦上添花 */ }
    }

    async function saveChange(patch, base, recovery, onSaved) {
      if (!ready || busy.current) { return false }
      retryWrite.current = null
      busy.current = true
      try {
        const request = configRequest.current
        var result = await commitPatch(patch, base.revision, base, recovery)
        if (!mounted.current || request !== configRequest.current) return false
        if (result.status === 'blocked') { refreshConfig(); return false }
        if (result.status === 'conflict') {
          acceptConfig(result.current, true)
          setShowGuide(false)
          openedRef.current = true
          setOpen(true)
          setConflict({ fields: result.fields, current: result.current, patch: patch, recovery: recovery, onSaved: onSaved })
          return false
        }
        if (result.status !== 'saved') {
          acceptConfig(result.current, true)
          if (result.issue) {
            const where = describeConflict(result.conflict, T) || result.field
            setErr(T(result.issue) + (where ? ' · ' + where : ''))
          }
          setProblem(result.status === 'invalid' ? 'cfgInvalid' : 'errSave')
          return false
        }
        acceptConfig(result.current)
        announceRevision(result.current.revision)
        setConflict(null)
        if (onSaved) { onSaved(result.current) }
        return true
      } catch (e) {
        if (mounted.current) {
          retryWrite.current = { patch: patch, base: base, recovery: recovery, onSaved: onSaved }
          setProblem('errSave')
        }
        return false
      } finally {
        busy.current = false
      }
    }

    function saveDraft() {
      const selectedRules = draft.schedule
      const proposed = selectedRules && { ...selectedRules,
        simple: selectedRules.simple ? Object.fromEntries(['start','end','breakStart','breakMin'].map(key => [key, draft[key]])) : null }
      const normalized = proposed && normalizeRoster(proposed)
      var code = !validSalary(draft.salary) ? 'salary' : !proposed || proposed.simple ? validateDraft(draft, now) : ''
      if (code) {
        setErr(T(ERR_KEY[code]))
        setSavedFlag(false)
        focusField(draftErrorField(code, timelineOf(draft, now)))
        return Promise.resolve(false)
      }
      if (normalized?.issue) {
        setErr(T(normalized.issue) + (normalized.field ? ' · ' + normalized.field : ''))
        focusField('schedule')
        return Promise.resolve(false)
      }
      var base = draftBase.current
      var patch = setupValues(draft)
      if (normalized?.schedule) {
        for (const key of ['start','end','breakStart','breakMin']) delete patch[key]
        if (!sameDraft({ ...draft, schedule: normalized.schedule }, { ...draft, schedule: base.cfg.schedule })) {
          patch.schedule = normalized.schedule
        }
      }
      if (base.state === 'valid') {
        Object.keys(patch).forEach(function (key) { if (patch[key] === base.cfg[key]) { delete patch[key] } })
      }
      if ((snapshot.state === 'corrupt' || snapshot.state === 'invalid') && !window.confirm(T('cfgReplace'))) { return Promise.resolve(false) }
      return saveChange(patch, base, snapshot.state === 'invalid' || snapshot.state === 'corrupt' ? 'repair' : null,
        function (saved) {
          draftBase.current = saved
          if (sameDraft(draftRef.current, draft)) {
            setDraft(draftOf(saved.cfg))
            resetMask()
          }
          setNewer(false)
          setErr('')
          setSavedFlag(true)
          showToast(T('fbSaved'))
        })
    }

    function discardDraft() {
      draftBase.current = snapshotRef.current
      setDraft(draftOf(snapshotRef.current.cfg))
      resetMask()
      setNewer(false)
      setErr('')
      setSavedFlag(false)
    }

    const onEdit = React.useCallback(function () {
      setErr('')
      setSavedFlag(false)
    }, [setErr, setSavedFlag])

    const setDayTypes = useLatestCallback(async function (keys, kind) {
      if (dirty) {
        if (!window.confirm(T('scheduleSaveBeforeDate')) || !await saveDraft()) return false
      }
      var overrides = Object.fromEntries(keys.map(function (key) { return [key, kind] }))
      return saveChange({ overrides: overrides }, snapshotRef.current, null,
        function () { showToast(T('calendarSaved', { n: keys.length })) })
    })

    async function changeChipVisibility(hidden) {
      if (!ready || busy.current) return false
      const saved = await saveChange({ hidden: hidden }, snapshot, null, function () {
        visibilityFocus.current = hidden
        setOpen(false)
        showToast(T(hidden ? 'fbChipHidden' : 'fbChipShown'))
      })
      if (!saved && !hidden && mounted.current) {
        openedRef.current = true
        setOpen(true)
      }
      return saved
    }

    function applyDisplay(patch) {
      if (patch.hidden === true) { return changeChipVisibility(true) }
      return saveChange(patch, snapshot, null, function () {
        if ('theme' in patch) {
          showToast(T(patch.theme === 'dark' ? 'fbThemeDark' : patch.theme === 'light' ? 'fbThemeLight' : 'fbThemeAuto'))
        } else if ('mode' in patch) {
          showToast(T(patch.mode === 'mini' ? 'fbModeMini' : patch.mode === 'fun' ? 'fbModeFun' : 'fbModeFull'))
        } else if ('hideMoney' in patch) {
          showToast(T(patch.hideMoney ? 'fbMoneyHidden' : 'fbMoneyShown'))
        }
      })
    }

    const applyNotify = useLatestCallback(function (patch) {
      return saveChange(patch, snapshot, null, function () {
        var notify = patch.notify || {}
        var flag = ['preEnd', 'atEnd', 'overtime'].find(function (key) { return key in notify })
        if (flag) { showToast(T(notify[flag] ? 'fbNotifyOn' : 'fbNotifyOff')) }
      })
    })

    function changeSchedule(schedule) {
      setDraft(previous => ({ ...previous, schedule }))
      onEdit()
    }

    function setupValues(values) {
      return { salary: Number(values.salary), start: values.start, end: values.end,
        breakStart: values.breakStart, breakMin: Number(values.breakMin), onboard: 'done' }
    }

    function finishGuide(values) {
      return saveChange(setupValues(values), snapshot, null, function () { setShowGuide(false) })
    }

    function skipGuide() {
      return saveChange({ onboard: 'skipped' }, snapshot, null, function () { setShowGuide(false) })
    }

    async function downloadRaw() {
      if (!snapshot.sourceId || !window.confirm(T('cfgBackupConfirm'))) return
      const request = configRequest.current
      try {
        const result = await exportOriginal(snapshot)
        if (request !== configRequest.current) return
        if (result.status !== 'saved') { setProblem('faultChanged'); return }
        const url = URL.createObjectURL(new Blob([result.raw], { type:'application/json' }))
        const link = document.createElement('a')
        try {
          link.href = url
          link.download = 'niuma-timer-config-backup.json'
          document.body.appendChild(link)
          link.click()
        } finally { link.remove(); URL.revokeObjectURL(url) }
      } catch { mask('unavailable') }
    }

    async function resetConfiguration() {
      if (!window.confirm(T('cfgReplace'))) { return }
      await saveChange({}, snapshot, 'reset', function () {
        discardDraft()
        setShowGuide(false)
      })
    }

    var configFieldNames = {
      salary: 'salaryLabel', start: 'startLabel', end: 'endLabel', breakStart: 'breakStartLabel',
      breakMin: 'breakMinLabel', overrides: 'workdaysLabel', schedule: 'schedulePattern', mode: 'displayTitle',
      notify: 'notifyTitle', fields: 'displayTitle', theme: 'displayTitle',
      hidden: 'displayTitle', place: 'displayTitle', density: 'displayTitle', hideMoney: 'displayTitle'
    }
    function fieldNames(fields) {
      return Array.from(new Set(fields.map(function (field) {
        if (field.startsWith('overrides.')) { return field.slice('overrides.'.length) }
        return T(configFieldNames[field.split('.')[0]] || 'sectBasic')
      }))).join(', ')
    }

    var recoveryControls = (problem || snapshot.state === 'corrupt' || snapshot.state === 'invalid' || snapshot.state === 'unsupported' || newer || conflict)
      ? h('div', { className: 'nt-pv nt-config-status' },
        problem ? h('p', { className: 'nt-err', role: 'alert' }, T(problem)) : null,
        snapshot.state === 'corrupt' || snapshot.state === 'invalid'
          ? h('p', { className: 'nt-pv-warn', role: 'status' }, T(snapshot.state === 'corrupt' ? 'cfgCorrupt' : 'cfgInvalid'),
            snapshot.issues?.length ? ' ' + fieldNames(snapshot.issues) : '') : null,
        snapshot.state === 'unsupported' ? h('p', { className: 'nt-pv-warn', role: 'status' }, T('cfgUnsupported')) : null,
        problem || access.repair || snapshot.state === 'unsupported' ? h(DiagnosticCopy, { T: T,
          code: snapshot.state === 'unsupported' ? 'CONFIG_UNSUPPORTED' : 'CONFIG_UNAVAILABLE',
          storage: snapshot.state === 'unsupported' ? 'unsupported' : 'unavailable' }) : null,
        newer ? h('p', { role: 'status' }, T('cfgNewer')) : null,
        h('div', { className: 'nt-actions' },
          h('button', { className: 'nt-btn', type: 'button', onClick: refreshConfig }, T('cfgRetry')),
          problem && retryWrite.current ? h('button', { className: 'nt-btn', type: 'button', onClick: async function () {
            var intent = retryWrite.current
            if (!intent || !window.confirm(T('cfgRetryConfirm'))) { return }
            await saveChange(intent.patch, intent.base, intent.recovery, intent.onSaved)
          } }, T('cfgRetrySave')) : null,
          snapshot.state !== 'unsupported'
            ? h('button', { className: 'nt-btn', type: 'button', onClick: repairEstimate }, T('fixSettings')) : null,
          snapshot.sourceId ? h('button', { className: 'nt-btn', type: 'button', onClick: downloadRaw }, T('cfgBackup')) : null,
          snapshot.state === 'invalid' || snapshot.state === 'corrupt'
            ? h('button', { className: 'nt-btn', type: 'button', onClick: resetConfiguration }, T('cfgReset')) : null),
        conflict ? h('div', { role: 'alert', className: 'nt-config-conflict', tabIndex: -1,
          ref: conflictRef },
          h('p', null, T('cfgConflict'), ' ', fieldNames(conflict.fields)),
          h('div', { className: 'nt-actions' },
            h('button', { className: 'nt-btn', type: 'button', onClick: function () {
              discardDraft(); setConflict(null)
            } }, T('cfgLoadLatest')),
            h('button', { className: 'nt-btn primary', type: 'button', onClick: function () {
              if (window.confirm(T('cfgConfirmOverwrite'))) {
                saveChange(conflict.patch, conflict.current, conflict.recovery, conflict.onSaved)
              }
            } }, T('cfgKeepMine')),
            h('button', { className: 'nt-btn', type: 'button', onClick: function () { setConflict(null) } }, T('calendarAbort')))) : null)
      : null

    function toggle() { if (open) { close() } else { openedRef.current = true; setOpen(true) } }
    const close = useLatestCallback(function () { goto('close') })

    function onKeyDown(e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        toggle()
      }
    }

    const estimateKey = estimateLabelKey(tl)
    const estimateTitle = estimateKey === 'chipShiftLabel' ? estimateKey : 'title'
    var chipModel = React.useMemo(function () {
      return chipFields(cfg, r, statusKey, isSample, T, h, estimateKey)
    }, [cfg, T, statusKey, isSample, estimateKey, r.status, r.netSec, r.incomeIssue,
      Math.round(r.progress * 100), Math.floor(r.untilEnd / 60),
      money(r.todayEarn), money(r.monthEarn), r.secPay])
    const carried = tl.serviceDate && tl.start <= tick && tick < tl.end &&
      dateKey(new Date(tl.end)) !== tl.serviceDate
    if (carried) chipModel = { fixedCount: chipModel.fixedCount + 1, items: [
      { id: 'serviceDate', label: T('scheduleServiceDate', { date: tl.serviceDate }), className: 'nt-chip-progress',
        content: tl.serviceDate }, ...chipModel.items] }
    var chip = h(Chip, {
      cfg: cfg, model: chipModel, T: T, anchorRef: chipRef, open: open,
      onClick: toggle, onKeyDown: onKeyDown
    })

    function secBtn(label, name, on) {
      return h('button', {
        className: 'nt-btn' + (on ? ' primary' : ''),
        type: 'button',
        'aria-pressed': on === true,
        onClick: function () { goto(on ? 'none' : name) }
      }, label)
    }

    var body = !open ? null : h(FloatingPanel, { anchor: chipRef.current, onClose: close, label: T(estimateTitle), nt: nt, modalOpen: askLeave, place: cfg.place },
      h('div', { className: 'nt-tape' }),
      h('div', { className: 'nt-body' },
        h('div', { className: 'nt-head' },
          h('span', { className: 'nt-title' }, T(estimateTitle)),
          isSample ? h('span', { className: 'nt-sample' }, T('cfgSetup')) : null,
          h('span', { className: stampClass }, T(statusKey)),
          h('button', { className: 'nt-btn', type: 'button', onClick: close, 'aria-label': T('close') }, '×')
        ),

        recoveryControls,
        reminderIO !== 'ready' || !ledgerHealthy[0] ? h('div', null,
          h('p', { className: 'nt-err', role: 'status' }, T(reminderIO==='unsupported'?'remFuture':reminderIO==='loading'?'remChecking':'remLocalOnly')),
          h('button',{className:'nt-btn',type:'button',onClick:checkLedger},T('retry')),
          h(DiagnosticCopy, { T: T, code: 'REMINDER_LOCAL', storage: 'unavailable' })) : null,
        snapshot.state==='empty' ? h('details', { className: 'nt-pv' },
          h('summary', null, T('cfgSample')),
          h('p', { className: 'nt-note' }, T('cfgSession')),
          h(Preview, { T: T, cfg: cloneDefaults(), draft: draftOf(cloneDefaults()), now: now, hideMoney: moneyHidden, isSample: true }))
          : null,
        // 金额区：隐藏时只留统一占位符，不给任何真实数字，也不在提示里复述。
        moneyHidden
          ? h('div', { className: 'nt-amount nt-amount-hid' }, h('span', { className: 'val' }, '•••'))
          : h('div', { className: 'nt-amount' },
            Number.isFinite(r.todayEarn) ? h('span', { className: 'cur' }, '¥') : null,
            h('span', { className: 'val' }, money(r.todayEarn))),

        (!moneyHidden && !r.incomeIssue)
          ? h('div', { className: 'nt-rate' }, capped ? T('capped') : T('perSec', { v: money(r.secPay, 4) }))
          : null,
        h('div', { className: 'nt-sub' }, subLine),
        carried ? h('p', { className:'nt-note' }, T('scheduleServiceDate', { date:tl.serviceDate })) : null,
        tl.previous ? h('p', { className:'nt-note' }, T('schedulePrevious', { date:tl.previous.serviceDate })) : null,
        r.missingHolidayYear ? h('p', { className:'nt-note' }, T('scheduleMissingYear', { year:serviceDate.slice(0,4) })) : null,
        h(EstimateBasis, { T: T, result: r, estimateTitle, salary: trusted ? cfg.salary : '', hideMoney: moneyHidden, onRepair: repairEstimate }),
        h('p', { className: 'nt-note nt-estimate-note' }, T('estimateNote'), ' ', T('recalcNote')),

        r.netSec ? h('div', { className: 'nt-bar' },
          h('div', { className: 'nt-fill', style: { width: Math.round(Math.min(1, r.progress) * 100) + '%' } })) : null,
        r.netSec ? h('div', { className: 'nt-barnote' },
          h('span', null, T('progress', { p: (r.progress * 100).toFixed(1) })),
          h('span', null, r.status === 'rest' ? T('stRest') : r.status === 'off' ? T('finished') : T('remain', { t: clockTxt(Math.ceil(r.untilEnd)) }))
        ) : null,

        h(Timeline, { T: T, cfg: cfg, tl: tl, rest: r.status === 'rest', status: r.status }),
        otLine,
        overtimeControls,

        moneyHidden
          ? h('p', { className: 'nt-hint', style: { margin: '2px 0 0' } }, T('moneyHiddenNote'))
          : h('div', { className: 'nt-meta' },
            h('div', { className: 'cell' },
              h('span', { className: 'k' }, T('dayPay')),
              h('span', { className: 'v' }, currency(r.dayPay))),
            h('div', { className: 'cell' },
              h('span', { className: 'k' }, T('hourPay')),
              h('span', { className: 'v' }, currency(r.hourPay, 1))),
            h('div', { className: 'cell' },
              h('span', { className: 'k' }, T('secPay')),
              h('span', { className: 'v' }, currency(r.secPay, 4)))
          ),

        h('span', { className: 'nt-dot-title' }, T('dots')),
        h('div', { className: 'nt-dots' }, dots),

        h('div', { className: 'nt-foot' },
          !moneyHidden ? h('span', null, T('monthTotal'), ' ', currency(r.monthEarn),
            monthRatio === null ? '' : ' · ' + T('monthRatio', { p: (monthRatio * 100).toFixed(1) })) : null,
          h('span', { className: 'nt-foot-actions' },
            secBtn(T('edit'), 'form', showForm),
            secBtn(T('displayTitle'), 'display', showDisplay),
            secBtn(T('notifyTitle'), 'notify', showNotify),
            secBtn(T('hisTitle'), 'history', showHistory))
        ),

        showForm ? h(Settings, {
          cfg: cfg,
          T: T,
          now: now,
          calendarDay: calendarDay,
          draft: draft,
          setDraft: setDraft,
          errMsg: errMsg,
          saved: savedFlag,
          dirty: dirty,
          hideMoney: moneyHidden,
          maskResetKey: maskResetKey,
          isSample: isSample,
          onEdit: onEdit,
          onSubmit: saveDraft,
          onSetDays: setDayTypes,
          onSchedule: changeSchedule,
          onCancel: discardDraft,
          focusRequest: focusRequest
        }) : null,

        (showDisplay && !showForm) ? h(DisplaySettings, {
          cfg: cfg,
          T: T,
          chipModel: chipModel,
          onChange: applyDisplay
        }) : null,

        (showNotify && !showForm) ? h(NotifySettings, {
          cfg: cfg,
          T: T,
          onChange: applyNotify
        }) : null,
        showHistory && access.business ? h(HistoryPanel,{ T,today:todayKey,hideMoney:moneyHidden,
          refresh:historyRevision + ':' + snapshot.revision,notify:historyChanged }) : null,
        historyError ? h('div',null,h('p',{ className:'nt-err',role:'status' },T('hisStorage')),
          h(DiagnosticCopy,{ T,code:'HISTORY_WRITE',storage:'unavailable' })) : null,
        overtimeError[0]==='otSaveFailed' ? h(DiagnosticCopy,{ T,code:'OVERTIME_WRITE',storage:'unavailable' }) : null
      )
    )

    // 提醒条：独立浮层，胶囊隐藏时也照常出现（否则「下班保护」会被胶囊一起关掉）。
    var reminder = banner
      ? h(Reminder, {
        T: T,
        text: banner.text,
        nt: nt,
        bottom: overlayOffset[0],
        onMeasure: setReminderH,
        onClose: function () { setBanner(null); setReminderH(0) }
      })
      : null

    var toastNode = toast
      ? h(Toast, {
        text: toast.text,
        kind: toast.kind,
        nt: nt,
        bottom: overlayOffset[0],
        extraBottom: toastExtra,
        onMeasure: toastHeight[1]
      })
      : null

    // 首次引导与未保存确认都是浮层，和胶囊是否隐藏无关，必须一直挂在最外层。
    var guide = showGuide
      ? h(Onboard, {
        T: T,
        nt: nt,
        cfg: cfg,
        now: now,
        draftRef:guideDraft,
        onFinish: finishGuide,
        onSkip: skipGuide
      })
      : null

    var leave = askLeave
      ? h(LeaveConfirm, {
        T: T,
        nt: nt,
        onStay: function () { setAskLeave(false); setPending('none') },
        onDiscard: function () { discardDraft(); applySection(pending) },
        onSave: async function () {
          if (await saveDraft()) { applySection(pending) }
          else { setAskLeave(false); setPending('none') }
        }
      })
      : null

    if (mainIO === 'loading') return h('span',{ className:'nt-placeholder','aria-hidden':true },'—')
    if (!access.business && !access.repair) {
      const future = access.reason === 'unsupported'
      return h('div',{ className:'nt-wrap nt-diagnostic','data-nt':nt },
        h('span',{role:'alert'},T(future?'mainFuture':'mainFailed')),
        h('div',{className:'nt-actions'},
          h('button',{className:'nt-btn',type:'button',onClick:refreshConfig},T('retry')),
          h(DiagnosticCopy,{ T,code:future?'CONFIG_UNSUPPORTED':'CONFIG_UNAVAILABLE',storage:access.reason }),
          snapshot.sourceId && mainIO==='ready' ? h('button',{className:'nt-btn',type:'button',onClick:downloadRaw},T('cfgBackup')) : null),
        problem==='faultChanged' ? h('span',{role:'alert'},T(problem)) : null)
    }
    // 一键隐藏：胶囊整体不渲染，只在右下角留一个极小圆点把它们叫回来。
    if (cfg.hidden && !access.repair) {
      return h(React.Fragment, null,
        h('button', {
          className: 'nt-dot-restore',
          ref: chipRef,
          'data-nt': nt,
          type: 'button',
          title: T('showChip'),
          'aria-label': T('showChip'),
          onClick: function () { changeChipVisibility(false) }
        }, h('span', { className: 'nt-dot-icon', 'aria-hidden': 'true' }, '🐮')),
        body,
        reminder,
        toastNode,
        guide,
        leave
      )
    }

    return h('div', { className: 'nt-wrap', 'data-place': cfg.place, 'data-nt': nt }, chip, body, reminder, toastNode, guide, leave)
  }

  return { NiumaTimer, PluginBoundary, DiagnosticContext }
}
