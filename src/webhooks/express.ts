import type { WebhookHandlerOptions } from "../types.js";
import { WebhookHandler, resolveWebhookHandler } from "./handler.js";

export interface ExpressRequestLike {
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  rawBody?: string | Buffer | Uint8Array;
  readableEnded?: boolean;
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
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

function readRequestStream(req: ExpressRequestLike): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    if (typeof req.on !== "function") {
      resolve(Buffer.alloc(0));
      return;
    }
    req.on("data", (chunk: unknown) => {
      if (Buffer.isBuffer(chunk)) {
        chunks.push(chunk);
      } else if (typeof chunk === "string") {
        chunks.push(Buffer.from(chunk, "utf-8"));
      } else if (chunk instanceof Uint8Array) {
        chunks.push(Buffer.from(chunk));
      }
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", (err: unknown) => reject(err));
  });
}

async function extractRawBody(req: ExpressRequestLike): Promise<string | Uint8Array> {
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
    return readRequestStream(req);
  }
  throw new Error(
    "Raw request body is unavailable. Mount this middleware before `express.json()` or use `express.raw({ type: 'application/json' })`.",
  );
}

export function createExpressMiddleware(
  handlerOrOptions: WebhookHandler | WebhookHandlerOptions,
): ExpressMiddleware {
  const handler = resolveWebhookHandler(handlerOrOptions);

  return (req, res, next) => {
    void (async () => {
      let rawBody: string | Uint8Array;
      try {
        rawBody = await extractRawBody(req);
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
