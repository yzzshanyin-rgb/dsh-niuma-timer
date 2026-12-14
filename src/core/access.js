// Both stores are versioned independently. Only a completed authoritative read can grant access.
export function accessPolicy(snapshot, mainIO, reminderIO) {
  const state = snapshot?.state
  const readable = mainIO === 'ready' && snapshot?.authoritative === true
  const valid = readable && state === 'valid'
  const business = valid || (readable && state === 'empty')
  const localOnly = valid && reminderIO === 'unavailable'
  const reason = mainIO !== 'ready' ? mainIO : state === 'unsupported' ? state :
    ['corrupt','invalid'].includes(state) ? state : business ? null : 'unavailable'
  return { business, valid, reason, money:valid && snapshot.cfg.hideMoney === false,
    repair:readable && ['corrupt','invalid'].includes(state),
    remind:valid && (reminderIO === 'ready' || localOnly), localOnly }
}
