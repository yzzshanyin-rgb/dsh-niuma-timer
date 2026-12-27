import { validDateKey } from './date.js'
import { timelineOf, validBreakDuration, validTime } from './schedule.js'

var DEFAULTS = {
  salary: 12000,
  start: '09:00',
  end: '18:00',
  breakStart: '12:00',
  breakMin: 60,
  // ---- 工作日覆盖：'YYYY-MM-DD' -> 'work' | 'rest'，未记录的日子按星期默认规则 ----
  overrides: {},
  // ---- 首次使用引导：'none'（还没走过）| 'done'（已完成）| 'skipped'（稍后设置） ----
  onboard: 'none',
  // ---- 迷你仪表盘显示设置 ----
  mode: 'full',        // 'mini' | 'full' | 'fun'
  historyEnabled: false,
  hideMoney: false,    // 隐藏所有金额，只留工作进度
  hidden: false,       // 一键隐藏胶囊（留一个极小的恢复点）
  place: 'center',     // 'left' | 'center' | 'right'
  density: 'cozy',     // 'compact' | 'cozy'
  // ---- 外观主题：'auto'（跟随系统）| 'light' | 'dark' | 'mecha' ----
  theme: 'auto',
  fields: {
    amount: true,
    progress: true,
    month: true,
    status: true,
    remain: true,
    rate: false
  },
  // ---- 下班保护（默认全关，三项独立） ----
  notify: {
    preEnd: false,     // 计划下班前提醒一次
    lead: 10,          // 提前几分钟：5 | 10 | 15 | 30
    atEnd: false,      // 到点提醒一次
    overtime: false    // 面板显示距计划下班已过去多久
  }
}

/** 显示模式与字段：顺序即渲染顺序。 */
export var MODES = ['mini', 'full', 'fun']
export var CHIP_FIELDS = {
  mini: ['amount', 'progress'],
  full: ['amount', 'progress', 'month', 'status', 'rate'],
  fun: ['amount', 'remain']
}
export var FIELD_LABELS = {
  amount: 'fieldAmount', progress: 'fieldProgress', month: 'fieldMonth',
  status: 'fieldStatus', remain: 'fieldRemain', rate: 'fieldRate'
}
export var FIELD_HINTS = { status: 'statusHint', remain: 'remainHint', rate: 'rateHint' }
export var MONEY_FIELDS = ['amount', 'month', 'rate']
export var PLACES = ['left', 'center', 'right']
export var DENSITIES = ['compact', 'cozy']
export var THEMES = ['auto', 'light', 'dark', 'mecha', 'glass', 'glass-light', 'glass-dark']
export var LEADS = [5, 10, 15, 30]
var ONBOARD = ['none', 'done', 'skipped']
var OV_KINDS = ['work', 'rest']

/** 合并保存的配置：深拷贝 DEFAULTS（fields / notify 是嵌套对象，不能共享引用）。 */
export function cloneDefaults() {
  var out = {}
  for (var k in DEFAULTS) {
    var v = DEFAULTS[k]
    if (v && typeof v === 'object') {
      out[k] = {}
      for (var f in v) { out[k][f] = v[f] }
    } else {
      out[k] = v
    }
  }
  return out
}
export function oneOf(value, allowed, fallback) {
  return allowed.indexOf(value) >= 0 ? value : fallback
}
export function blankConfig() {
  return Object.assign(cloneDefaults(), { salary: '' })
}

export function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

var configEnums = { mode: MODES, place: PLACES, density: DENSITIES, theme: THEMES, onboard: ONBOARD }

export function configSnapshot(saved, revision, raw, now) {
  var cfg = blankConfig()
  var issues = []
  Object.keys(cfg).forEach(function (key) {
    if (!Object.prototype.hasOwnProperty.call(saved, key)) { return }
    var value = saved[key]
    if (key === 'salary') {
      cfg.salary = validSalary(value) ? Number(value) : ''
      if (!validSalary(value) && !(value === '' && saved.onboard !== 'done')) { issues.push(key) }
    } else if (key === 'breakMin') {
      cfg[key] = validBreakDuration(value) ? Number(value) : ''
      if (cfg[key] === '') { issues.push(key) }
    } else if (key === 'start' || key === 'end' || key === 'breakStart') {
      cfg[key] = validTime(value) || key === 'breakStart' && value === '' ? value : ''
      if (cfg[key] !== value) { issues.push(key) }
    } else if (key === 'overrides') {
      cfg.overrides = readOverrides(value)
      if (!isObject(value) || Object.keys(cfg.overrides).length !== Object.keys(value).length) { issues.push(key) }
    } else if (key === 'fields' || key === 'notify') {
      if (!isObject(value)) { issues.push(key); return }
      Object.keys(cfg[key]).forEach(function (field) {
        if (!Object.prototype.hasOwnProperty.call(value, field)) { return }
        var item = value[field]
        if (field === 'lead' ? LEADS.includes(Number(item)) : typeof item === 'boolean') {
          cfg[key][field] = field === 'lead' ? Number(item) : item
        } else { issues.push(key + '.' + field) }
      })
    } else if (configEnums[key] ? configEnums[key].includes(value) : typeof value === 'boolean') {
      cfg[key] = value
    } else { issues.push(key) }
  })

  if (revision === 0 && saved.onboard !== 'skipped') {
    // Legacy users with valid saved schedules predate the onboarding marker.
    if (!Object.prototype.hasOwnProperty.call(saved, 'start')) { cfg.start = '' }
    if (!Object.prototype.hasOwnProperty.call(saved, 'end')) { cfg.end = '' }
    cfg.onboard = 'done'
  }
  if (cfg.onboard === 'skipped') { cfg.salary = '' }
  var scheduleIssue = cfg.onboard === 'done' ? validateDraft(cfg, now) : ''
  if (scheduleIssue) {
    var field = draftErrorField(scheduleIssue, timelineOf(cfg, now))
    if (!issues.includes(field)) { issues.push(field) }
  }
  var state = issues.length ? 'invalid' : cfg.onboard === 'done' ? 'valid' : 'empty'
  return { cfg: cfg, state: state, revision: revision, issues: issues, raw: raw }
}
function readOverrides(raw) {
  var out = {}
  if (!isObject(raw)) { return out }
  Object.keys(raw).forEach(function (key) {
    if (validDateKey(key) && OV_KINDS.includes(raw[key])) { out[key] = raw[key] }
  })
  return out
}
/** 合并更新：浅合并顶层，嵌套对象逐键合并，避免调用方漏字段时丢设置。 */
export function mergeCfg(base, patch) {
  var next = {}
  var k, f
  for (k in base) {
    var bv = base[k]
    if (bv && typeof bv === 'object') {
      next[k] = {}
      for (f in bv) { next[k][f] = bv[f] }
    } else {
      next[k] = bv
    }
  }
  for (var key in patch) {
    if (!Object.prototype.hasOwnProperty.call(next, key)) { continue }
    var pv = patch[key]
    if (pv && typeof pv === 'object' && next[key] && typeof next[key] === 'object') {
      for (var nk in pv) {
        if (!Object.prototype.hasOwnProperty.call(next[key], nk)) { continue }
        var cur = next[key][nk]
        if (typeof cur === 'boolean') { next[key][nk] = pv[nk] === true }
        else if (typeof cur === 'number') { next[key][nk] = Number(pv[nk]) || 0 }
        else { next[key][nk] = pv[nk] }
      }
    } else {
      next[key] = pv
    }
  }
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'overrides')) {
    // 覆盖表按日期逐键合并：值为 null / 其他非法值等于「恢复默认」。
    var ovSrc = base.overrides && typeof base.overrides === 'object' ? base.overrides : {}
    var ovNext = {}
    var ok
    for (ok in ovSrc) { ovNext[ok] = ovSrc[ok] }
    var ovPatch = patch.overrides && typeof patch.overrides === 'object' ? patch.overrides : {}
    for (ok in ovPatch) {
      if (!validDateKey(ok)) { continue }
      if (OV_KINDS.indexOf(ovPatch[ok]) >= 0) { ovNext[ok] = ovPatch[ok] }
      else { delete ovNext[ok] }
    }
    next.overrides = ovNext
  }
  next.overrides = readOverrides(next.overrides)
  next.onboard = oneOf(next.onboard, ONBOARD, 'none')
  next.mode = oneOf(next.mode, MODES, 'full')
  next.place = oneOf(next.place, PLACES, 'center')
  next.density = oneOf(next.density, DENSITIES, 'cozy')
  next.theme = oneOf(next.theme, THEMES, 'auto')
  next.notify.lead = oneOf(Number(next.notify.lead), LEADS, 10)
  next.notify.preEnd = next.notify.preEnd === true
  next.notify.atEnd = next.notify.atEnd === true
  next.notify.overtime = next.notify.overtime === true
  return next
}
// ---------- 基础设置的草稿模型 ----------
// 基础设置改的是「草稿」，点保存才写盘；显示偏好与下班保护是即时保存。
// 草稿比较只比这五个字段 —— 单位统一成字符串，避免 12000 与 '12000' 打架。
export function draftOf(c) {
  return {
    salary: String(c.salary),
    start: c.start,
    end: c.end,
    breakStart: c.breakStart,
    breakMin: String(c.breakMin),
    ...(c.schedule ? { schedule: c.schedule } : {}),
  }
}

export function sameDraft(a, b) {
  function policy(draft) {
    if (!draft.schedule) return null
    const { dateOverrides, ...setting } = draft.schedule
    return JSON.stringify(setting)
  }
  if (policy(a) !== policy(b)) return false
  return a.salary === b.salary && a.start === b.start && a.end === b.end &&
    a.breakStart === b.breakStart && a.breakMin === b.breakMin
}

export function validSalary(value) {
  return (typeof value === 'number' || typeof value === 'string') &&
    /^\d+(?:\.\d{1,2})?$/.test(String(value)) && Number(value) > 0 && Number(value) <= 10000000
}

/** 返回错误码（对应 i18n 键与需要聚焦的输入框），空串表示通过。 */
export function validateDraft(d, now) {
  if (!validSalary(d.salary)) { return 'salary' }
  return timelineOf(d, now).scheduleIssue
}

export var ERR_KEY = { salary: 'errSalary', time: 'errTime', order: 'errOrder', break: 'errBreak', breakEnd: 'errBreakEnd', breakMin: 'errBreakMin', net: 'errNet' }
var ERR_FOCUS = { salary: 'salary', time: 'start', order: 'start', break: 'breakStart', breakEnd: 'breakMin', breakMin: 'breakMin', net: 'breakMin' }

export function draftErrorField(code, timeline) {
  if (code === 'time') { return timeline.hasStart ? 'end' : 'start' }
  return ERR_FOCUS[code]
}
