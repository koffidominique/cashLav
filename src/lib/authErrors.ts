export class AuthUnavailableError extends Error {
  readonly transient: boolean;
  readonly status?: number;

  constructor(
    message: string,
    options: { transient?: boolean; status?: number; cause?: unknown } = {},
  ) {
    super(message);
    this.name = 'AuthUnavailableError';
    this.transient = options.transient ?? true;
    this.status = options.status;
    if (options.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
  }
}

export function isTransientAuthError(error: unknown): boolean {
  if (error instanceof AuthUnavailableError) return error.transient;
  if (error instanceof TypeError) return true;
  const code = (error as { code?: unknown }).code;
  return (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EPIPE' ||
    code === 'EAI_AGAIN'
  );
}