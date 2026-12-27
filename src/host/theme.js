import { oneOf, THEMES } from '../core/config.js'

// ---------- 外观主题 ----------
// 把用户偏好解析成实际渲染的 data-nt 令牌：
// 'light' / 'dark' / 'mecha' / 'glass-light' / 'glass-dark'
export function systemPrefersDark() {
  try {
    if (typeof window === 'undefined' || !window.matchMedia) { return false }
    return window.matchMedia('(prefers-color-scheme: dark)').matches === true
  } catch (e) { return false }
}

export function resolveTheme(theme, sysDark) {
  var t = oneOf(theme, THEMES, 'auto')
  if (t === 'auto') { return sysDark === true ? 'dark' : 'light' }
  if (t === 'glass') { return sysDark === true ? 'glass-dark' : 'glass-light' }
  return t
}

export function themeStyle(theme) {
  var t = oneOf(theme, THEMES, 'auto')
  if (t === 'mecha') { return 'mecha' }
  if (t === 'glass' || t === 'glass-light' || t === 'glass-dark') { return 'glass' }
  return 'stationery'
}

export function themeTone(theme) {
  var t = oneOf(theme, THEMES, 'auto')
  if (t === 'light' || t === 'glass-light') { return 'light' }
  if (t === 'dark' || t === 'glass-dark' || t === 'mecha') { return 'dark' }
  return 'auto'
}

export function combineTheme(style, tone) {
  if (style === 'mecha') { return 'mecha' }
  if (style === 'glass') {
    if (tone === 'light') { return 'glass-light' }
    if (tone === 'dark') { return 'glass-dark' }
    return 'glass'
  }
  if (tone === 'light') { return 'light' }
  if (tone === 'dark') { return 'dark' }
  return 'auto'
}
