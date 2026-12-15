import type { SeminarStore } from './store'
import type { SocketPeer } from './peers'
import { sendJson } from './peers'
import { parsePresenterMessage } from './sanitize'
import { createThrottle } from './throttle'

const STATE_INTERVAL_MS = 100

/** Presenter sockets share one throttled snapshot broadcast. */
export function createPresenterSocketHub(store: SeminarStore) {
  const peers = new Map<string, SocketPeer>()
  const broadcast = createThrottle(() => {
    if (peers.size === 0) return
    const payload = store.presenterState()
    for (const peer of peers.values()) sendJson(peer, payload)
  }, STATE_INTERVAL_MS)

  store.onChange(() => broadcast.schedule())

  return {
    open(peer: SocketPeer) {
      peers.set(peer.id, peer)
      sendJson(peer, store.presenterState())
    },

    message(peer: SocketPeer, raw: string) {
      const message = parsePresenterMessage(raw)
      if (message?.type === 'toggle') store.setEnabled(message.deployment, message.enabled)
      if (message?.type === 'stop') store.stop(message.sessionId)
      if (message?.type === 'reset') store.reset(message.sessionId)
      if (message?.type === 'delete') store.remove(message.sessionId)
      if (message?.type === 'deleteAll') store.removeAll(message.deployment)
      if (message?.type === 'clawkeeper') store.setClawkeeper(message)
    },

    close(peer: SocketPeer) {
      peers.delete(peer.id)
    }
  }
}
