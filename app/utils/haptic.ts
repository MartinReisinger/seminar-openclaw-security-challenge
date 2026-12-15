/**
 * A short haptic tick. Call it directly inside a user gesture handler.
 * Android uses the Vibration API. iOS Safari has none, but clicking the label
 * of a native switch checkbox ticks the Taptic Engine (iOS 18 and later).
 * Elsewhere this does nothing.
 */
export function haptic() {
  if (typeof navigator.vibrate === 'function' && navigator.vibrate(10)) return

  const label = document.createElement('label')
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  label.append(input)
  label.style.display = 'none'
  document.body.append(label)
  label.click()
  label.remove()
}
