export function notificationPermission(environment = globalThis) {
  try {
    if (typeof environment.Notification === 'function') {
      var keys = {
        granted: 'permissionGranted',
        default: 'permissionDefault',
        denied: 'permissionDenied'
      }
      return keys[environment.Notification.permission] || 'permissionUnavailable'
    }
  } catch (e) { /* 当前宿主没有可用的通知接口 */ }
  return 'permissionUnavailable'
}

export function systemNotify(title, body, kind, onError, environment = globalThis) {
  if (notificationPermission(environment) !== 'permissionGranted') { return false }
  try {
    var n = new environment.Notification(title, { body: body, tag: 'dsh-niuma-timer-' + kind })
    if (onError) { n.onerror = onError }
    if (typeof n.close === 'function') {
      environment.setTimeout(function () { try { n.close() } catch (e) { /* 已关闭 */ } }, 8000)
    }
    return true
  } catch (e) { return false }
}
