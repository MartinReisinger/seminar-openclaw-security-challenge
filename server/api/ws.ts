// Student WebSocket, public. Protocol: shared/types/seminar.ts.
export default defineWebSocketHandler({
  open(peer) {
    useStudentSocketHub().open(peer)
  },
  message(peer, message) {
    useStudentSocketHub().message(peer, message.text())
  },
  close(peer) {
    useStudentSocketHub().close(peer)
  },
  error(peer) {
    useStudentSocketHub().close(peer)
  }
})
