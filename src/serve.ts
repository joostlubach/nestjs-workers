import { MessagePort } from 'worker_threads'
import { serializeError } from './errors'
import { workerConfig, workerMetadata } from './metadata'
import { ClientMessage, ServerMessage } from './protocol'
import { deserialize, serialize } from './serialization'
import { WorkerServer } from './worker.server'

export function serve(server: WorkerServer, port: MessagePort) {
  const {messages} = workerMetadata(server.constructor)
  const {codec} = workerConfig(server.constructor)
  const call = (method: string, payload: unknown) => (server as any)[method](payload)

  port.on('message', async (message: ClientMessage) => {
    const handler = messages.get(message.message)

    // Events have no one to report to, so a failing one crashes the worker, which the client does see.
    if (message.type === 'event') {
      if (handler?.kind !== 'event') { throw new Error(`Unknown event "${message.message}"`) }
      await call(handler.method, handler.payload.parse(deserialize(message.payload, codec)))
      return
    }

    try {
      if (handler?.kind !== 'request') { throw new Error(`Unknown request "${message.message}"`) }

      const payload = handler.request.parse(deserialize(message.payload, codec))
      const result = handler.response.parse(await call(handler.method, payload))
      const encoded = serialize(result, codec)
      port.postMessage({type: 'response', id: message.id, result: encoded} satisfies ServerMessage, [encoded.buffer as ArrayBuffer])
    } catch (error) {
      port.postMessage({type: 'error', id: message.id, error: serializeError(error)} satisfies ServerMessage)
    }
  })
}
