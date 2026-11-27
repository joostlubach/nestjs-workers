/**
 * Base class for worker servers. Decorate the class with `@Worker(__filename)` and its methods with `@handle()` or
 * `@on()`.
 */
export abstract class WorkerServer {}
