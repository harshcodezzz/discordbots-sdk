import type { RateLimitInfo } from "../types.js";

export class DiscordBotsError extends Error {
  public readonly code: string;

  constructor(message: string, code = "DISCORDBOTS_ERROR", options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
  }
}

export class DiscordBotsApiError extends DiscordBotsError {
  public readonly status: number;
  public readonly path: string;
  public readonly body: unknown;
  public readonly rateLimit?: RateLimitInfo;

  constructor(
    message: string,
    details: {
      status: number;
      path: string;
      body?: unknown;
      rateLimit?: RateLimitInfo;
      code?: string;
    },
  ) {
    super(message, details.code ?? `HTTP_${details.status}`);
    this.status = details.status;
    this.path = details.path;
    this.body = details.body;
    this.rateLimit = details.rateLimit;
  }
}

export class RateLimitError extends DiscordBotsApiError {
  public readonly retryAfter: number;
  public readonly limit?: number;

  constructor(
    message: string,
    details: {
      path: string;
      body?: unknown;
      rateLimit?: RateLimitInfo;
    },
  ) {
    super(message, {
      status: 429,
      path: details.path,
      body: details.body,
      rateLimit: details.rateLimit,
      code: "RATE_LIMITED",
    });
    this.retryAfter = details.rateLimit?.retryAfter ?? 60;
    this.limit = details.rateLimit?.limit;
  }
}

export class WebhookVerificationError extends DiscordBotsError {
  public readonly status: number;

  constructor(message: string, status = 401, code = "WEBHOOK_VERIFICATION_FAILED") {
    super(message, code);
    this.status = status;
  }
}
