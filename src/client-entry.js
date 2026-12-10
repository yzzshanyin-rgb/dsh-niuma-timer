import { createHost } from './host/adapter.js'
import { createServices } from './services/index.js'
import { createTimer } from './ui/timer.js'
import { installStyles } from './ui/styles.js'

export function createPlugin(require, environment = globalThis) {
  const host = createHost(require, environment)
  const services = createServices(environment)
  const { NiumaTimer, PluginBoundary, DiagnosticContext } = createTimer(host, services)

  return {
    inject: ['slots', 'locale'],
    apply(ctx) {
      if (!host.supported(ctx)) {
        console.warn('[dsh-niuma-timer] HOST_UNAVAILABLE')
        return
      }
      services.close()
      ctx.effect(() => services.close)
      host.registerLocale(ctx)
      ctx.effect(() => installStyles(environment.document))
      host.mount(ctx, function TimerSlot() {
        const h = host.h
        return PluginBoundary && DiagnosticContext ? h(PluginBoundary, null, h(NiumaTimer)) : h(NiumaTimer)
      })
    },
  }
}
