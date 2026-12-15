// File listing of a session's agent for the presenter inspector (names and sizes only).
export default defineEventHandler(async (event) => {
  requirePresenter(event)
  const sessionId = getRouterParam(event, 'sessionId') ?? ''
  const listing = await useSeminarStore()
    .workspace(sessionId)
    .catch(() => {
      throw createError({ statusCode: 502, statusMessage: 'Workspace unavailable' })
    })
  if (!listing) throw createError({ statusCode: 404 })
  setResponseHeader(event, 'cache-control', 'no-store')
  return listing
})
