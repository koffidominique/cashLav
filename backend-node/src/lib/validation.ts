export class ValidationError extends Error {
  public readonly code: string = 'VALIDATION_ERROR';
  public readonly field: string | undefined;
  override readonly name: string = 'ValidationError';

  constructor(message: string, field?: string | undefined) {
    super(message);
    this.field = field;
  }
}

export class NotFoundError extends Error {
  public readonly code: string = 'NOT_FOUND';
  override readonly name: string = 'NotFoundError';
}

export class ForbiddenError extends Error {
  public readonly code: string = 'FORBIDDEN';
  override readonly name: string = 'ForbiddenError';
}

export function assertPresent<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) {
    throw new ValidationError(message);
  }
  return value;
}

export function assertMinLength(value: string, min: number, message: string): void {
  if (value.length < min) {
    throw new ValidationError(message);
  }
}

export function assertPositive(value: number, message: string): void {
  if (value <= 0) {
    throw new ValidationError(message);
  }
}

export function assertInRange(value: number, min: number, max: number, message: string): void {
  if (value < min || value > max) {
    throw new ValidationError(message);
  }
}
