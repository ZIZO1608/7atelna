import type { ErrorCode } from '../shared/types.ts';

const STATUS: Record<ErrorCode, 400 | 401 | 403 | 404 | 409 | 410 | 413 | 415 | 429 | 500 | 507> = {
  'bad-request': 400,
  'bad-code': 400,
  login: 401,
  forbidden: 403,
  muted: 403,
  'not-found': 404,
  closed: 409,
  break: 409,
  'card-waiting': 409,
  'battle-over': 409,
  'code-taken': 409,
  ended: 410,
  'too-big': 413,
  'not-audio': 415,
  video: 415,
  cooldown: 429,
  'too-fast': 429,
  server: 500,
  'storage-full': 507,
};

/** An answer the visitor should see, as opposed to a bug. */
export class Refusal extends Error {
  readonly code: ErrorCode;
  readonly retryAt: number | undefined;
  constructor(code: ErrorCode, retryAt?: number) {
    super(code);
    this.code = code;
    this.retryAt = retryAt;
  }
  get status() {
    return STATUS[this.code];
  }
}
