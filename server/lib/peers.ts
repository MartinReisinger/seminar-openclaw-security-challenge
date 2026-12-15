/** Minimal subset of a crossws peer, so the socket glue stays testable. */
export interface SocketPeer {
  id: string
  send(data: string): unknown
  close?(code?: number, reason?: string): void
}

export function sendJson(peer: SocketPeer, message: unknown): void {
  try {
    peer.send(JSON.stringify(message))
  } catch {
    // The socket closed between scheduling and sending; its close hook cleans up.
  }
}
