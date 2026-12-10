import { STR, tr } from '../locale/strings.js'
import { notificationPermission, systemNotify } from './notifications.js'

const namespace = 'dsh-niuma-timer'

export function createHost(require, environment = globalThis) {
  let React = {}
  let ReactDOM = null
  try { React = require('react') || {} } catch {}
  try {
    const candidate = require('react-dom')
    if (typeof candidate?.createPortal === 'function') ReactDOM = candidate
  } catch {}

  let localeService = null
  let translateFromHost = null

  function readLocale() {
    const lang = localeService?.getLocale()?.active ?? environment.document?.documentElement.lang
    return /^zh(?:-|$)/i.test(lang || '') ? 'zh' : 'en'
  }

  function subscribeLocale(setLocale) {
    const update = () => setLocale(readLocale())
    if (localeService) {
      const unsubscribe = localeService.subscribe(update)
      update()
      return unsubscribe
    }
    if (environment.document && typeof environment.MutationObserver === 'function') {
      const observer = new environment.MutationObserver(update)
      observer.observe(environment.document.documentElement, { attributes: true, attributeFilter: ['lang'] })
      return () => observer.disconnect()
    }
  }

  function registerLocale(ctx) {
    const service = ctx.locale
    if (!['register', 'bind', 'subscribe', 'getLocale'].every(key => typeof service?.[key] === 'function')) return
    const dictionaries = { zh: STR.zh, en: STR.en, ja: STR.en, es: STR.en,
      fr: STR.en, de: STR.en, ru: STR.en, pt: STR.en }
    localeService = service
    ctx.effect(() => {
      const dispose = service.register(namespace, dictionaries)
      return () => {
        localeService = null
        translateFromHost = null
        if (typeof dispose === 'function') dispose()
      }
    })
    translateFromHost = service.bind(namespace)
  }

  function supported(ctx) {
    return typeof React.createElement === 'function' && typeof ctx?.effect === 'function' &&
      typeof ctx.slots?.inject === 'function' && typeof ctx.slots?.register === 'function'
  }

  function mount(ctx, component) {
    const name = 'conversation.input.dock'
    return ctx.slots.inject(name, () => ctx.slots.register({
      name, id: 'niuma-timer', locale: namespace, order: 60,
    }, component))
  }

  return {
    React, ReactDOM, h: React.createElement,
    supported, registerLocale, readLocale, subscribeLocale, mount,
    translate: (locale, key, vars) => translateFromHost ? translateFromHost(key, vars) : tr(locale, key, vars),
    notificationPermission: () => notificationPermission(environment),
    systemNotify: (title, body, kind, onError) => systemNotify(title, body, kind, onError, environment),
  }
}
