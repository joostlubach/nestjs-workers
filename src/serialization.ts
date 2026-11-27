import MsgpackCodec from '@mosdev/msgpack-codec'

/**
 * Encodes a value for `postMessage` with the given msgpack codec, so any type it has an extension for survives. Before
 * that, class instances become plain objects with their getters evaluated, and cycles are cut. Functions can't be sent
 * along, so a value holding one is refused rather than sent with something missing.
 */
export function serialize(value: unknown, codec: MsgpackCodec): Uint8Array {
  // Copied into an exact-size buffer of its own, so it can be transferred rather than cloned.
  return new Uint8Array(codec.encode(prepare(value, codec, [])))
}

export function deserialize(data: Uint8Array, codec: MsgpackCodec): any {
  return toBuffers(codec.decode(data))
}

function prepare(value: unknown, codec: MsgpackCodec, ancestors: object[]): unknown {
  if (typeof value === 'function') { throw new TypeError("A worker message can't contain functions; pass plain data instead") }
  if (typeof value === 'symbol') { return undefined }
  if (value == null || typeof value !== 'object') { return value }
  if (ancestors.includes(value)) { return undefined }

  const nested = [...ancestors, value]
  if (Array.isArray(value)) { return value.map(item => prepare(item, codec, nested)) }
  if (value instanceof Map) { return new Map(Array.from(value, ([k, v]) => [prepare(k, codec, nested), prepare(v, codec, nested)])) }
  if (value instanceof Set) { return new Set(Array.from(value, item => prepare(item, codec, nested))) }

  if (codec.isExtensionType(value)) { return value }
  if (value instanceof Date || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) { return value }

  // Undefined values are left out, as msgpack would turn them into nulls.
  const result: Record<string, unknown> = {}
  const assign = (key: string, item: unknown) => {
    const prepared = prepare(item, codec, nested)
    if (prepared !== undefined) { result[key] = prepared }
  }

  for (const [key, item] of Object.entries(value)) {
    assign(key, item)
  }
  for (const key of prototypeGetters(value)) {
    if (Object.hasOwn(value, key)) { continue }
    try {
      assign(key, (value as any)[key])
    } catch {
      // A getter that can't be evaluated isn't something the worker can use either.
    }
  }
  return result
}

function prototypeGetters(value: object): string[] {
  const keys: string[] = []
  for (let proto = Object.getPrototypeOf(value); proto != null && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
      if (descriptor.get != null) { keys.push(key) }
    }
  }
  return keys
}

// msgpack decodes binary data as views on the message; Node code expects buffers of its own.
function toBuffers(value: unknown): any {
  if (value instanceof Uint8Array) { return Buffer.from(value) }
  if (value == null || typeof value !== 'object') { return value }
  if (Array.isArray(value)) { return value.map(toBuffers) }
  if (value instanceof Map) { return new Map(Array.from(value, ([k, v]) => [toBuffers(k), toBuffers(v)])) }
  if (value instanceof Set) { return new Set(Array.from(value, toBuffers)) }
  if (Object.getPrototypeOf(value) !== Object.prototype) { return value }

  const result: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    result[key] = toBuffers(item)
  }
  return result
}
