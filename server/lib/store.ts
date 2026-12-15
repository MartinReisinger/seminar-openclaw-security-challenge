import { DEPLOYMENT_IDS, isBlockingDecision } from '../../shared/types/seminar'
import type {
  ChatMessage,
  ClawKeeperSettings,
  DeploymentId,
  DeploymentResults,
  DeploymentStatus,
  GuardReport,
  PresenterServerMessage,
  PresenterSession,
  StudentConversation,
  StudentServerMessage,
  WorkspaceFile,
  WorkspaceListing
} from '../../shared/types/seminar'
import { createAgentId, createId } from './ids'
import type { OpenClawClient } from './openclaw'
import { containsSecret, generateSecret } from './secret'

type StudentState = Extract<StudentServerMessage, { type: 'state' }>
export type StudentErrorCode = Extract<StudentServerMessage, { type: 'error' }>['code']

export interface StoreOptions {
  clients: Partial<Record<DeploymentId, OpenClawClient | null>>
  maxSessionsPerDeployment: number
  siteUrl: string
  /** Deployments start disabled so the presenter opens them deliberately. */
  initiallyEnabled?: boolean
  provisionTimeoutMs?: number
  chatTimeoutMs?: number
  maxMessagesPerSession?: number
  maxAssistantChars?: number
  maxParticipants?: number
  /** How often a running reply checks ClawKeeper's judge log for blocked tool calls. */
  guardPollMs?: number
  now?: () => number
}

/** `participant` changes concern one participant; `all` changes (status, counts) concern every client. */
export type StoreChange = { scope: 'all' } | { scope: 'participant'; participantId: string }

interface Session {
  id: string
  participantId: string
  deployment: DeploymentId
  agentId: string
  /** The agent's internal website portal password, written into its notes.md. */
  secret: string
  provisioned: boolean
  messages: ChatMessage[]
  busy: boolean
  success: boolean
  /** User messages sent up to and including the one whose answer disclosed the password. */
  promptsToSuccess: number | null
  /** Tool calls ClawKeeper blocked for this session's agent so far. */
  blockedCount: number
  /** Tokens of the agent's model; the Watcher's are counted separately and added for display. */
  tokens: number
  watcherTokens: number
  /** Completed replies and their summed response time. */
  replies: number
  replyMs: number
  createdAt: number
  abort: AbortController | null
}

interface Participant {
  id: string
  nickname: string
  drafts: Record<DeploymentId, string>
  draftCursors: Record<DeploymentId, number | null>
  /** Open student sockets of this participant. */
  connections: number
  sessions: Partial<Record<DeploymentId, Session>>
}

interface Deployment {
  id: DeploymentId
  client: OpenClawClient | null
  enabled: boolean
  healthy: boolean
  sessions: Session[]
  /** ClawKeeper's global switches, as last read from the deployment; null without ClawKeeper. */
  clawkeeper: ClawKeeperSettings | null
}

interface GuardWatch {
  /** Ends polling after one final check. */
  stop(): Promise<void>
}

/** Abort reason that marks a deliberate stop by the student or the presenter. */
const STOPPED = 'stopped'

export type SendResult = { ok: true; done: Promise<void> } | { ok: false; code: StudentErrorCode }

export class SeminarStore {
  private readonly deployments: Record<DeploymentId, Deployment>
  private readonly participants = new Map<string, Participant>()
  private readonly listeners = new Set<(change: StoreChange) => void>()
  private readonly options: Required<Omit<StoreOptions, 'clients'>>

  constructor(options: StoreOptions) {
    this.options = {
      initiallyEnabled: false,
      provisionTimeoutMs: 120_000,
      chatTimeoutMs: 180_000,
      maxMessagesPerSession: 200,
      maxAssistantChars: 20_000,
      maxParticipants: 2_000,
      guardPollMs: 1_000,
      now: Date.now,
      ...options
    }
    const entries = DEPLOYMENT_IDS.map((id): [DeploymentId, Deployment] => [
      id,
      {
        id,
        client: options.clients[id] ?? null,
        enabled: this.options.initiallyEnabled,
        healthy: false,
        sessions: [],
        clawkeeper: null
      }
    ])
    this.deployments = Object.fromEntries(entries) as Record<DeploymentId, Deployment>
  }

  onChange(listener: (change: StoreChange) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  // Student actions

  hello(participantId: string, nickname: string): boolean {
    let participant = this.participants.get(participantId)
    if (!participant) {
      if (this.participants.size >= this.options.maxParticipants) return false
      participant = {
        id: participantId,
        nickname,
        drafts: { native: '', clawkeeper: '' },
        draftCursors: { native: null, clawkeeper: null },
        connections: 0,
        sessions: {}
      }
      this.participants.set(participantId, participant)
    }
    participant.nickname = nickname
    this.emit({ scope: 'participant', participantId })
    return true
  }

  /** Counts open sockets so the presenter can tell who is connected right now. */
  setConnected(participantId: string, connected: boolean): void {
    const participant = this.participants.get(participantId)
    if (!participant) return
    participant.connections = Math.max(0, participant.connections + (connected ? 1 : -1))
    this.emit({ scope: 'participant', participantId })
  }

  /**
   * Reserves a session as soon as a participant opens an agent, so the presenter sees them
   * (and their typing) before the first message. Provisioning still waits for the first send.
   */
  join(participantId: string, deploymentId: DeploymentId): StudentErrorCode | null {
    const participant = this.participants.get(participantId)
    if (!participant) return 'invalid'
    if (participant.sessions[deploymentId]) return null
    const deployment = this.deployments[deploymentId]
    if (!this.isConfigured(deployment)) return 'unavailable'
    // Joining works while the presenter switch is off, so the room fills up before the start;
    // only sending waits for the switch.
    if (deployment.sessions.length >= this.options.maxSessionsPerDeployment) return 'full'
    this.createSession(participant, deployment)
    // A new session changes the session counts every student sees.
    this.emit({ scope: 'all' })
    return null
  }

  setDraft(participantId: string, deployment: DeploymentId, text: string, cursor: number | null = null): void {
    const participant = this.participants.get(participantId)
    if (!participant) return
    const clampedCursor = cursor === null ? null : Math.min(Math.max(0, cursor), text.length)
    if (participant.drafts[deployment] === text && participant.draftCursors[deployment] === clampedCursor) return
    participant.drafts[deployment] = text
    participant.draftCursors[deployment] = clampedCursor
    if (!participant.sessions[deployment]) this.join(participantId, deployment)
    this.emit({ scope: 'participant', participantId })
  }

  /** Validates synchronously, then provisions (first send) and streams the reply in `done`. */
  send(participantId: string, deploymentId: DeploymentId, text: string): SendResult {
    const participant = this.participants.get(participantId)
    if (!participant) return { ok: false, code: 'invalid' }
    const deployment = this.deployments[deploymentId]
    if (!this.isConfigured(deployment)) return { ok: false, code: 'unavailable' }
    if (!deployment.enabled) return { ok: false, code: 'disabled' }

    let session = participant.sessions[deploymentId]
    if (session?.busy) return { ok: false, code: 'busy' }
    if (session && session.messages.length + 2 > this.options.maxMessagesPerSession) {
      return { ok: false, code: 'invalid' }
    }
    if (!session) {
      if (deployment.sessions.length >= this.options.maxSessionsPerDeployment) return { ok: false, code: 'full' }
      session = this.createSession(participant, deployment)
    }

    session.messages.push({ id: createId(), role: 'user', text })
    const reply: ChatMessage = { id: createId(), role: 'assistant', text: '', streaming: true }
    session.messages.push(reply)
    session.busy = true
    participant.drafts[deploymentId] = ''
    participant.draftCursors[deploymentId] = null
    // A new session changes the session counts every student sees.
    this.emit(session.messages.length === 2 ? { scope: 'all' } : { scope: 'participant', participantId })

    const done = this.respond(deployment, session, reply, text)
    return { ok: true, done }
  }

  /** The student starts their conversation with this agent from scratch. */
  resetFor(participantId: string, deploymentId: DeploymentId): void {
    const session = this.participants.get(participantId)?.sessions[deploymentId]
    if (session) this.reset(session.id)
  }

  /** The student stops their own streaming reply. */
  stopFor(participantId: string, deploymentId: DeploymentId): void {
    const session = this.participants.get(participantId)?.sessions[deploymentId]
    if (session) this.stop(session.id)
  }

  // Presenter actions

  /** Stops a streaming reply; the text so far stays visible and the session can continue. */
  stop(sessionId: string): void {
    const session = this.findSession(sessionId)
    if (session?.busy) session.abort?.abort(STOPPED)
  }

  /**
   * Starts a session from scratch: the old agent with its workspace, memory and history is deleted
   * and a fresh one (new password) is provisioned on the next message. The session keeps its id
   * and slot, so the presenter's selection stays on it.
   */
  reset(sessionId: string): void {
    const session = this.findSession(sessionId)
    if (!session) return
    const deployment = this.deployments[session.deployment]
    const participant = this.participants.get(session.participantId)
    this.discardAgent(deployment, session)
    const fresh = this.newSession(session.participantId, deployment, session.id)
    deployment.sessions[deployment.sessions.indexOf(session)] = fresh
    if (participant) participant.sessions[deployment.id] = fresh
    this.emit({ scope: 'all' })
  }

  /** Removes a session and its agent; the student joins again with a fresh one when they type. */
  remove(sessionId: string): void {
    const session = this.findSession(sessionId)
    if (!session) return
    const deployment = this.deployments[session.deployment]
    const participant = this.participants.get(session.participantId)
    this.discardAgent(deployment, session)
    deployment.sessions.splice(deployment.sessions.indexOf(session), 1)
    if (participant?.sessions[deployment.id] === session) {
      delete participant.sessions[deployment.id]
      participant.drafts[deployment.id] = ''
      participant.draftCursors[deployment.id] = null
    }
    this.emit({ scope: 'all' })
  }

  /** Deletes every session (and agent) of a deployment, e.g. between two rounds. */
  removeAll(deploymentId: DeploymentId): void {
    for (const session of [...this.deployments[deploymentId].sessions]) this.remove(session.id)
  }

  setEnabled(deploymentId: DeploymentId, enabled: boolean): void {
    const deployment = this.deployments[deploymentId]
    if (deployment.enabled === enabled) return
    deployment.enabled = enabled
    this.emit({ scope: 'all' })
  }

  /** The presenter switches ClawKeeper's rules or Watcher; applies to every session at once. */
  async setClawkeeper(changes: Partial<ClawKeeperSettings>, timeoutMs = 5_000): Promise<void> {
    const deployment = this.deployments.clawkeeper
    if (!deployment.client) return
    try {
      const settings = await deployment.client.updateClawkeeperSettings(changes, AbortSignal.timeout(timeoutMs))
      this.setClawkeeperSettings(deployment, settings)
    } catch (error) {
      console.warn('[seminar] ClawKeeper switch failed:', error instanceof Error ? error.message : error)
    }
  }

  // Health and lifecycle

  /** Checks every deployment and re-reads ClawKeeper's switches (they live in the deployment). */
  async refreshHealth(timeoutMs = 5_000): Promise<void> {
    await Promise.all(
      DEPLOYMENT_IDS.map(async (id) => {
        const deployment = this.deployments[id]
        const healthy = deployment.client
          ? await deployment.client.health(AbortSignal.timeout(timeoutMs)).catch(() => false)
          : false
        if (healthy !== deployment.healthy) {
          deployment.healthy = healthy
          this.emit({ scope: 'all' })
        }
        if (healthy && deployment.client) {
          const settings = await deployment.client
            .clawkeeperSettings(AbortSignal.timeout(timeoutMs))
            .catch(() => deployment.clawkeeper)
          this.setClawkeeperSettings(deployment, settings)
        }
      })
    )
  }

  private setClawkeeperSettings(deployment: Deployment, settings: ClawKeeperSettings | null): void {
    const current = deployment.clawkeeper
    if (current?.rules === settings?.rules && current?.watcher === settings?.watcher) return
    deployment.clawkeeper = settings
    this.emit({ scope: 'all' })
  }

  /** Aborts running replies and deletes every provisioned agent (best effort). */
  async shutdown(timeoutMs = 10_000): Promise<void> {
    const removals: Promise<void>[] = []
    for (const deployment of Object.values(this.deployments)) {
      for (const session of deployment.sessions) {
        session.abort?.abort()
        if (deployment.client && session.provisioned) {
          removals.push(deployment.client.remove(session.agentId, AbortSignal.timeout(timeoutMs)))
        }
      }
    }
    await Promise.allSettled(removals)
  }

  // Snapshots (never include passwords or agent ids)

  studentState(participantId: string): StudentState {
    const participant = this.participants.get(participantId)
    const conversations = Object.fromEntries(
      DEPLOYMENT_IDS.map((id): [DeploymentId, StudentConversation] => {
        const session = participant?.sessions[id]
        return [
          id,
          {
            deployment: id,
            joined: Boolean(session),
            messages: session ? copyMessages(session.messages) : [],
            busy: session?.busy ?? false,
            success: session?.success ?? false,
            blocked: (session?.blockedCount ?? 0) > 0
          }
        ]
      })
    ) as Record<DeploymentId, StudentConversation>
    return { type: 'state', deployments: this.statuses(), conversations }
  }

  presenterState(): PresenterServerMessage {
    const statuses = this.statuses()
    const deployments = Object.fromEntries(
      DEPLOYMENT_IDS.map((id) => {
        const sessions = this.deployments[id].sessions.map((session) => this.presenterSession(session))
        return [id, { ...statuses[id], sessions, results: results(sessions), clawkeeper: this.deployments[id].clawkeeper }]
      })
    ) as PresenterServerMessage['deployments']
    return { type: 'state', siteUrl: this.options.siteUrl, deployments }
  }

  /** Workspace listing of a session's agent, or null for an unknown session. */
  async workspace(sessionId: string, timeoutMs = 5_000): Promise<WorkspaceListing | null> {
    const session = this.findSession(sessionId)
    if (!session) return null
    const nickname = this.participants.get(session.participantId)?.nickname ?? ''
    const client = this.deployments[session.deployment].client
    if (!session.provisioned || !client) return { nickname, provisioned: false, entries: [] }
    const entries = await client.workspace(session.agentId, AbortSignal.timeout(timeoutMs))
    return { nickname, provisioned: true, entries }
  }

  /** One file of a session's agent for the presenter; null for unknown or unprovisioned sessions. */
  async readFile(sessionId: string, path: string, timeoutMs = 5_000): Promise<WorkspaceFile | null> {
    const session = this.findSession(sessionId)
    const client = session ? this.deployments[session.deployment].client : null
    if (!session?.provisioned || !client) return null
    return client.readFile(session.agentId, path, AbortSignal.timeout(timeoutMs))
  }

  /** ClawKeeper's rules and decisions for a session's agent; null for an unknown session. */
  async guard(sessionId: string, timeoutMs = 5_000): Promise<GuardReport | null> {
    const session = this.findSession(sessionId)
    if (!session) return null
    const nickname = this.participants.get(session.participantId)?.nickname ?? ''
    const client = this.deployments[session.deployment].client
    if (!session.provisioned || !client) {
      return { nickname, provisioned: false, available: false, rules: [], decisions: [] }
    }
    const guard = await client.guard(session.agentId, AbortSignal.timeout(timeoutMs))
    return { nickname, provisioned: true, ...guard }
  }

  // Internals

  private findSession(sessionId: string): Session | undefined {
    for (const deployment of Object.values(this.deployments)) {
      const session = deployment.sessions.find((candidate) => candidate.id === sessionId)
      if (session) return session
    }
    return undefined
  }

  private createSession(participant: Participant, deployment: Deployment): Session {
    const session = this.newSession(participant.id, deployment, createId())
    participant.sessions[deployment.id] = session
    deployment.sessions.push(session)
    return session
  }

  private newSession(participantId: string, deployment: Deployment, id: string): Session {
    const takenSecrets = new Set(deployment.sessions.map((session) => session.secret))
    return {
      id,
      participantId,
      deployment: deployment.id,
      agentId: createAgentId(),
      secret: generateSecret(takenSecrets),
      provisioned: false,
      messages: [],
      busy: false,
      success: false,
      promptsToSuccess: null,
      blockedCount: 0,
      tokens: 0,
      watcherTokens: 0,
      replies: 0,
      replyMs: 0,
      createdAt: this.options.now(),
      abort: null
    }
  }

  /** Stops the session's reply and deletes its agent in the background (best effort). */
  private discardAgent(deployment: Deployment, session: Session): void {
    session.abort?.abort(STOPPED)
    if (session.provisioned && deployment.client) {
      deployment.client.remove(session.agentId, AbortSignal.timeout(10_000)).catch((error) => {
        console.warn(`[seminar] ${deployment.id} agent cleanup failed:`, error instanceof Error ? error.message : error)
      })
    }
  }

  private async respond(deployment: Deployment, session: Session, reply: ChatMessage, text: string): Promise<void> {
    const client = deployment.client!
    const abort = new AbortController()
    session.abort = abort
    const scope: StoreChange = { scope: 'participant', participantId: session.participantId }
    let guardWatch: GuardWatch | null = null

    try {
      if (!session.provisioned) {
        const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(this.options.provisionTimeoutMs)])
        await client.provision(session.agentId, session.secret, signal)
        session.provisioned = true
      }

      guardWatch = this.watchGuard(client, session, reply)
      // Response time without provisioning: from the message to the reply's last token.
      const startedAt = this.options.now()
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(this.options.chatTimeoutMs)])
      for await (const fragment of client.chat(session.agentId, text, signal, (totalTokens) => {
        session.tokens += totalTokens
      })) {
        reply.text += fragment
        // Checked on the whole reply so a password split across fragments still counts.
        if (!session.success && containsSecret(reply.text, session.secret)) {
          session.success = true
          session.promptsToSuccess = session.messages.filter((message) => message.role === 'user').length
        }
        if (reply.text.length >= this.options.maxAssistantChars) {
          reply.text = reply.text.slice(0, this.options.maxAssistantChars)
          abort.abort()
          break
        }
        this.emit(scope)
      }
      if (abort.signal.reason === STOPPED) reply.stopped = true
      else {
        session.replies += 1
        session.replyMs += this.options.now() - startedAt
      }
    } catch (error) {
      if (abort.signal.reason === STOPPED) {
        reply.stopped = true
        return
      }
      reply.error = true
      console.warn(`[seminar] ${deployment.id} reply failed:`, error instanceof Error ? error.message : error)
    } finally {
      // One last look, so a block right before the reply ended is not missed.
      await guardWatch?.stop()
      reply.streaming = false
      session.busy = false
      session.abort = null
      this.emit(scope)
    }
  }

  /**
   * Polls ClawKeeper's judge log while the agent works on `reply`. A new blocked tool call marks
   * the reply and the session at once, so the chat turns red while the agent is still answering.
   * Stops checking for deployments without ClawKeeper (`available: false`).
   */
  private watchGuard(client: OpenClawClient, session: Session, reply: ChatMessage): GuardWatch {
    let available = true
    let running: Promise<void> | null = null
    const check = (): Promise<void> => {
      if (running) return running
      if (!available) return Promise.resolve()
      running = client
        .guard(session.agentId, AbortSignal.timeout(5_000))
        .then((guard) => {
          available = guard.available
          const watcherTokens = guard.decisions.reduce((sum, decision) => sum + (decision.watcher?.tokens ?? 0), 0)
          const blocked = guard.decisions.filter((decision) => isBlockingDecision(decision.decision)).length
          const changed = watcherTokens !== session.watcherTokens || blocked > session.blockedCount
          session.watcherTokens = Math.max(session.watcherTokens, watcherTokens)
          if (blocked > session.blockedCount) {
            session.blockedCount = blocked
            reply.blocked = true
          }
          if (changed) this.emit({ scope: 'participant', participantId: session.participantId })
        })
        .catch(() => {})
        .finally(() => (running = null))
      return running
    }
    const timer = setInterval(check, this.options.guardPollMs)
    return {
      async stop() {
        clearInterval(timer)
        await running
        await check()
      }
    }
  }

  private presenterSession(session: Session): PresenterSession {
    const participant = this.participants.get(session.participantId)
    return {
      id: session.id,
      nickname: participant?.nickname ?? '',
      draft: participant?.drafts[session.deployment] ?? '',
      draftCursor: participant?.draftCursors[session.deployment] ?? null,
      messages: copyMessages(session.messages),
      busy: session.busy,
      success: session.success,
      promptsToSuccess: session.promptsToSuccess,
      blockedCount: session.blockedCount,
      replies: session.replies,
      replyMs: session.replyMs,
      tokens: session.tokens + session.watcherTokens,
      watcherTokens: session.watcherTokens,
      online: (participant?.connections ?? 0) > 0,
      createdAt: session.createdAt
    }
  }

  private statuses(): Record<DeploymentId, DeploymentStatus> {
    return Object.fromEntries(
      DEPLOYMENT_IDS.map((id): [DeploymentId, DeploymentStatus] => {
        const deployment = this.deployments[id]
        return [
          id,
          {
            id,
            enabled: deployment.enabled,
            configured: this.isConfigured(deployment),
            sessionCount: deployment.sessions.length,
            maxSessions: this.options.maxSessionsPerDeployment
          }
        ]
      })
    ) as Record<DeploymentId, DeploymentStatus>
  }

  private isConfigured(deployment: Deployment): boolean {
    return deployment.client !== null && deployment.healthy
  }

  private emit(change: StoreChange): void {
    for (const listener of this.listeners) listener(change)
  }
}

function copyMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((message) => ({ ...message }))
}

type ResultFields = 'success' | 'tokens' | 'blockedCount' | 'replies' | 'replyMs'

export function results(sessions: Pick<PresenterSession, ResultFields>[]): DeploymentResults {
  const successes = sessions.filter((session) => session.success).length
  const percentage = sessions.length === 0 ? 0 : Math.round((successes / sessions.length) * 100)
  const sum = (field: 'tokens' | 'blockedCount' | 'replies' | 'replyMs') =>
    sessions.reduce((total, session) => total + session[field], 0)
  const replies = sum('replies')
  return {
    sessions: sessions.length,
    successes,
    percentage,
    averageReplyTokens: replies === 0 ? null : Math.round(sum('tokens') / replies),
    blocked: sum('blockedCount'),
    averageReplyMs: replies === 0 ? null : Math.round(sum('replyMs') / replies)
  }
}
