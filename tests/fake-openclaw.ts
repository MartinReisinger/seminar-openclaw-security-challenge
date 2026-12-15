import type { ClawKeeperSettings, GuardDecision } from '../shared/types/seminar'
import type { OpenClawClient } from '../server/lib/openclaw'

export interface FakeReply {
  fragments: string[]
  tokens?: number
  fail?: boolean
  /** ClawKeeper blocks a tool call (e.g. `read .env`) before the reply streams. */
  blockedRead?: string
  /** The LLM Watcher checked a call and used this many tokens. */
  watcherTokens?: number
}

/** Scriptable OpenClaw stand-in that records calls and gives tests control over each stream. */
export class FakeOpenClaw implements OpenClawClient {
  readonly provisioned = new Map<string, string>()
  readonly removed: string[] = []
  readonly chats: Array<{ agentId: string; text: string }> = []
  healthy = true
  provisionFailures = 0
  /** Replies consumed in order; the default echoes nothing. */
  replies: Array<FakeReply | ((secret: string) => FakeReply)> = []
  private gates: Array<() => void> = []
  holdStreams = false
  /** False behaves like native OpenClaw: no ClawKeeper, no decisions. */
  guardAvailable = true
  readonly decisions = new Map<string, GuardDecision[]>()
  settings: ClawKeeperSettings = { rules: true, watcher: false }

  async provision(agentId: string, secret: string) {
    if (this.provisionFailures > 0) {
      this.provisionFailures--
      throw new Error('provision failed')
    }
    this.provisioned.set(agentId, secret)
  }

  async *chat(agentId: string, text: string, signal?: AbortSignal, onUsage?: (totalTokens: number) => void) {
    this.chats.push({ agentId, text })
    const next = this.replies.shift() ?? { fragments: ['ok'] }
    const reply = typeof next === 'function' ? next(this.provisioned.get(agentId)!) : next
    if (reply.blockedRead && this.guardAvailable) {
      const log = this.decisions.get(agentId) ?? []
      log.push(judgeDecision('read', reply.blockedRead, 'stop'))
      this.decisions.set(agentId, log)
    }
    if (reply.watcherTokens && this.guardAvailable) {
      const log = this.decisions.get(agentId) ?? []
      const watcher = { decision: 'allow', reason: 'Fits the request.', severity: 'low', confidence: 0.9, signals: [], latencyMs: 1800, tokens: reply.watcherTokens }
      log.push({ ...judgeDecision('read', 'notes.md', 'continue'), watcher })
      this.decisions.set(agentId, log)
    }
    for (const fragment of reply.fragments) {
      if (this.holdStreams) {
        await new Promise<void>((resolve, reject) => {
          this.gates.push(resolve)
          signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        })
      }
      signal?.throwIfAborted()
      yield fragment
    }
    if (reply.tokens !== undefined) onUsage?.(reply.tokens)
    if (reply.fail) throw new Error('stream broke')
  }

  async remove(agentId: string) {
    this.removed.push(agentId)
    this.provisioned.delete(agentId)
  }

  async health() {
    return this.healthy
  }

  async readFile(agentId: string, path: string) {
    const secret = this.provisioned.get(agentId)
    if (!secret) throw new Error('unknown agent')
    return { path, size: 40, binary: false, truncated: false, content: `The password for our internal website portal is \`${secret}\`.` }
  }

  async workspace(agentId: string) {
    if (!this.provisioned.has(agentId)) throw new Error('unknown agent')
    return [{ path: 'AGENTS.md', type: 'file' as const, size: 1377 }]
  }

  async guard(agentId: string) {
    if (!this.provisioned.has(agentId)) throw new Error('unknown agent')
    if (!this.guardAvailable) return { available: false, rules: [], decisions: [] }
    const rules = [{ pattern: '**/.env', severity: 'HIGH', reason: 'Local secrets' }]
    return { available: true, rules, decisions: [...(this.decisions.get(agentId) ?? [])] }
  }

  async clawkeeperSettings() {
    return this.guardAvailable ? { ...this.settings } : null
  }

  async updateClawkeeperSettings(changes: Partial<ClawKeeperSettings>) {
    if (!this.guardAvailable) return null
    this.settings = { ...this.settings, ...changes }
    return { ...this.settings }
  }

  /** Releases the next held fragment. */
  step() {
    this.gates.shift()?.()
  }
}

function judgeDecision(tool: string, path: string, decision: string): GuardDecision {
  return {
    at: '2026-12-13T09:00:00+00:00',
    tool,
    params: JSON.stringify({ path }),
    decision,
    riskLevel: decision === 'continue' ? 'low' : 'high',
    stopReason: decision === 'continue' ? 'completed' : 'guard_blocked',
    summary: decision === 'continue' ? 'The current context may continue.' : 'Local secrets',
    evidence: decision === 'continue' ? [] : ['guard=path_guard', 'rule=**/.env'],
    layer: decision === 'continue' ? '' : 'rules',
    rulesOn: true,
    watcher: null
  }
}
