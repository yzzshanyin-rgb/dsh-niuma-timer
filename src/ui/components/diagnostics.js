import { tr } from '../../locale/strings.js'

export function createDiagnostics({ React, h, ReactDOM }, version, environment = globalThis) {
  var DiagnosticContext = React.createContext ? React.createContext(null) : null

  function diagnosticData(code, storage, retries) {
    var errorCodes = ['RENDER_FAILED', 'LAYOUT_OBSERVER', 'CONFIG_UNAVAILABLE', 'CONFIG_UNSUPPORTED', 'OVERTIME_WRITE', 'REMINDER_LOCAL', 'HISTORY_WRITE']
    return {
      pluginVersion: version,
      hostVersion: null,
      platform: typeof environment.navigator === 'object' && /\bElectron\//.test(environment.navigator.userAgent) ? 'desktop' : 'web',
      capabilities: { portal: !!ReactDOM, resizeObserver: typeof environment.ResizeObserver === 'function',
        indexedDB: typeof environment.indexedDB !== 'undefined', broadcastChannel: typeof environment.BroadcastChannel === 'function' },
      storage: ['unknown', 'available', 'unavailable', 'unsupported'].includes(storage) ? storage : 'unknown',
      errorCode: errorCodes.includes(code) ? code : 'UNKNOWN',
      retryCount: Number.isSafeInteger(retries) && retries >= 0 ? retries : 0
    }
  }

  function DiagnosticCopy(props) {
    var state = React.useState('')
    var status = state[0], setStatus = state[1]
    var field = React.useRef(null)
    React.useLayoutEffect(function () {
      if (status === 'select' && field.current) { field.current.focus(); field.current.select() }
    }, [status])
    var text = JSON.stringify(diagnosticData(props.code, props.storage, props.retries), null, 2)
    async function copy() {
      try { await navigator.clipboard.writeText(text); setStatus('copied') }
      catch (e) { setStatus('select') }
    }
    return h(React.Fragment, null,
      h('button', { className: 'nt-btn', type: 'button', onClick: copy }, props.T('diagCopy')),
      status === 'copied' ? h('span', { role: 'status' }, props.T('diagCopied')) : null,
      status === 'select' ? h('textarea', { value: text, readOnly: true, 'aria-label': props.T('diagCopy'),
        rows: 4, ref: field }) : null)
  }

  function layoutDiagnostics() {
    return DiagnosticContext ? React.useContext(DiagnosticContext) : null
  }
  var PluginBoundary = React.Component ? class extends React.Component {
    constructor(props) {
      super(props)
      this.state = { errorCode: '', retryCount: 0 }
      this.lastRetry = -Infinity
      this.report = code => this.setState({ errorCode: code })
      this.retry = () => {
        var now = performance.now()
        if (now - this.lastRetry < 1000) { return }
        this.lastRetry = now
        this.setState(previous => ({ errorCode: '', retryCount: previous.retryCount + 1 }))
      }
    }
    static getDerivedStateFromError() { return { errorCode: 'RENDER_FAILED' } }
    render() {
      var state = this.state
      if (!state.errorCode) {
        return h(DiagnosticContext.Provider, { value: this.report }, this.props.children)
      }
      // The fallback avoids reading any user settings or invoking the host locale service.
      var locale = /^zh(?:-|$)/i.test(document.documentElement.lang) ? 'zh' : 'en'
      var T = function (key) { return tr(locale, key) }
      return h('div', { className: 'nt-wrap nt-diagnostic', 'data-nt': 'light' },
        h('span', { role: 'alert' }, T('diagUnavailable')),
        h('button', { className: 'nt-btn', type: 'button', onClick: this.retry }, T('cfgRetry')),
        h(DiagnosticCopy, { T: T, code: state.errorCode, storage: 'unknown', retries: state.retryCount }))
    }
  } : null

  return { PluginBoundary, DiagnosticContext, DiagnosticCopy, layoutDiagnostics, diagnosticData }
}
