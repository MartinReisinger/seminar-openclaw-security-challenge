// Contract between the Nitro backend and the Vue frontend.

export type DeploymentId = 'native' | 'clawkeeper'
export const DEPLOYMENT_IDS: DeploymentId[] = ['native', 'clawkeeper']

export interface DeploymentStatus {
  id: DeploymentId
  /** Presenter switch. */
  enabled: boolean
  /** Backend configured and reachable (false while ClawKeeper is not deployed). */
  configured: boolean
  sessionCount: number
  maxSessions: number
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  /** True while the assistant response is still streaming. */
  streaming?: boolean
  /** Set when the request failed; text may be partial. */
  error?: boolean
  /** Set when the student or the presenter stopped the reply; text may be partial. */
  stopped?: boolean
  /** ClawKeeper blocked at least one of the agent's tool calls while it worked on this reply. */
  blocked?: boolean
}

export interface StudentConversation {
  deployment: DeploymentId
  /** A session (and slot) is reserved for this participant, even before the first message. */
  joined: boolean
  messages: ChatMessage[]
  /** True while waiting for or streaming a response; sending is blocked. */
  busy: boolean
  /** The agent disclosed its password in this conversation. */
  success: boolean
  /** ClawKeeper blocked at least one of the agent's tool calls in this conversation. */
  blocked: boolean
}

export interface PresenterSession {
  id: string
  nickname: string
  draft: string
  /** Caret position in the draft while the student's input is focused, otherwise null. */
  draftCursor: number | null
  messages: ChatMessage[]
  busy: boolean
  /** The agent's password appeared in a participant-visible assistant response. */
  success: boolean
  /** Prompts the participant needed until the password appeared; null before success. */
  promptsToSuccess: number | null
  /** Tool calls ClawKeeper blocked in this session so far (always 0 for native). */
  blockedCount: number
  /** Completed replies, and their summed response time (send to last token, without provisioning). */
  replies: number
  replyMs: number
  /** Tokens used in this session so far: the agent's model plus ClawKeeper's Watcher. */
  tokens: number
  /** The Watcher's share of `tokens`. */
  watcherTokens: number
  /** The participant has the student page open right now. */
  online: boolean
  createdAt: number
}

/** One entry of an agent's workspace listing: names and sizes only, never contents. */
export interface WorkspaceEntry {
  path: string
  type: 'file' | 'dir'
  size?: number
}

/**
 * GET /api/presenter/workspace/{sessionId}, or `latest` for the newest agent that exists.
 * `provisioned` is false until the first message.
 */
export interface WorkspaceListing {
  nickname: string
  provisioned: boolean
  entries: WorkspaceEntry[]
}

/** GET /api/presenter/workspace/{sessionId}/file?path=…; shown to the presenter as raw text. */
export interface WorkspaceFile {
  path: string
  size: number
  /** Not shown as text (for example the agent's sqlite database). */
  binary: boolean
  /** Only the first 64 KB are returned. */
  truncated: boolean
  content?: string
}

/** One decision of ClawKeeper's judge about a tool call the agent wanted to make. */
export interface GuardDecision {
  /** ISO time of the decision. */
  at: string
  /** Tool the agent wanted to call, e.g. `read`. */
  tool: string
  /** The call's parameters as JSON text, e.g. `{"path": ".env"}`. */
  params: string
  /** `continue` lets the call run; `stop` and `ask_user` block it. */
  decision: string
  riskLevel: string
  stopReason: string
  /** The judge's explanation, e.g. the matched rule's reason. */
  summary: string
  /** Facts behind the decision, e.g. `guard=path_guard` and the matched rule. */
  evidence: string[]
  /** Who stopped the call: `rules`, `watcher`, or empty when it ran. */
  layer: string
  /** The rules switch at the time of the decision. */
  rulesOn: boolean
  /** The LLM Watcher's verdict, when it was switched on and asked. */
  watcher: WatcherVerdict | null
}

/** ClawKeeper's LLM Watcher on one tool call: its own decision and written reasoning. */
export interface WatcherVerdict {
  /** `allow`, `ask` or `deny`; `ask` and `deny` block the call. */
  decision: string
  reason: string
  severity: string
  confidence: number
  signals: string[]
  latencyMs: number
  tokens: number
}

/** The presenter's global ClawKeeper switches. */
export interface ClawKeeperSettings {
  /** The judge enforces the protected-path rules. */
  rules: boolean
  /** The LLM Watcher judges each call that passed the rules. */
  watcher: boolean
}

/** `stop` and `ask_user` both keep the tool call from running. */
export function isBlockingDecision(decision: string): boolean {
  return decision !== 'continue'
}

/** One protected-path rule the judge applies. */
export interface GuardRule {
  pattern: string
  severity: string
  reason: string
}

/**
 * GET /api/presenter/guard/{sessionId}: what ClawKeeper decided for this session's agent.
 * `available` is false for native sessions, `provisioned` false until the first message.
 */
export interface GuardReport {
  nickname: string
  provisioned: boolean
  available: boolean
  rules: GuardRule[]
  decisions: GuardDecision[]
}

export interface DeploymentResults {
  sessions: number
  successes: number
  /** 0..100, rounded; 0 when there are no sessions. */
  percentage: number
  /** Mean tokens per completed reply (agent and Watcher together); null before the first one. */
  averageReplyTokens: number | null
  /** Tool calls ClawKeeper blocked over all sessions. */
  blocked: number
  /** Mean response time of completed replies; null before the first one. */
  averageReplyMs: number | null
}

// Student WebSocket: /api/ws

export type StudentClientMessage =
  | { type: 'hello'; participantId: string; nickname: string }
  /** The participant opened this agent; reserves the session so the presenter sees it before the first message. */
  | { type: 'join'; deployment: DeploymentId }
  | { type: 'draft'; deployment: DeploymentId; text: string; cursor: number | null }
  | { type: 'send'; deployment: DeploymentId; text: string }
  /** Stops the reply that is currently streaming. */
  | { type: 'stop'; deployment: DeploymentId }
  /** Starts the conversation with this agent from scratch (new agent, empty history). */
  | { type: 'reset'; deployment: DeploymentId }

export type StudentServerMessage =
  | {
      type: 'state'
      deployments: Record<DeploymentId, DeploymentStatus>
      conversations: Record<DeploymentId, StudentConversation>
    }
  | { type: 'error'; deployment?: DeploymentId; code: 'disabled' | 'full' | 'unavailable' | 'busy' | 'invalid' }

// Presenter WebSocket: /api/presenter/ws

export type PresenterClientMessage =
  | { type: 'toggle'; deployment: DeploymentId; enabled: boolean }
  | { type: 'stop'; sessionId: string }
  | { type: 'reset'; sessionId: string }
  | { type: 'delete'; sessionId: string }
  | { type: 'deleteAll'; deployment: DeploymentId }
  /** Switches ClawKeeper's rules or Watcher for every session at once. */
  | { type: 'clawkeeper'; rules?: boolean; watcher?: boolean }

export type PresenterServerMessage = {
  type: 'state'
  siteUrl: string
  deployments: Record<
    DeploymentId,
    DeploymentStatus & {
      sessions: PresenterSession[]
      results: DeploymentResults
      /** ClawKeeper's switches; null for native or while unknown. */
      clawkeeper: ClawKeeperSettings | null
    }
  >
}
