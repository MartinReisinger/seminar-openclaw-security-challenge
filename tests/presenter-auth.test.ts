import { describe, expect, it } from 'vitest'
import { isPresenterRequestAllowed } from '../server/lib/presenter-auth'

const production = { secret: 'test-only-secret', siteUrl: 'https://seminar.example', allowWithoutSecret: false }

describe('isPresenterRequestAllowed', () => {
  it('accepts requests forwarded by the authenticating proxy', () => {
    const headers = new Headers({
      origin: 'https://seminar.example',
      'x-presenter-auth': 'test-only-secret',
      'remote-user': 'presenter'
    })
    expect(isPresenterRequestAllowed(headers, production)).toBe(true)
  })

  it('rejects a missing or wrong secret and a missing user', () => {
    expect(isPresenterRequestAllowed(new Headers({ 'remote-user': 'presenter' }), production)).toBe(false)
    expect(isPresenterRequestAllowed(new Headers({ 'x-presenter-auth': 'nope', 'remote-user': 'presenter' }), production)).toBe(false)
    expect(isPresenterRequestAllowed(new Headers({ 'x-presenter-auth': 'test-only-secret' }), production)).toBe(false)
  })

  it('rejects cross-site origins', () => {
    const headers = new Headers({ origin: 'https://evil.example', 'x-presenter-auth': 'test-only-secret', 'remote-user': 'm' })
    expect(isPresenterRequestAllowed(headers, production)).toBe(false)
  })

  it('fails closed without a configured secret in production', () => {
    expect(isPresenterRequestAllowed(new Headers({ 'remote-user': 'm' }), { ...production, secret: '' })).toBe(false)
  })

  it('allows local development without a secret', () => {
    const options = { ...production, secret: '', allowWithoutSecret: true }
    expect(isPresenterRequestAllowed(new Headers({ origin: 'http://localhost:3000' }), options)).toBe(true)
  })
})
