import { z } from 'zod'
import MsgpackCodec from '@mosdev/msgpack-codec'

export function workerMetadata(target: Function): WorkerMetadata {
  let metadata = METADATA.get(target)
  if (metadata == null) {
    metadata = {messages: new Map(), methods: new Map()}
    METADATA.set(target, metadata)
  }
  return metadata
}

export function workerConfig(target: Function): WorkerConfig {
  const config = workerMetadata(target).config
  if (config == null) { throw new Error(`${target.name} is not decorated with @Worker()`) }
  return config
}

export function registerHandler(target: Function, handler: MessageHandler) {
  const metadata = workerMetadata(target)
  metadata.messages.set(handler.message, handler)
  metadata.methods.set(handler.method, handler)
}

export interface WorkerMetadata {
  config?:  WorkerConfig
  messages: Map<string, MessageHandler>
  methods:  Map<string, MessageHandler>
}

export interface WorkerConfig {
  file:   string
  codec: MsgpackCodec
}

export type MessageHandler =
  | {kind: 'request', message: string, method: string, request: z.ZodType, response: z.ZodType}
  | {kind: 'event', message: string, method: string, payload: z.ZodType}

const METADATA = new WeakMap<Function, WorkerMetadata>()
