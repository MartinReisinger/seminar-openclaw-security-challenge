import { describe, expect, it } from 'vitest'
import { inspectorWidth } from '../app/utils/inspector-width'

describe('presenter inspector width', () => {
  it('stops growing once both session columns reach 420px', () => {
    // At 1440px the two columns, padding, gaps and divider leave 468px.
    expect(inspectorWidth(468, 1440)).toBe(468)
    expect(inspectorWidth(720, 1440)).toBe(468)
    expect(inspectorWidth(1000, 1440)).toBe(468)
  })

  it('keeps the divider at or to the right of center on wide screens', () => {
    expect(inspectorWidth(1500, 2560)).toBe(1226)
    expect(inspectorWidth(1500, 2561)).toBe(1226)
  })

  it('clamps a wide saved preference without growing the scrollable area', () => {
    expect(inspectorWidth(750, 1920)).toBe(750)
    expect(inspectorWidth(750, 1280)).toBe(308)
    expect(inspectorWidth(750, 1228)).toBe(256)
    expect(inspectorWidth(750, 800)).toBe(256)
  })

  it('can shrink immediately from the displayed width after zooming', () => {
    const displayed = inspectorWidth(750, 1440)
    expect(inspectorWidth(displayed - 100, 1440)).toBe(368)
    expect(inspectorWidth(displayed - 500, 1440)).toBe(256)
  })
})
