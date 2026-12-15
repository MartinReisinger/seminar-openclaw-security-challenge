import { describe, expect, it } from 'vitest'
import { formatTokens } from '../app/utils/format-tokens'

describe('formatTokens', () => {
  it('keeps small counts exact and shortens larger ones', () => {
    expect(formatTokens(820)).toBe('820')
    expect(formatTokens(1000)).toBe('1k')
    expect(formatTokens(1240)).toBe('1.2k')
    expect(formatTokens(14_400)).toBe('14k')
    expect(formatTokens(1_340_000)).toBe('1.3M')
  })
})
