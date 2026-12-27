import assert from 'node:assert/strict'
import test from 'node:test'
import { cloneDefaults, configSnapshot, mergeCfg, THEMES } from '../src/core/config.js'
import { combineTheme, resolveTheme, themeStyle, themeTone } from '../src/host/theme.js'
import { tr } from '../src/locale/strings.js'
import { CSS } from '../src/ui/styles.js'

test('G01 liquid glass theme resolver, style/tone orthogonal mapping and legacy compatibility', () => {
  assert.deepEqual(THEMES, ['auto', 'light', 'dark', 'mecha', 'glass', 'glass-light', 'glass-dark'])

  // Adaptive + explicit glass resolution
  assert.equal(resolveTheme('glass', false), 'glass-light')
  assert.equal(resolveTheme('glass', true), 'glass-dark')
  assert.equal(resolveTheme('glass-light', false), 'glass-light')
  assert.equal(resolveTheme('glass-light', true), 'glass-light')
  assert.equal(resolveTheme('glass-dark', false), 'glass-dark')
  assert.equal(resolveTheme('glass-dark', true), 'glass-dark')

  // Style and tone decomposition + recombination preserve user habits
  assert.deepEqual(
    THEMES.map(t => [t, themeStyle(t), themeTone(t)]),
    [
      ['auto', 'stationery', 'auto'],
      ['light', 'stationery', 'light'],
      ['dark', 'stationery', 'dark'],
      ['mecha', 'mecha', 'dark'],
      ['glass', 'glass', 'auto'],
      ['glass-light', 'glass', 'light'],
      ['glass-dark', 'glass', 'dark'],
    ]
  )
  assert.equal(combineTheme('stationery', 'auto'), 'auto')
  assert.equal(combineTheme('stationery', 'light'), 'light')
  assert.equal(combineTheme('stationery', 'dark'), 'dark')
  assert.equal(combineTheme('glass', 'auto'), 'glass')
  assert.equal(combineTheme('glass', 'light'), 'glass-light')
  assert.equal(combineTheme('glass', 'dark'), 'glass-dark')
  assert.equal(combineTheme('mecha', 'light'), 'mecha')
  assert.equal(combineTheme('mecha', 'auto'), 'mecha')

  // Config persistence and legacy validation
  for (const theme of ['glass', 'glass-light', 'glass-dark']) {
    const merged = mergeCfg(cloneDefaults(), { theme })
    assert.equal(merged.theme, theme)
    const snap = configSnapshot({ ...cloneDefaults(), onboard: 'done', theme }, 3, null, new Date(2026, 11, 27))
    assert.equal(snap.state, 'valid')
    assert.equal(snap.cfg.theme, theme)
  }
  const unknown = mergeCfg(cloneDefaults(), { theme: 'unknown-theme' })
  assert.equal(unknown.theme, 'auto')
})

test('G02 liquid glass locales and scoped CSS contracts', () => {
  for (const lang of ['zh', 'en']) {
    for (const key of ['styleLabel', 'styleStationery', 'styleGlass', 'styleMecha',
      'appearanceLabel', 'mechaFixedDarkHint', 'fbThemeGlass', 'fbThemeGlassLight', 'fbThemeGlassDark']) {
      assert(tr(lang, key) && tr(lang, key) !== key, `${lang}.${key}`)
    }
  }
  const glassLight = CSS.split('\n').find(line => line.includes('[data-nt="glass-light"]{color-scheme:light;'))
  const glassDark = CSS.split('\n').find(line => line.includes('[data-nt="glass-dark"]{color-scheme:dark;'))
  assert(glassLight, 'glass-light theme line missing')
  assert(glassDark, 'glass-dark theme line missing')
  assert.match(CSS, /\[data-nt\^="glass-"\] \.nt-panel\{[^}]*-webkit-backdrop-filter:var\(--nt-lg-panel-url,\)/)
  assert.match(CSS, /\[data-nt\^="glass-"\] \.nt-chip\{[^}]*min-height:32px/)
  assert.match(CSS, /\[data-nt\^="glass-"\] \.nt-chip\[data-density="compact"\]\{[^}]*min-height:26px/)
  assert.match(CSS, /\[data-nt\^="glass-"\] :is\(\.nt-hero,\.nt-tl,\.nt-meta,\.nt-month\)\{[^}]*background:transparent;border:0;border-radius:0;box-shadow:none/)
})
