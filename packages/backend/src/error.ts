export interface AppErrorOptions {
  code: string;
  message: string;
  recoverable?: boolean;
  suggestedActions?: string[];
  debug?: Record<string, unknown>;
}

export class AppError extends Error {
  public readonly code: string;
  public readonly recoverable: boolean;
  public readonly suggestedActions: string[];
  public readonly debug?: Record<string, unknown>;

  constructor(opts: AppErrorOptions) {
    super(opts.message);
    this.name = "AppError";
    this.code = opts.code;
    this.recoverable = opts.recoverable ?? false;
    this.suggestedActions = opts.suggestedActions ?? [];
    this.debug = opts.debug;
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      recoverable: this.recoverable,
      suggestedActions: this.suggestedActions,
    };
  }
}
