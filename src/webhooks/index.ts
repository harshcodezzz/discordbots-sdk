/**
 * Public API for @discordbots/sdk/webhook.
 *
 * Only the user-facing symbols are exported here. Internal utilities
 * (computeHmacSha256Hex, importHmacKey, getHeader, timingSafeEqualString,
 * verifyWebhookSignature, verifyWebhookTimestamp) remain in handler.ts and
 * are intentionally not part of the public subpath contract so they can be
 * refactored without semver consequences.
 */
export { WebhookHandler, createWebhookHandler, resolveWebhookHandler } from "./handler.js";
export { WebhookVerificationError } from "../core/errors.js";
export type {
  WebhookHandlerOptions,
  WebhookHandleResult,
  WebhookDeliveryContext,
  WebhookEventMap,
  WebhookListener,
  WebhookHeadersInput,
  DiscordBotsWebhookPayload,
  BotVoteWebhookPayload,
  ServerVoteWebhookPayload,
  TestWebhookPayload,
} from "../types.js";
