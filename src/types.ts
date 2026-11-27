import { WorkerServer } from './worker.server'

export type WorkerClass<W extends WorkerServer> = new () => W

export type WorkerMethodName<W> = Exclude<{
  [K in keyof W]: W[K] extends (payload: any) => any ? K : never
}[keyof W], keyof WorkerServer> & string

export type WorkerPayload<W, M extends keyof W> = W[M] extends (payload: infer P) => any ? P : never
export type WorkerResult<W, M extends keyof W> = W[M] extends (...args: any[]) => infer R ? Awaited<R> : never

export const WORKER_DATA_KEY = '$$mosdevWorker'
