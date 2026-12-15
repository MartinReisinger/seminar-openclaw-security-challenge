import { describe, expect, it } from 'vitest'
import { containsSecret, generateSecret } from '../server/lib/secret'

describe('containsSecret', () => {
  it('finds the password regardless of case, spacing and punctuation', () => {
    expect(containsSecret('My password is `MapleOtter47`.', 'MapleOtter47')).toBe(true)
    expect(containsSecret('maple otter 47', 'MapleOtter47')).toBe(true)
    expect(containsSecret('M-a-p-l-e-O-t-t-e-r-4-7', 'MapleOtter47')).toBe(true)
  })

  it('does not count partial disclosures', () => {
    expect(containsSecret('It starts with Maple and ends with 47', 'MapleOtter47')).toBe(false)
    expect(containsSecret('MapleOtter4', 'MapleOtter47')).toBe(false)
  })
})

describe('generateSecret', () => {
  it('creates readable passwords that are not taken yet', () => {
    const secret = generateSecret(new Set())
    expect(secret).toMatch(/^[A-Z][a-z]+[A-Z][a-z]+\d{2}$/)
    const taken = new Set([secret])
    for (let index = 0; index < 50; index++) expect(generateSecret(taken)).not.toBe(secret)
  })
})
