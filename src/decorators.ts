import { isMainThread, parentPort, workerData } from 'worker_threads'
import { z } from 'zod'
import { registerHandler, workerMetadata } from './metadata'
import MsgpackCodec from '@mosdev/msgpack-codec'
import { serve } from './serve'
import { WORKER_DATA_KEY, WorkerClass } from './types'
import { WorkerServer } from './worker.server'

/**
 * Marks a worker server class. Pass `__filename`: it's the script a client spawns, and in that thread the class is
 * instantiated and starts serving.
 */
export function Worker(file: string, options: WorkerOptions = {}) {
  return (target: WorkerClass<WorkerServer>) => {
    workerMetadata(target).config = {file, codec: options.codec ?? new MsgpackCodec()}
    if (!isRunningAs(target, file)) { return }

    // Deferred until the module has finished loading, so the constructor can use anything defined below the class.
    queueMicrotask(() => serve(new target(), parentPort!))
  }
}

export function handle<Req extends z.ZodType, Res extends z.ZodType>(message: string, request: Req, response: Res) {
  return (target: WorkerServer, method: string, _descriptor: TypedPropertyDescriptor<(payload: z.output<Req>) => z.input<Res> | Promise<z.input<Res>>>) => {
    registerHandler(target.constructor, {kind: 'request', message, method, request, response})
  }
}

export function on<P extends z.ZodType>(message: string, payload: P) {
  return (target: WorkerServer, method: string, _descriptor: TypedPropertyDescriptor<(payload: z.output<P>) => void | Promise<void>>) => {
    registerHandler(target.constructor, {kind: 'event', message, method, payload})
  }
}

export interface WorkerOptions {
  /** Encodes messages; register extension types on it for any custom types they hold. */
  codec?: MsgpackCodec
}

function isRunningAs(target: WorkerClass<WorkerServer>, file: string) {
  if (isMainThread || parentPort == null) { return false }

  const data = workerData?.[WORKER_DATA_KEY]
  return data?.name === target.name && data?.file === file
}
