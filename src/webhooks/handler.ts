import { DiscordBotsError, WebhookVerificationError } from "../core/errors.js";
import type {
  BotVoteWebhookPayload,
  DiscordBotsWebhookPayload,
  ServerVoteWebhookPayload,
  TestWebhookPayload,
  WebhookDeliveryContext,
  WebhookEventMap,
  WebhookHandleResult,
  WebhookHandlerOptions,
  WebhookHeadersInput,
  WebhookListener,
} from "../types.js";

export const DEFAULT_MAX_TIMESTAMP_AGE_MS = 5 * 60 * 1000;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function getHeader(
  headers: WebhookHeadersInput,
  name: string,
): string | undefined {
  if (typeof (headers as Headers).get === "function") {
    const val = (headers as Headers).get(name);
    return val ?? undefined;
  }

  const target = name.toLowerCase();
  const record = headers as Record<string, string | string[] | undefined>;
  for (const [key, value] of Object.entries(record)) {
    if (key.toLowerCase() === target) {
      if (Array.isArray(value)) return value[0];
      return value;
    }
  }
  return undefined;
}

function toUint8Array(input: string | Uint8Array): Uint8Array {
  if (typeof input === "string") {
    return textEncoder.encode(input);
  }
  return input;
}

// FIX #3a: constantTimeEqualBytes — no early return on length mismatch.
// Accumulate length difference into diff and always iterate max(a.length, b.length)
// bytes so the comparison time is independent of secret length.
function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export function timingSafeEqualString(a: string, b: string): boolean {
  return constantTimeEqualBytes(textEncoder.encode(a), textEncoder.encode(b));
}

export async function computeHmacSha256Hex(
  key: CryptoKey,
  rawBody: string | Uint8Array,
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new WebhookVerificationError(
      "Web Crypto `crypto.subtle` is unavailable in this runtime.",
      500,
      "CRYPTO_UNAVAILABLE",
    );
  }

  const bodyBytes = toUint8Array(rawBody);
  const sigBuffer = await subtle.sign("HMAC", key, bodyBytes as BufferSource);
  return Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// FIX #3b: importHmacKey — shared helper used by WebhookHandler for key caching.
export async function importHmacKey(secret: string): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new WebhookVerificationError(
      "Web Crypto `crypto.subtle` is unavailable in this runtime.",
      500,
      "CRYPTO_UNAVAILABLE",
    );
  }
  return subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

export function verifyWebhookTimestamp(
  timestamp: string | undefined,
  options: {
    maxAgeMs?: number | false;
    requireTimestamp?: boolean;
    nowMs?: number;
  } = {},
): void {
  const maxAgeMs =
    options.maxAgeMs === undefined ? DEFAULT_MAX_TIMESTAMP_AGE_MS : options.maxAgeMs;

  if (maxAgeMs === false || maxAgeMs <= 0) {
    return;
  }

  if (!timestamp) {
    if (options.requireTimestamp) {
      throw new WebhookVerificationError(
        "Missing X-Webhook-Timestamp header.",
        400,
        "MISSING_TIMESTAMP",
      );
    }
    return;
  }

  const sentTime = new Date(timestamp).getTime();
  const now = options.nowMs ?? Date.now();
  if (Number.isNaN(sentTime) || Math.abs(now - sentTime) > maxAgeMs) {
    throw new WebhookVerificationError(
      "Webhook timestamp expired or invalid.",
      400,
      "TIMESTAMP_EXPIRED",
    );
  }
}

// FIX #3c: verifyWebhookSignature — signature is now verified BEFORE timestamp.
// Timestamp is replay-prevention only; it only matters once the caller is authenticated.
// FIX #3d: Authorization fallback defaults to false (opt-in) and strips Bearer prefix.
export async function verifyWebhookSignature(
  rawBody: string | Uint8Array,
  headers: WebhookHeadersInput,
  options: {
    secret: string;
    cryptoKey?: CryptoKey;
    maxTimestampAgeMs?: number | false;
    requireTimestamp?: boolean;
    allowAuthorizationFallback?: boolean;
    nowMs?: number;
  },
): Promise<WebhookDeliveryContext> {
  if (!options.secret) {
    throw new WebhookVerificationError(
      "Webhook secret is required for verification.",
      500,
      "MISSING_SECRET",
    );
  }

  const signature = getHeader(headers, "x-webhook-signature-256");
  const timestamp = getHeader(headers, "x-webhook-timestamp");
  const authHeader = getHeader(headers, "authorization");
  const eventHeader = getHeader(headers, "x-webhook-event");
  const deliveryId = getHeader(headers, "x-webhook-delivery");

  // HMAC path: verify signature first, then timestamp.
  if (signature) {
    const normalizedSig = signature.trim().replace(/^sha256=/i, "").toLowerCase();

    const key = options.cryptoKey ?? (await importHmacKey(options.secret));
    const expectedSig = await computeHmacSha256Hex(key, rawBody);

    if (!timingSafeEqualString(normalizedSig, expectedSig)) {
      throw new WebhookVerificationError(
        "Invalid webhook signature.",
        401,
        "INVALID_SIGNATURE",
      );
    }

    // Timestamp check runs only after the signature is confirmed valid.
    verifyWebhookTimestamp(timestamp, {
      maxAgeMs: options.maxTimestampAgeMs,
      requireTimestamp: options.requireTimestamp,
      nowMs: options.nowMs,
    });

    return {
      eventHeader,
      deliveryId,
      timestamp,
      signature: normalizedSig,
      verifiedBy: "hmac-sha256",
    };
  }

  // Authorization fallback: opt-in only (default false).
  // FIX: strip "Bearer " prefix before comparing so standard Authorization headers work.
  const allowAuth = options.allowAuthorizationFallback ?? false;
  if (allowAuth && authHeader) {
    const normalizedAuth = authHeader.replace(/^Bearer\s+/i, "");
    if (!timingSafeEqualString(normalizedAuth, options.secret)) {
      throw new WebhookVerificationError(
        "Invalid authorization token.",
        401,
        "INVALID_AUTHORIZATION",
      );
    }

    // Timestamp check after authorization is confirmed.
    verifyWebhookTimestamp(timestamp, {
      maxAgeMs: options.maxTimestampAgeMs,
      requireTimestamp: options.requireTimestamp,
      nowMs: options.nowMs,
    });

    return {
      eventHeader,
      deliveryId,
      timestamp,
      verifiedBy: "authorization",
    };
  }

  throw new WebhookVerificationError(
    "Missing webhook signature and authorization headers.",
    401,
    "MISSING_SIGNATURE",
  );
}

export class WebhookHandler {
  private readonly options: WebhookHandlerOptions;
  // FIX #3e: Cache the imported CryptoKey so subtle.importKey is not called per request.
  private _cryptoKey?: CryptoKey;

  private readonly listeners: {
    [K in keyof WebhookEventMap]: Set<WebhookListener<WebhookEventMap[K]>>;
  } = {
    vote: new Set(),
    botVote: new Set(),
    serverVote: new Set(),
    test: new Set(),
    any: new Set(),
  };

  constructor(options: WebhookHandlerOptions) {
    // FIX #3f: Throw DiscordBotsError (not WebhookVerificationError) for misconfiguration.
    // WebhookVerificationError carries an HTTP status code intended for request responses,
    // which is semantically wrong in a constructor context.
    if (!options?.secret) {
      throw new DiscordBotsError(
        "WebhookHandler requires a `secret`.",
        "MISSING_SECRET",
      );
    }
    this.options = options;

    if (options.onVote) this.on("vote", options.onVote);
    if (options.onBotVote) this.on("botVote", options.onBotVote);
    if (options.onServerVote) this.on("serverVote", options.onServerVote);
    if (options.onTest) this.on("test", options.onTest);
  }

  private async getCryptoKey(): Promise<CryptoKey> {
    if (!this._cryptoKey) {
      this._cryptoKey = await importHmacKey(this.options.secret);
    }
    return this._cryptoKey;
  }

  public on<K extends keyof WebhookEventMap>(
    event: K,
    listener: WebhookListener<WebhookEventMap[K]>,
  ): this {
    this.listeners[event].add(listener);
    return this;
  }

  public off<K extends keyof WebhookEventMap>(
    event: K,
    listener: WebhookListener<WebhookEventMap[K]>,
  ): this {
    this.listeners[event].delete(listener);
    return this;
  }

  public async verifyAndParse(
    rawBody: string | Uint8Array,
    headers: WebhookHeadersInput,
  ): Promise<{
    payload: DiscordBotsWebhookPayload;
    context: WebhookDeliveryContext;
  }> {
    const context = await verifyWebhookSignature(rawBody, headers, {
      secret: this.options.secret,
      cryptoKey: await this.getCryptoKey(),
      maxTimestampAgeMs: this.options.maxTimestampAgeMs,
      requireTimestamp: this.options.requireTimestamp,
      allowAuthorizationFallback: this.options.allowAuthorizationFallback,
    });

    const bodyText = typeof rawBody === "string" ? rawBody : textDecoder.decode(rawBody);
    let payload: DiscordBotsWebhookPayload;
    try {
      payload = JSON.parse(bodyText) as DiscordBotsWebhookPayload;
    } catch {
      throw new WebhookVerificationError(
        "Invalid JSON webhook payload.",
        400,
        "INVALID_PAYLOAD",
      );
    }

    if (!payload || typeof payload !== "object" || !("event" in payload)) {
      throw new WebhookVerificationError(
        "Malformed webhook payload: missing `event` field.",
        400,
        "INVALID_PAYLOAD",
      );
    }

    return { payload, context };
  }

  public async dispatch(
    payload: DiscordBotsWebhookPayload,
    context: WebhookDeliveryContext,
  ): Promise<void> {
    for (const listener of this.listeners.any) {
      await listener(payload, context);
    }

    if (payload.event === "VOTE") {
      for (const listener of this.listeners.vote) {
        await listener(payload, context);
      }
      if (payload.type === "BOT_VOTE") {
        for (const listener of this.listeners.botVote) {
          await listener(payload as BotVoteWebhookPayload, context);
        }
      } else if (payload.type === "SERVER_VOTE") {
        for (const listener of this.listeners.serverVote) {
          await listener(payload as ServerVoteWebhookPayload, context);
        }
      }
    } else if (payload.event === "TEST") {
      for (const listener of this.listeners.test) {
        await listener(payload as TestWebhookPayload, context);
      }
    }
  }

  public async handleRaw(
    rawBody: string | Uint8Array,
    headers: WebhookHeadersInput,
  ): Promise<WebhookHandleResult> {
    let verified: {
      payload: DiscordBotsWebhookPayload;
      context: WebhookDeliveryContext;
    };

    try {
      verified = await this.verifyAndParse(rawBody, headers);
    } catch (error) {
      if (error instanceof WebhookVerificationError) {
        return {
          ok: false,
          status: error.status,
          body: { ok: false, error: error.message, code: error.code },
        };
      }
      return {
        ok: false,
        status: 400,
        body: { ok: false, error: "Webhook verification failed." },
      };
    }

    try {
      await this.dispatch(verified.payload, verified.context);
    } catch (error) {
      if (this.options.onError) {
        await this.options.onError(error, verified.payload);
      }
      return {
        ok: false,
        status: 500,
        body: {
          ok: false,
          error: error instanceof Error ? error.message : "Webhook listener error.",
        },
        payload: verified.payload,
        context: verified.context,
      };
    }

    return {
      ok: true,
      status: 200,
      body: { received: true },
      payload: verified.payload,
      context: verified.context,
    };
  }

  public async handleWebRequest(request: Request): Promise<Response> {
    if (request.method.toUpperCase() !== "POST") {
      return new Response(JSON.stringify({ ok: false, error: "Method Not Allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json", Allow: "POST" },
      });
    }

    const rawBody = await request.text();
    const result = await this.handleRaw(rawBody, request.headers);
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export function createWebhookHandler(options: WebhookHandlerOptions): WebhookHandler {
  return new WebhookHandler(options);
}

export function resolveWebhookHandler(
  handlerOrOptions: WebhookHandler | WebhookHandlerOptions,
): WebhookHandler {
  return handlerOrOptions instanceof WebhookHandler
    ? handlerOrOptions
    : new WebhookHandler(handlerOrOptions);
}
