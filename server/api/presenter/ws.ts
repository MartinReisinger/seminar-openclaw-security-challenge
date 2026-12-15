import { isPresenterRequestAllowed } from '../../lib/presenter-auth'

export default defineWebSocketHandler({
  upgrade(request) {
    const allowed = isPresenterRequestAllowed(request.headers, {
      secret: process.env.SEMINAR_PRESENTER_SECRET ?? '',
      siteUrl: useRuntimeConfig().public.siteUrl,
      allowWithoutSecret: import.meta.dev
    })
    if (!allowed) return new Response('Forbidden', { status: 403 })
  },
  open(peer) {
    usePresenterSocketHub().open(peer)
  },
  message(peer, message) {
    usePresenterSocketHub().message(peer, message.text())
  },
  close(peer) {
    usePresenterSocketHub().close(peer)
  },
  error(peer) {
    usePresenterSocketHub().close(peer)
  }
})
