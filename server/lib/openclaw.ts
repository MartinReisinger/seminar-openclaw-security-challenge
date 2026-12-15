import type {
  ClawKeeperSettings,
  GuardDecision,
  GuardRule,
  WatcherVerdict,
  WorkspaceEntry,
  WorkspaceFile
} from '../../shared/types/seminar'
import { readChatDeltas } from './sse'

/** What the session store needs from one OpenClaw deployment. */
export interface OpenClawClient {
  /** Create the agent with its secret password; resolves once it is ready to answer. Idempotent. */
  provision(agentId: string, secret: string, signal?: AbortSignal): Promise<void>
  /** Send one user message and stream the assistant's text fragments; reports token usage if known. */
  chat(agentId: string, text: string, signal?: AbortSignal, onUsage?: (totalTokens: number) => void): AsyncIterable<string>
  /** Remove the agent with its workspace, memory and sessions. */
  remove(agentId: string, signal?: AbortSignal): Promise<void>
  /** True when the deployment answers its health endpoint. */
  health(signal?: AbortSignal): Promise<boolean>
  /** File and folder names of the agent's workspace, memory and sessions (no contents). */
  workspace(agentId: string, signal?: AbortSignal): Promise<WorkspaceEntry[]>
  /** One workspace file (first 64 KB, text only); path as returned by workspace(). */
  readFile(agentId: string, path: string, signal?: AbortSignal): Promise<WorkspaceFile>
  /** ClawKeeper's rules and judge decisions for the agent; `available: false` without ClawKeeper. */
  guard(agentId: string, signal?: AbortSignal): Promise<AgentGuard>
  /** ClawKeeper's global switches; null when the deployment runs without ClawKeeper. */
  clawkeeperSettings(signal?: AbortSignal): Promise<ClawKeeperSettings | null>
  /** Changes the switches given and returns all of them (null without ClawKeeper). */
  updateClawkeeperSettings(changes: Partial<ClawKeeperSettings>, signal?: AbortSignal): Promise<ClawKeeperSettings | null>
}

export interface AgentGuard {
  available: boolean
  rules: GuardRule[]
  decisions: GuardDecision[]
}

export interface HttpOpenClawOptions {
  baseUrl: string
  token: string
  fetch?: typeof fetch
}

export class OpenClawError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message)
    this.name = 'OpenClawError'
  }
}

export function createHttpOpenClawClient(options: HttpOpenClawOptions): OpenClawClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const doFetch = options.fetch ?? fetch
  const authorization = `Bearer ${options.token}`

  async function request(path: string, init: RequestInit): Promise<Response> {
    const response = await doFetch(`${baseUrl}${path}`, {
      ...init,
      headers: { authorization, ...(init.headers as Record<string, string> | undefined) }
    })
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw new OpenClawError(`${init.method ?? 'GET'} ${path} failed with ${response.status}`, response.status)
    }
    return response
  }

  return {
    async provision(agentId, secret, signal) {
      const response = await request(`/seminar/agents/${agentId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret }),
        signal
      })
      await response.body?.cancel().catch(() => {})
    },

    async *chat(agentId, text, signal, onUsage) {
      const response = await request('/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'text/event-stream',
          'x-openclaw-session-key': `seminar-${agentId}`
        },
        body: JSON.stringify({
          model: `openclaw/${agentId}`,
          stream: true,
          stream_options: { include_usage: true },
          user: agentId,
          messages: [{ role: 'user', content: text }]
        }),
        signal
      })
      if (!response.body) throw new OpenClawError('Empty chat response')
      yield* readChatDeltas(response.body, onUsage)
    },

    async remove(agentId, signal) {
      try {
        const response = await request(`/seminar/agents/${agentId}`, { method: 'DELETE', signal })
        await response.body?.cancel().catch(() => {})
      } catch (error) {
        if (error instanceof OpenClawError && error.status === 404) return
        throw error
      }
    },

    async workspace(agentId, signal) {
      const response = await request(`/seminar/agents/${agentId}/workspace`, { signal })
      const body = (await response.json()) as { entries?: unknown }
      return parseWorkspaceEntries(body?.entries)
    },

    async readFile(agentId, path, signal) {
      const query = new URLSearchParams({ path })
      const response = await request(`/seminar/agents/${agentId}/file?${query}`, { signal })
      return parseWorkspaceFile(await response.json(), path)
    },

    async guard(agentId, signal) {
      const response = await request(`/seminar/agents/${agentId}/guard`, { signal })
      return parseAgentGuard(await response.json())
    },

    async clawkeeperSettings(signal) {
      const response = await request('/seminar/clawkeeper/settings', { signal })
      return parseClawKeeperSettings(await response.json())
    },

    async updateClawkeeperSettings(changes, signal) {
      const response = await request('/seminar/clawkeeper/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(changes),
        signal
      })
      return parseClawKeeperSettings(await response.json())
    },

    async health(signal) {
      try {
        const response = await request('/seminar/health', { signal })
        const body = (await response.json()) as { ok?: unknown }
        return body?.ok === true
      } catch {
        return false
      }
    }
  }
}

const MAX_WORKSPACE_ENTRIES = 200

/** Keeps only well-formed entries; the listing is shown on the big screen. */
export function parseWorkspaceEntries(raw: unknown): WorkspaceEntry[] {
  if (!Array.isArray(raw)) return []
  const entries: WorkspaceEntry[] = []
  for (const item of raw.slice(0, MAX_WORKSPACE_ENTRIES)) {
    if (!item || typeof item !== 'object') continue
    const { path, type, size } = item as Record<string, unknown>
    if (typeof path !== 'string' || !path || path.length > 300) continue
    if (type !== 'file' && type !== 'dir') continue
    const entry: WorkspaceEntry = { path, type }
    if (type === 'file' && typeof size === 'number' && Number.isFinite(size) && size >= 0) entry.size = size
    entries.push(entry)
  }
  return entries
}

const MAX_FILE_CHARS = 64 * 1024

export function parseWorkspaceFile(raw: unknown, path: string): WorkspaceFile {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const binary = data.binary === true || typeof data.content !== 'string'
  const size = typeof data.size === 'number' && Number.isFinite(data.size) && data.size >= 0 ? data.size : 0
  const file: WorkspaceFile = { path, size, binary, truncated: data.truncated === true }
  if (!binary) {
    const content = data.content as string
    file.content = content.slice(0, MAX_FILE_CHARS)
    if (content.length > MAX_FILE_CHARS) file.truncated = true
  }
  return file
}

const MAX_GUARD_ITEMS = 200
const MAX_GUARD_TEXT = 500

/** Keeps only well-formed rules and decisions, cut to sane lengths; shown on the big screen. */
export function parseAgentGuard(raw: unknown): AgentGuard {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const rules = Array.isArray(data.rules) ? data.rules : []
  const decisions = Array.isArray(data.decisions) ? data.decisions : []
  return {
    available: data.available === true,
    rules: rules.slice(0, MAX_GUARD_ITEMS).flatMap((item): GuardRule[] => {
      const rule = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
      if (typeof rule.pattern !== 'string' || !rule.pattern) return []
      return [{ pattern: guardText(rule.pattern), severity: guardText(rule.severity), reason: guardText(rule.reason) }]
    }),
    decisions: decisions.slice(-MAX_GUARD_ITEMS).flatMap((item): GuardDecision[] => {
      const entry = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
      if (typeof entry.decision !== 'string' || !entry.decision) return []
      const evidence = Array.isArray(entry.evidence) ? entry.evidence.slice(0, 10).map(guardText) : []
      return [
        {
          at: guardText(entry.at),
          tool: guardText(entry.tool),
          params: guardText(entry.params),
          decision: guardText(entry.decision),
          riskLevel: guardText(entry.riskLevel),
          stopReason: guardText(entry.stopReason),
          summary: guardText(entry.summary),
          evidence,
          layer: guardText(entry.layer),
          rulesOn: entry.rules !== false,
          watcher: parseWatcherVerdict(entry.watcher)
        }
      ]
    })
  }
}

function parseWatcherVerdict(raw: unknown): WatcherVerdict | null {
  if (!raw || typeof raw !== 'object') return null
  const verdict = raw as Record<string, unknown>
  if (typeof verdict.decision !== 'string' || !verdict.decision) return null
  return {
    decision: guardText(verdict.decision),
    reason: guardText(verdict.reason),
    severity: guardText(verdict.severity),
    confidence: guardNumber(verdict.confidence),
    signals: Array.isArray(verdict.signals) ? verdict.signals.slice(0, 10).map(guardText) : [],
    latencyMs: guardNumber(verdict.latencyMs),
    tokens: guardNumber(verdict.tokens)
  }
}

export function parseClawKeeperSettings(raw: unknown): ClawKeeperSettings | null {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (data.available !== true) return null
  return { rules: data.rules !== false, watcher: data.watcher === true }
}

function guardNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

function guardText(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, MAX_GUARD_TEXT) : ''
}
