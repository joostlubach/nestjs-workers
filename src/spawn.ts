import * as FS from 'fs'
import { createRequire } from 'module'
import * as path from 'path'
import { Worker } from 'worker_threads'

/**
 * Spawns a worker thread for the given script. A TypeScript script (when running from source, e.g. under ts-node or
 * vitest) is run through ts-node, using the nearest tsconfig.json.
 */
export function spawnWorker(file: string, workerData: unknown, options: WorkerSpawnOptions = {}): Worker {
  const worker = new Worker(file, {
    workerData,
    ...isTypeScript(file) ? typeScriptOptions(file, options.typescript ?? {}) : {},
  })

  // Clients ref the worker while they wait for it; an idle worker shouldn't keep the process alive.
  worker.unref()
  return worker
}

export interface WorkerSpawnOptions {
  typescript?: TypeScriptOptions
}

export interface TypeScriptOptions {
  /** Modules to preload. Defaults to ts-node/register and, if installed, tsconfig-paths/register. */
  register?: string[]

  /** Defaults to the tsconfig.json nearest to the worker script. */
  project?: string
}

const DEFAULT_REGISTER = ['ts-node/register', 'tsconfig-paths/register']

function isTypeScript(file: string) {
  return /\.[cm]?tsx?$/.test(file)
}

function typeScriptOptions(file: string, options: TypeScriptOptions) {
  const require = createRequire(file)
  const tryResolve = (id: string) => {
    try {
      return [require.resolve(id)]
    } catch {
      return []
    }
  }

  const register = options.register?.map(id => require.resolve(id)) ?? DEFAULT_REGISTER.flatMap(tryResolve)
  const project = options.project ?? findUp(path.dirname(file), 'tsconfig.json')

  return {
    execArgv: register.flatMap(it => ['-r', it]),
    env:      {
      ...process.env,
      TS_NODE_TRANSPILE_ONLY: '1',
      ...project != null ? {TS_NODE_PROJECT: project} : {},
    },
  }
}

function findUp(dir: string, name: string): string | null {
  const candidate = path.join(dir, name)
  if (FS.existsSync(candidate)) { return candidate }

  const parent = path.dirname(dir)
  return parent === dir ? null : findUp(parent, name)
}
