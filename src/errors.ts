import { SerializedError } from './protocol'

/** An error thrown by a handler in the worker. */
export class WorkerRequestError extends Error {

  constructor(error: SerializedError) {
    super(error.message)
    this.remoteName = error.name
    this.stack = error.stack
  }

  public readonly remoteName: string

}

export class WorkerTimeoutError extends Error {

  constructor(message: string, timeout: number) {
    super(`Worker request "${message}" took longer than ${timeout}ms`)
  }

}

export class WorkerExitError extends Error {

  constructor(code: number) {
    super(`Worker exited with code ${code}`)
  }

}

export function serializeError(error: unknown): SerializedError {
  if (error instanceof Error) {
    return {name: error.name, message: error.message, stack: error.stack}
  } else {
    return {name: 'Error', message: String(error)}
  }
}
