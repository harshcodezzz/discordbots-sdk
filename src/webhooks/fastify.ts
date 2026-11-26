import type { WebhookHandlerOptions } from "../types.js";
import { WebhookHandler, resolveWebhookHandler } from "./handler.js";

export interface FastifyRequestLike {
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  rawBody?: string | Buffer | Uint8Array;
}

export interface FastifyReplyLike {
  code(statusCode: number): FastifyReplyLike;
  status?(statusCode: number): FastifyReplyLike;
  send(payload?: unknown): unknown;
}

export interface FastifyInstanceLike {
  addContentTypeParser(
    contentType: string,
    opts: { parseAs: "buffer" | "string" },
    parser: (
      req: FastifyRequestLike,
      body: Buffer | string,
      done: (err: Error | null, body?: unknown) => void,
    ) => void,
  ): unknown;
  post(
    path: string,
    handler: (request: FastifyRequestLike, reply: FastifyReplyLike) => Promise<unknown>,
  ): unknown;
}

export type FastifyWebhookRouteHandler = (
  request: FastifyRequestLike,
  reply: FastifyReplyLike,
) => Promise<void>;

export interface FastifyWebhookPluginOptions extends WebhookHandlerOptions {
  path?: string;
}

function extractFastifyRawBody(request: FastifyRequestLike): string | Uint8Array {
  if (Buffer.isBuffer(request.rawBody) || request.rawBody instanceof Uint8Array) {
    return request.rawBody;
  }
  if (typeof request.rawBody === "string") {
    return request.rawBody;
  }
  if (Buffer.isBuffer(request.body) || request.body instanceof Uint8Array) {
    return request.body as Uint8Array;
  }
  if (typeof request.body === "string") {
    return request.body;
  }
  throw new Error(
    "Raw request body is unavailable. Register `fastifyWebhookPlugin` or configure a raw-body parser for `application/json`.",
  );
}

export function createFastifyHandler(
  handlerOrOptions: WebhookHandler | WebhookHandlerOptions,
): FastifyWebhookRouteHandler {
  const handler = resolveWebhookHandler(handlerOrOptions);

  return async (request, reply) => {
    let rawBody: string | Uint8Array;
    try {
      rawBody = extractFastifyRawBody(request);
    } catch (error) {
      await reply.code(400).send({
        ok: false,
        error: error instanceof Error ? error.message : "Unable to read raw request body.",
      });
      return;
    }

    const result = await handler.handleRaw(rawBody, request.headers);
    await reply.code(result.status).send(result.body);
  };
}

export async function fastifyWebhookPlugin(
  fastify: FastifyInstanceLike,
  options: FastifyWebhookPluginOptions,
): Promise<void> {
  const { path = "/webhook", ...handlerOptions } = options;
  const handler = new WebhookHandler(handlerOptions);

  fastify.addContentTypeParser(
    "application/json",
    { parseAs: "buffer" },
    (_req, body, done) => {
      done(null, body);
    },
  );

  fastify.post(path, createFastifyHandler(handler));
}

export { createFastifyHandler as fastifyWebhook };
export { WebhookHandler, createWebhookHandler } from "./handler.js";
