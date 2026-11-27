import MsgpackCodec from '@mosdev/msgpack-codec'
import { Worker } from 'worker_threads'
import { WorkerExitError, WorkerRequestError, WorkerTimeoutError } from './errors'
import { MessageHandler, workerConfig, workerMetadata } from './metadata'
import { ClientMessage, ServerMessage } from './protocol'
import { deserialize, serialize } from './serialization'
import { spawnWorker, WorkerSpawnOptions } from './spawn'
import { WORKER_DATA_KEY, WorkerClass, WorkerMethodName, WorkerPayload, WorkerResult } from './types'
import { WorkerServer } from './worker.server'

/**
 * Talks to a single worker thread, addressing its handlers by method name. A request that times out terminates the
 * worker, as there's no other way to stop it.
 */
export class WorkerClient<W extends WorkerServer> {

  constructor(
    private readonly workerClass: WorkerClass<W>,
    private readonly worker: Worker,
  ) {
    this.codec = workerConfig(workerClass).codec

    worker.on('message', this.onMessage)
    worker.on('error', this.onError)
    worker.on('exit', this.onExit)
  }

  public static spawn<W extends WorkerServer>(workerClass: WorkerClass<W>, options: WorkerSpawnOptions = {}) {
    const {file} = workerConfig(workerClass)
    const worker = spawnWorker(file, {[WORKER_DATA_KEY]: {name: workerClass.name, file}}, options)
    return new WorkerClient(workerClass, worker)
  }

  private readonly codec: MsgpackCodec
  private readonly pending = new Map<number, PendingRequest>()
  private nextID = 1
  private exited = false
  private terminating = false

  public get alive() { return !this.exited && !this.terminating }

  public request<M extends WorkerMethodName<W>>(method: M, payload: WorkerPayload<W, M>, options: RequestOptions = {}): Promise<WorkerResult<W, M>> {
    return new Promise((resolve, reject) => {
      const {message} = this.handler(method, 'request')
      const encoded = serialize(payload, this.codec)
      const id = this.nextID++
      const timer = options.timeout == null ? null : setTimeout(() => {
        this.settle(id)?.reject(new WorkerTimeoutError(message, options.timeout!))
        void this.terminate()
      }, options.timeout)

      this.post({type: 'request', id, message, payload: encoded})
      this.pending.set(id, {resolve, reject, timer})
      this.worker.ref()
    })
  }

  public send<M extends WorkerMethodName<W>>(method: M, payload: WorkerPayload<W, M>) {
    const {message} = this.handler(method, 'event')
    this.post({type: 'event', message, payload: serialize(payload, this.codec)})
  }

  public async terminate() {
    this.terminating = true
    await this.worker.terminate()
  }

  private handler(method: string, kind: MessageHandler['kind']) {
    const handler = workerMetadata(this.workerClass).methods.get(method)
    if (handler?.kind !== kind) { throw new Error(`${this.workerClass.name}.${method} is not decorated with @${kind === 'request' ? 'handle' : 'on'}()`) }
    if (!this.alive) { throw new Error(`${this.workerClass.name} worker has exited`) }
    return handler
  }

  private post(message: ClientMessage) {
    this.worker.postMessage(message, [message.payload.buffer as ArrayBuffer])
  }

  private settle(id: number) {
    const request = this.pending.get(id)
    if (request == null) { return null }

    this.pending.delete(id)
    if (request.timer != null) { clearTimeout(request.timer) }
    if (this.pending.size === 0) { this.worker.unref() }
    return request
  }

  private onMessage = (message: ServerMessage) => {
    if (message.type === 'response') {
      this.settle(message.id)?.resolve(deserialize(message.result, this.codec))
    } else {
      this.settle(message.id)?.reject(new WorkerRequestError(message.error))
    }
  }

  private onError = (error: Error) => {
    for (const id of [...this.pending.keys()]) {
      this.settle(id)?.reject(error)
    }
  }

  private onExit = (code: number) => {
    this.exited = true
    for (const id of [...this.pending.keys()]) {
      this.settle(id)?.reject(new WorkerExitError(code))
    }
  }

}

export interface RequestOptions {
  timeout?: number
}

interface PendingRequest {
  resolve: (result: any) => void
  reject:  (error: Error) => void
  timer:   NodeJS.Timeout | null
}
