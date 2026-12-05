import type { ApiResponse, FetchLike, RateLimitInfo, RequestOptions } from "../types.js";
import { SDK_VERSION } from "../version.js";
import { DiscordBotsApiError, DiscordBotsError, RateLimitError } from "./errors.js";

export const DEFAULT_API_BASE_URL = "https://api.discordbots.in/api/v1";
export const DEFAULT_TIMEOUT_MS = 10_000;

export interface HttpClientConfig {
  baseUrl?: string;
  apiKey?: string;
  authHeader?: "bearer" | "x-api-key";
  timeoutMs?: number;
  fetch?: FetchLike;
  userAgent?: string;
  // FIX: opt-in automatic retry on 429. Waits retryAfter seconds (max 60s) and retries once.
  retryOnRateLimit?: boolean;
}

export function parseRateLimitHeaders(headers: Headers): RateLimitInfo | undefined {
  const limitRaw = headers.get("x-ratelimit-limit");
  const remainingRaw = headers.get("x-ratelimit-remaining");
  const resetRaw = headers.get("x-ratelimit-reset");
  const retryAfterRaw = headers.get("retry-after");

  if (!limitRaw && !remainingRaw && !resetRaw && !retryAfterRaw) {
    return undefined;
  }

  const toInt = (val: string | null): number | undefined => {
    if (!val) return undefined;
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  return {
    limit: toInt(limitRaw),
    remaining: toInt(remainingRaw),
    reset: toInt(resetRaw),
    retryAfter: toInt(retryAfterRaw),
  };
}

export class HttpClient {
  public readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly authHeader: "bearer" | "x-api-key";
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;
  private readonly userAgent: string;
  private readonly retryOnRateLimit: boolean;

  constructor(config: HttpClientConfig = {}) {
    this.baseUrl = (config.baseUrl ?? DEFAULT_API_BASE_URL).replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.authHeader = config.authHeader ?? "bearer";
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryOnRateLimit = config.retryOnRateLimit ?? false;

    // FIX: use SDK_VERSION from version.ts so User-Agent stays accurate across releases.
    this.userAgent = config.userAgent
      ? `@discordbots/sdk (${config.userAgent})`
      : `@discordbots/sdk/${SDK_VERSION}`;

    const resolvedFetch = config.fetch ?? globalThis.fetch;
    if (typeof resolvedFetch !== "function") {
      throw new DiscordBotsError(
        "Global `fetch` is unavailable. Provide a custom `fetch` implementation or use Node.js 18+.",
        "FETCH_UNAVAILABLE",
      );
    }
    this.fetchImpl = resolvedFetch;
  }

  public buildUrl(
    path: string,
    query?: Record<string, string | number | boolean | undefined>,
  ): string {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${normalizedPath}`);

    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    return url.toString();
  }

  public async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    options?: RequestOptions & {
      body?: unknown;
      query?: Record<string, string | number | boolean | undefined>;
      requireAuth?: boolean;
    },
  ): Promise<T> {
    if (options?.requireAuth && !this.apiKey) {
      throw new DiscordBotsError(
        "An API key is required for this endpoint.",
        "MISSING_API_KEY",
      );
    }

    const url = this.buildUrl(path, options?.query);
    const headers: Record<string, string> = {
      Accept: "application/json",
      "User-Agent": this.userAgent,
      ...options?.headers,
    };

    if (this.apiKey) {
      if (this.authHeader === "x-api-key") {
        headers["x-api-key"] = this.apiKey;
      } else {
        headers["Authorization"] = `Bearer ${this.apiKey}`;
      }
    }

    let serializedBody: string | undefined;
    if (options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      serializedBody = JSON.stringify(options.body);
    }

    const result = await this._fetchOnce<T>(method, url, headers, serializedBody, path, options);

    // FIX: automatic single retry after rate-limit delay when retryOnRateLimit is enabled.
    if (result instanceof RateLimitError && this.retryOnRateLimit) {
      const waitMs = Math.min((result.retryAfter ?? 1) * 1000, 60_000);
      await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
      return this._fetchOnce<T>(method, url, headers, serializedBody, path, options) as Promise<T>;
    }

    if (result instanceof Error) throw result;
    return result as T;
  }

  private async _fetchOnce<T>(
    method: string,
    url: string,
    headers: Record<string, string>,
    body: string | undefined,
    path: string,
    options?: RequestOptions & { timeoutMs?: number },
  ): Promise<T | RateLimitError | DiscordBotsApiError | DiscordBotsError> {
    const timeoutMs = options?.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    let timedOut = false;

    const onParentAbort = () => controller.abort(options?.signal?.reason);
    if (options?.signal) {
      if (options.signal.aborted) {
        controller.abort(options.signal.reason);
      } else {
        options.signal.addEventListener("abort", onParentAbort, { once: true });
      }
    }

    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
          }, timeoutMs)
        : undefined;

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body,
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut) {
        return new DiscordBotsError(
          `Request to ${path} timed out after ${timeoutMs}ms`,
          "REQUEST_TIMEOUT",
          { cause: error },
        );
      }
      return new DiscordBotsError(
        `Network request to ${path} failed: ${error instanceof Error ? error.message : String(error)}`,
        "NETWORK_ERROR",
        { cause: error },
      );
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      options?.signal?.removeEventListener("abort", onParentAbort);
    }

    const rateLimit = parseRateLimitHeaders(response.headers);
    const rawText = await response.text();
    let parsed: unknown = undefined;

    if (rawText.length > 0) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    }

    if (!response.ok) {
      const errorMessage = extractErrorMessage(parsed, response.status, response.statusText);
      if (response.status === 429) {
        return new RateLimitError(errorMessage, {
          path,
          body: parsed,
          rateLimit,
        });
      }
      return new DiscordBotsApiError(errorMessage, {
        status: response.status,
        path,
        body: parsed,
        rateLimit,
      });
    }

    if (isApiEnvelope<T>(parsed)) {
      if (!parsed.success) {
        return new DiscordBotsApiError(parsed.message || "API request returned success: false", {
          status: response.status,
          path,
          body: parsed,
          rateLimit,
          code: "API_FAILURE",
        });
      }
      return parsed.data;
    }

    return parsed as T;
  }

  public get<T>(
    path: string,
    options?: RequestOptions & {
      query?: Record<string, string | number | boolean | undefined>;
      requireAuth?: boolean;
    },
  ): Promise<T> {
    return this.request<T>("GET", path, options);
  }

  public post<T>(
    path: string,
    body?: unknown,
    options?: RequestOptions & { requireAuth?: boolean },
  ): Promise<T> {
    return this.request<T>("POST", path, { ...options, body });
  }

  public put<T>(
    path: string,
    body?: unknown,
    options?: RequestOptions & { requireAuth?: boolean },
  ): Promise<T> {
    return this.request<T>("PUT", path, { ...options, body });
  }
}

function isApiEnvelope<T>(value: unknown): value is ApiResponse<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "success" in value &&
    typeof (value as { success: unknown }).success === "boolean" &&
    "data" in value
  );
}

function extractErrorMessage(body: unknown, status: number, statusText: string): string {
  if (typeof body === "object" && body !== null) {
    const record = body as Record<string, unknown>;
    if (typeof record.message === "string" && record.message.trim()) {
      return record.message;
    }
    if (typeof record.error === "string" && record.error.trim()) {
      return record.error;
    }
    if (typeof record.detail === "string" && record.detail.trim()) {
      return record.detail;
    }
  }
  if (typeof body === "string" && body.trim()) {
    return body.trim();
  }
  return `HTTP ${status}${statusText ? ` ${statusText}` : ""}`;
}
