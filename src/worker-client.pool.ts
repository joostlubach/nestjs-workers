import { OnModuleDestroy } from '@nestjs/common'
import { WorkerSpawnOptions } from './spawn'
import { WorkerClass, WorkerMethodName, WorkerPayload, WorkerResult } from './types'
import { WorkerClient } from './worker.client'
import { WorkerServer } from './worker.server'

/**
 * Spreads requests over up to `size` worker threads, one request per worker at a time. Workers are spawned when
 * needed, and replaced when they exit (e.g. after a timeout).
 */
export class WorkerClientPool<W extends WorkerServer> implements OnModuleDestroy {

  constructor(
    private readonly workerClass: WorkerClass<W>,
    private readonly options: WorkerClientPoolOptions = {},
  ) {}

  private readonly idle: WorkerClient<W>[] = []
  private readonly busy = new Set<WorkerClient<W>>()
  private readonly queue: Job<W>[] = []

  private get size() { return this.options.size ?? 1 }

  public request<M extends WorkerMethodName<W>>(method: M, payload: WorkerPayload<W, M>): Promise<WorkerResult<W, M>> {
    return new Promise((resolve, reject) => {
      this.queue.push({
        run: client => client.request(method, payload, {timeout: this.options.timeout}),
        resolve,
        reject,
      })
      this.next()
    })
  }

  public async destroy() {
    for (const job of this.queue.splice(0)) {
      job.reject(new Error(`${this.workerClass.name} pool was destroyed`))
    }

    const clients = [...this.idle.splice(0), ...this.busy]
    this.busy.clear()
    await Promise.all(clients.map(client => client.terminate()))
  }

  public async onModuleDestroy() {
    await this.destroy()
  }

  private next() {
    if (this.queue.length === 0) { return }

    const client = this.takeIdle() ?? (this.busy.size < this.size ? WorkerClient.spawn(this.workerClass, this.options) : null)
    if (client == null) { return }

    const job = this.queue.shift()!
    this.busy.add(client)

    job.run(client).then(job.resolve, job.reject).finally(() => {
      this.busy.delete(client)
      if (client.alive) { this.idle.push(client) }
      this.next()
    })
  }

  private takeIdle() {
    let client: WorkerClient<W> | undefined
    while ((client = this.idle.pop()) != null) {
      if (client.alive) { return client }
    }
    return null
  }

}

export interface WorkerClientPoolOptions extends WorkerSpawnOptions {
  size?:    number
  timeout?: number
}

interface Job<W extends WorkerServer> {
  run:     (client: WorkerClient<W>) => Promise<any>
  resolve: (result: any) => void
  reject:  (error: Error) => void
}
