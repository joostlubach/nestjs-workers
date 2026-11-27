export type ClientMessage =
  | {type: 'request', id: number, message: string, payload: Uint8Array}
  | {type: 'event', message: string, payload: Uint8Array}

export type ServerMessage =
  | {type: 'response', id: number, result: Uint8Array}
  | {type: 'error', id: number, error: SerializedError}

export interface SerializedError {
  name:    string
  message: string
  stack?:  string
}
