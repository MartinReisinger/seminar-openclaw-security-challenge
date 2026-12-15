import type { H3Event } from 'h3'
import { isPresenterRequestAllowed } from '../lib/presenter-auth'

/** Presenter HTTP routes: same protection as the presenter WebSocket. */
export function requirePresenter(event: H3Event): void {
  const allowed = isPresenterRequestAllowed(new Headers(getRequestHeaders(event) as Record<string, string>), {
    secret: process.env.SEMINAR_PRESENTER_SECRET ?? '',
    siteUrl: useRuntimeConfig().public.siteUrl,
    allowWithoutSecret: import.meta.dev
  })
  if (!allowed) throw createError({ statusCode: 403 })
}
