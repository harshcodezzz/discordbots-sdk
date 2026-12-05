import type { WebhookHandlerOptions } from "../types.js";
import { WebhookHandler, resolveWebhookHandler } from "./handler.js";

export interface ExpressRequestLike {
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  rawBody?: string | Buffer | Uint8Array;
  readableEnded?: boolean;
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  destroy?: () => unknown;
}

export interface ExpressResponseLike {
  status(code: number): ExpressResponseLike;
  json(body: unknown): unknown;
}

export type ExpressNextLike = (err?: unknown) => void;

export type ExpressMiddleware = (
  req: ExpressRequestLike,
  res: ExpressResponseLike,
  next: ExpressNextLike,
) => void;

const DEFAULT_MAX_BODY_BYTES = 1_048_576;

function readRequestStream(
  req: ExpressRequestLike,
  maxBytes: number = DEFAULT_MAX_BODY_BYTES,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let aborted = false;

    if (typeof req.on !== "function") {
      resolve(Buffer.alloc(0));
      return;
    }
    req.on("data", (chunk: unknown) => {
      if (aborted) return;
      let buf: Buffer | null = null;
      if (Buffer.isBuffer(chunk)) {
        buf = chunk;
      } else if (typeof chunk === "string") {
        buf = Buffer.from(chunk, "utf-8");
      } else if (chunk instanceof Uint8Array) {
        buf = Buffer.from(chunk);
      }
      if (!buf) return;
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        aborted = true;
        chunks.length = 0;
        req.destroy?.();
        reject(new Error(`Request body exceeds the ${maxBytes}-byte limit.`));
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      if (!aborted) resolve(Buffer.concat(chunks));
    });
    req.on("error", (err: unknown) => {
      if (!aborted) reject(err);
    });
  });
}

async function extractRawBody(
  req: ExpressRequestLike,
  maxBytes: number = DEFAULT_MAX_BODY_BYTES,
): Promise<string | Uint8Array> {
  if (Buffer.isBuffer(req.rawBody) || req.rawBody instanceof Uint8Array) {
    return req.rawBody;
  }
  if (typeof req.rawBody === "string") {
    return req.rawBody;
  }
  if (Buffer.isBuffer(req.body) || req.body instanceof Uint8Array) {
    return req.body as Uint8Array;
  }
  if (typeof req.body === "string") {
    return req.body;
  }
  if (req.body === undefined && !req.readableEnded && typeof req.on === "function") {
    return readRequestStream(req, maxBytes);
  }
  throw new Error(
    "Raw request body is unavailable. Mount this middleware before `express.json()` or use `express.raw({ type: 'application/json' })`.",
  );
}

export function createExpressMiddleware(
  handlerOrOptions: WebhookHandler | WebhookHandlerOptions,
  middlewareOptions?: { maxBodyBytes?: number },
): ExpressMiddleware {
  const handler = resolveWebhookHandler(handlerOrOptions);
  const maxBytes = middlewareOptions?.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;

  return (req, res, next) => {
    void (async () => {
      let rawBody: string | Uint8Array;
      try {
        rawBody = await extractRawBody(req, maxBytes);
      } catch (error) {
        res.status(400).json({
          ok: false,
          error: error instanceof Error ? error.message : "Unable to read raw request body.",
        });
        return;
      }

      const result = await handler.handleRaw(rawBody, req.headers);
      res.status(result.status).json(result.body);
    })().catch(next);
  };
}

export { createExpressMiddleware as expressWebhook };
export { WebhookHandler, createWebhookHandler } from "./handler.js";
