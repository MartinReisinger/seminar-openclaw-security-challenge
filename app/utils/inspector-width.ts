export const sessionMinimum = 420
export const dashboardPadding = 24
export const columnGap = 24
export const dividerWidth = 12
export const inspectorMinimum = 256

const reservedWidth = 2 * sessionMinimum + 2 * dashboardPadding + 3 * columnGap + dividerWidth
const dividerOffset = dashboardPadding + columnGap + dividerWidth / 2

export function maximumInspectorWidth(viewport: number) {
  // Stop when either the lists reach their minimum or the handle reaches the center.
  const available = viewport - reservedWidth
  const toCenter = Math.floor(viewport / 2) - dividerOffset
  return Math.max(inspectorMinimum, Math.min(available, toCenter))
}

export function inspectorWidth(requested: number, viewport: number) {
  return Math.max(inspectorMinimum, Math.min(Math.round(requested), maximumInspectorWidth(viewport)))
}
