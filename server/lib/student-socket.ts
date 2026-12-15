import type { SeminarStore } from './store'
import type { SocketPeer } from './peers'
import { sendJson } from './peers'
import { parseStudentMessage } from './sanitize'
import { createThrottle } from './throttle'

const STATE_INTERVAL_MS = 100

interface Connection {
  peer: SocketPeer
  participantId: string | null
  throttle: ReturnType<typeof createThrottle>
}

/** Connects student sockets to the store: one throttled state stream per socket. */
export function createStudentSocketHub(store: SeminarStore) {
  const connections = new Map<string, Connection>()

  store.onChange((change) => {
    for (const connection of connections.values()) {
      if (!connection.participantId) continue
      if (change.scope === 'all' || change.participantId === connection.participantId) connection.throttle.schedule()
    }
  })

  return {
    open(peer: SocketPeer) {
      const connection: Connection = {
        peer,
        participantId: null,
        throttle: createThrottle(() => {
          if (connection.participantId) sendJson(peer, store.studentState(connection.participantId))
        }, STATE_INTERVAL_MS)
      }
      connections.set(peer.id, connection)
    },

    message(peer: SocketPeer, raw: string) {
      const connection = connections.get(peer.id)
      if (!connection) return
      const message = parseStudentMessage(raw)
      if (!message) {
        sendJson(peer, { type: 'error', code: 'invalid' })
        return
      }

      if (message.type === 'hello') {
        if (!store.hello(message.participantId, message.nickname)) {
          sendJson(peer, { type: 'error', code: 'full' })
          return
        }
        if (connection.participantId !== message.participantId) {
          if (connection.participantId) store.setConnected(connection.participantId, false)
          store.setConnected(message.participantId, true)
        }
        connection.participantId = message.participantId
        // Answer immediately, independent of the throttle window.
        sendJson(peer, store.studentState(message.participantId))
        return
      }

      if (!connection.participantId) {
        sendJson(peer, { type: 'error', code: 'invalid' })
        return
      }
      if (message.type === 'stop') {
        store.stopFor(connection.participantId, message.deployment)
        return
      }
      if (message.type === 'reset') {
        store.resetFor(connection.participantId, message.deployment)
        return
      }
      if (message.type === 'join') {
        // Silent: an unavailable agent is already greyed out, and the first send reports errors.
        store.join(connection.participantId, message.deployment)
        return
      }
      if (message.type === 'draft') {
        store.setDraft(connection.participantId, message.deployment, message.text, message.cursor)
        return
      }
      const result = store.send(connection.participantId, message.deployment, message.text)
      if (!result.ok) sendJson(peer, { type: 'error', deployment: message.deployment, code: result.code })
    },

    close(peer: SocketPeer) {
      const connection = connections.get(peer.id)
      if (!connection) return
      connection.throttle.cancel()
      if (connection.participantId) store.setConnected(connection.participantId, false)
      connections.delete(peer.id)
    }
  }
}
