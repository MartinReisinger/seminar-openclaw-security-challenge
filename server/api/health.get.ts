// Liveness probe for the container healthcheck; reveals nothing about sessions.
export default defineEventHandler(() => ({ ok: true }))
