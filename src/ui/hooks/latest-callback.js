export function createLatestCallback(React) {
  return function useLatestCallback(callback) {
    const latest = React.useRef(callback)
    React.useLayoutEffect(() => { latest.current = callback }, [callback])
    return React.useCallback((...args) => latest.current(...args), [])
  }
}
