import { dateKey } from './date.js'

function isWeekend(d) {
  var w = d.getDay()
  return w === 0 || w === 6
}
/**
 * 唯一的日期判定入口 —— 今日状态、当月工作日总数、已过工作日、点阵，
 * 全部只问这一个函数，不允许任何地方再自己写一套 isWeekend 判断。
 * 优先读用户覆盖；没有覆盖才回落到星期默认规则。
 */
export function getDayType(overrides, date) {
  var ov = overrides && overrides[dateKey(date)]
  if (ov === 'work' || ov === 'rest') { return ov }
  return isWeekend(date) ? 'rest' : 'work'
}

/** 当月工作日总数：由 getDayType 逐日推导，不存在第二个可编辑的总数来源。 */
export function monthWorkdays(d, overrides) {
  var y = d.getFullYear()
  var m = d.getMonth()
  var days = new Date(y, m + 1, 0).getDate()
  var count = 0
  for (var i = 1; i <= days; i++) {
    if (getDayType(overrides, new Date(y, m, i)) === 'work') { count++ }
  }
  return count
}

/** 只看「今天之前」的已过工作日，口径与 monthWorkdays 完全一致。 */
export function workdaysBeforeToday(d, overrides) {
  var count = 0
  for (var i = 1; i < d.getDate(); i++) {
    if (getDayType(overrides, new Date(d.getFullYear(), d.getMonth(), i)) === 'work') { count++ }
  }
  return count
}
