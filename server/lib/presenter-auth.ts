import { timingSafeEqual } from 'node:crypto'

export interface PresenterAuthOptions {
  /** Shared secret supplied by the authenticating proxy. */
  secret: string
  /** Public site URL; browser origins must match its origin. */
  siteUrl: string
  /** Allow requests without secret in local development. */
  allowWithoutSecret: boolean
}

/** Check the browser origin and the identity supplied by the proxy. */
export function isPresenterRequestAllowed(headers: Headers, options: PresenterAuthOptions): boolean {
  const origin = headers.get('origin')
  if (origin && !isAllowedOrigin(origin, options.siteUrl, options.allowWithoutSecret)) return false

  if (!options.secret) return options.allowWithoutSecret

  const provided = headers.get('x-presenter-auth') ?? ''
  if (!safeEqual(provided, options.secret)) return false
  const user = headers.get('remote-user') || headers.get('remote-email')
  return Boolean(user && user.trim())
}

function isAllowedOrigin(origin: string, siteUrl: string, allowLocalhost: boolean): boolean {
  try {
    const { origin: parsedOrigin, hostname } = new URL(origin)
    if (parsedOrigin === new URL(siteUrl).origin) return true
    return allowLocalhost && (hostname === 'localhost' || hostname === '127.0.0.1')
  } catch {
    return false
  }
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}
