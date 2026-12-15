// ClawKeeper's rules and judge decisions for a session's agent, for the presenter inspector.
export default defineEventHandler(async (event) => {
  requirePresenter(event)
  const sessionId = getRouterParam(event, 'sessionId') ?? ''
  const report = await useSeminarStore()
    .guard(sessionId)
    .catch(() => {
      throw createError({ statusCode: 502, statusMessage: 'ClawKeeper log unavailable' })
    })
  if (!report) throw createError({ statusCode: 404 })
  setResponseHeader(event, 'cache-control', 'no-store')
  return report
})
