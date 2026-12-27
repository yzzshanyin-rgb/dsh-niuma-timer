// Static curved-bevel SVG displacement lens for Apple Liquid Glass themes.
// Zero rAF loops, zero timers, zero WebGL: generates a 0.5x SDF normal map only
// when the glass theme is active and element dimensions change by >= 4px.

function supportsSvgBackdrop() {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false
    var ua = navigator?.userAgent || ''
    return /(?:Chrome|Chromium|Edg|Electron)\//.test(ua) && !/Firefox\//.test(ua)
  } catch { return false }
}

function reducedMotionQuery() {
  try {
    return typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
  } catch { return null }
}

// Center ~80% stays neutral (128,128) so body text stays 100% sharp; only the
// outer convex glass bezel refracts background content softly inward.
export function buildLensMap(width, height, radius, edgeWidth) {
  if (typeof document === 'undefined' || width < 16 || height < 16) return null
  var scale = Math.min(0.5, 280 / Math.max(width, height))
  var cw = Math.max(16, Math.round(width * scale))
  var ch = Math.max(16, Math.round(height * scale))
  var r = Math.min(radius * scale, cw / 2, ch / 2)
  var edge = Math.max(2, edgeWidth * scale)
  var canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  var ctx = canvas.getContext && canvas.getContext('2d')
  if (!ctx) return null
  var image = ctx.createImageData(cw, ch)
  var data = image.data
  var hw = cw / 2
  var hh = ch / 2
  for (var y = 0; y < ch; y++) {
    for (var x = 0; x < cw; x++) {
      var px = Math.abs(x + 0.5 - hw) - (hw - r)
      var py = Math.abs(y + 0.5 - hh) - (hh - r)
      var ox = px > 0 ? px : 0
      var oy = py > 0 ? py : 0
      var distIn = -(Math.hypot(ox, oy) + Math.min(px > py ? px : py, 0) - r)
      var dx = 0
      var dy = 0
      if (distIn >= 0 && distIn < edge) {
        var t = 1 - distIn / edge
        var mag = Math.pow(t, 1.85)
        var nx = 0
        var ny = 0
        if (ox > 0 || oy > 0) {
          var len = Math.hypot(ox, oy) || 1
          nx = (ox / len) * (x + 0.5 >= hw ? 1 : -1)
          ny = (oy / len) * (y + 0.5 >= hh ? 1 : -1)
        } else if (px > py) {
          nx = x + 0.5 >= hw ? 1 : -1
        } else {
          ny = y + 0.5 >= hh ? 1 : -1
        }
        dx = nx * mag
        dy = ny * mag
      }
      var idx = (y * cw + x) * 4
      data[idx] = Math.round(128 + dx * 127)
      data[idx + 1] = Math.round(128 + dy * 127)
      data[idx + 2] = 128
      data[idx + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

function filterNode(id, href, w, h, strength, chromatic) {
  if (!href) return ''
  if (!chromatic) {
    return '<filter id="' + id + '" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">' +
      '<feImage href="' + href + '" x="0" y="0" width="' + w + '" height="' + h + '" preserveAspectRatio="none" result="map"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + strength + '" xChannelSelector="R" yChannelSelector="G"/>' +
      '</filter>'
  }
  return '<filter id="' + id + '" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">' +
    '<feImage href="' + href + '" x="0" y="0" width="' + w + '" height="' + h + '" preserveAspectRatio="none" result="map"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + (strength * 1.1) + '" xChannelSelector="R" yChannelSelector="G" result="dR"/>' +
    '<feColorMatrix in="dR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="R"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + strength + '" xChannelSelector="R" yChannelSelector="G" result="dG"/>' +
    '<feColorMatrix in="dG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="G"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + (strength * 0.9) + '" xChannelSelector="R" yChannelSelector="G" result="dB"/>' +
    '<feColorMatrix in="dB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="B"/>' +
    '<feBlend in="R" in2="G" mode="screen" result="RG"/>' +
    '<feBlend in="RG" in2="B" mode="screen"/>' +
    '</filter>'
}

export function useLiquidLens(React, nt, chipRef, open) {
  var isGlass = nt === 'glass-light' || nt === 'glass-dark'
  React.useLayoutEffect(function () {
    if (!isGlass || !supportsSvgBackdrop()) return undefined
    var mq = reducedMotionQuery()
    var svg = null
    var observer = null
    var last = { pw: 0, ph: 0, cw: 0, ch: 0 }
    var active = { panel: false, chip: false }
    var chromatic = nt === 'glass-light'

    function clearUrls() {
      var wrap = chipRef.current && chipRef.current.closest('.nt-wrap')
      if (wrap) wrap.style.removeProperty('--nt-lg-chip-url')
      var layer = document.querySelector('.nt-layer[data-nt^="glass-"]')
      if (layer) layer.style.removeProperty('--nt-lg-panel-url')
    }

    function teardown() {
      if (observer) { observer.disconnect(); observer = null }
      if (svg) { svg.remove(); svg = null }
      clearUrls()
      last = { pw: 0, ph: 0, cw: 0, ch: 0 }
      active = { panel: false, chip: false }
    }

    function update() {
      if (mq && mq.matches) { teardown(); return }
      var chip = chipRef.current
      var panel = open ? document.querySelector('.nt-layer[data-nt^="glass-"] .nt-panel') : null
      var cr = chip ? chip.getBoundingClientRect() : null
      var pr = panel ? panel.getBoundingClientRect() : null
      var cw = cr ? Math.round(cr.width) : 0
      var ch = cr ? Math.round(cr.height) : 0
      var pw = pr ? Math.round(pr.width) : 0
      var ph = pr ? Math.round(pr.height) : 0
      var chipChanged = cw >= 16 && ch >= 16 && (Math.abs(cw - last.cw) >= 4 || Math.abs(ch - last.ch) >= 4)
      var panelChanged = pw >= 16 && ph >= 16 && (Math.abs(pw - last.pw) >= 4 || Math.abs(ph - last.ph) >= 4)
      var panelClosed = !panel && active.panel
      if (!chipChanged && !panelChanged && !panelClosed) return

      if (!svg) {
        svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        svg.setAttribute('data-dsh-niuma-glass', '')
        svg.setAttribute('aria-hidden', 'true')
        svg.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none;overflow:hidden'
        document.body.appendChild(svg)
      }
      var defs = ''
      if (cw >= 16 && ch >= 16) {
        var chipHref = buildLensMap(cw, ch, ch / 2, Math.min(11, ch * 0.42))
        if (chipHref) {
          defs += filterNode('nt-lg-chip', chipHref, cw, ch, 22, chromatic)
          last.cw = cw; last.ch = ch; active.chip = true
          var wrap = chip.closest('.nt-wrap')
          if (wrap) wrap.style.setProperty('--nt-lg-chip-url', 'url(#nt-lg-chip)')
        }
      }
      if (pw >= 16 && ph >= 16) {
        var panelHref = buildLensMap(pw, ph, 24, 18)
        if (panelHref) {
          defs += filterNode('nt-lg-panel', panelHref, pw, ph, 26, chromatic)
          last.pw = pw; last.ph = ph; active.panel = true
          var layer = panel.closest('.nt-layer')
          if (layer) layer.style.setProperty('--nt-lg-panel-url', 'url(#nt-lg-panel)')
        }
      } else {
        last.pw = 0; last.ph = 0; active.panel = false
        var existingLayer = document.querySelector('.nt-layer[data-nt^="glass-"]')
        if (existingLayer) existingLayer.style.removeProperty('--nt-lg-panel-url')
      }
      svg.innerHTML = defs ? '<defs>' + defs + '</defs>' : ''
    }

    function setup() {
      if (mq && mq.matches) { teardown(); return }
      update()
      if (typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(function () { update() })
        if (chipRef.current) observer.observe(chipRef.current)
        var panel = open ? document.querySelector('.nt-layer[data-nt^="glass-"] .nt-panel') : null
        if (panel) observer.observe(panel)
      }
    }

    setup()
    var onMotion = function () { if (mq && mq.matches) teardown(); else setup() }
    if (mq) {
      if (mq.addEventListener) mq.addEventListener('change', onMotion)
      else if (mq.addListener) mq.addListener(onMotion)
    }
    return function () {
      if (mq) {
        if (mq.removeEventListener) mq.removeEventListener('change', onMotion)
        else if (mq.removeListener) mq.removeListener(onMotion)
      }
      teardown()
    }
  }, [isGlass, nt, open, chipRef])
}
