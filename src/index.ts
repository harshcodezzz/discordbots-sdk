/**
 * @discordbots/sdk — main entry point.
 *
 * User-facing exports only. Internal utilities (HttpClient, parseRateLimitHeaders,
 * djs helpers, etc.) are intentionally not exported here to keep the public API
 * surface minimal and allow internal refactoring without semver consequences.
 *
 * If you need low-level access for advanced use cases, import from the specific
 * internal modules directly — but be aware those are considered unstable and may
 * change between minor/patch releases.
 */

export {
  DEFAULT_MONITOR_BASE_URL,
  DiscordBots,
  /**
   * Alias for `DiscordBots`. Both names are stable and interchangeable.
   * @example import { DiscordBotsClient } from "@discordbots/sdk";
   */
  DiscordBots as DiscordBotsClient,
} from "./client/discordbots.js";
export { DEFAULT_PUBLIC_BASE_URL, PublicDirectoryClient } from "./client/public.js";
export {
  DiscordBotsApiError,
  DiscordBotsError,
  RateLimitError,
  WebhookVerificationError,
} from "./core/errors.js";
export { DEFAULT_API_BASE_URL } from "./core/http.js";
export type * from "./types.js";
