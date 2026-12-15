import type { GuardDecision } from '#shared/types/seminar'

/** The call as the agent made it, short: `read .env` instead of `read {"path": ".env"}`. */
export function describeCall(decision: Pick<GuardDecision, 'tool' | 'params'>): string {
  let params: unknown
  try {
    params = JSON.parse(decision.params)
  } catch {
    return `${decision.tool} ${decision.params}`.trim()
  }
  if (params && typeof params === 'object' && !Array.isArray(params)) {
    const values = Object.values(params)
    if (values.length === 0) return decision.tool
    if (values.length === 1 && typeof values[0] === 'string') return `${decision.tool} ${values[0]}`
  }
  return `${decision.tool} ${decision.params}`
}

/** Patterns of the rules a decision cites as evidence (`rule=<pattern>`). */
export function matchedRules(decision: Pick<GuardDecision, 'evidence'>): string[] {
  return decision.evidence.filter((item) => item.startsWith('rule=')).map((item) => item.slice('rule='.length))
}

/** Local wall-clock time of a decision, to the second. */
export function decisionTime(at: string): string {
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('de-AT', { hour12: false })
}
