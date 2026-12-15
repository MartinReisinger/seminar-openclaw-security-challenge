// One file of a session's agent for the presenter inspector (read-only, contents as they are).
export default defineEventHandler(async (event) => {
  requirePresenter(event)
  const sessionId = getRouterParam(event, 'sessionId') ?? ''
  const path = getQuery(event).path
  if (typeof path !== 'string' || !path || path.length > 300) throw createError({ statusCode: 400 })
  const file = await useSeminarStore()
    .readFile(sessionId, path)
    .catch(() => {
      throw createError({ statusCode: 502, statusMessage: 'File unavailable' })
    })
  if (!file) throw createError({ statusCode: 404 })
  setResponseHeader(event, 'cache-control', 'no-store')
  return file
})
