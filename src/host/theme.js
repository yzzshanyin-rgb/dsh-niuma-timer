import { oneOf, THEMES } from '../core/config.js'

// ---------- 外观主题 ----------
// 这里只把偏好解析成 'light' / 'dark'，具体颜色全交给 CSS 令牌；
// 组件自己不判断主题，只把结果写到根节点的 data-nt 上。
export function systemPrefersDark() {
  try {
    if (typeof window === 'undefined' || !window.matchMedia) { return false }
    return window.matchMedia('(prefers-color-scheme: dark)').matches === true
  } catch (e) { return false }
}

export function resolveTheme(theme, sysDark) {
  var t = oneOf(theme, THEMES, 'auto')
  if (t === 'auto') { return sysDark === true ? 'dark' : 'light' }
  return t
}
