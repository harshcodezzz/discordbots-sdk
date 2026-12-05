# Changelog

All notable changes to `@discordbots/sdk` are documented here.  
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [Unreleased]

### Security
- **`constantTimeEqualBytes`**: Removed early return on length mismatch. The comparison now always iterates `max(a.length, b.length)` bytes, eliminating a timing side-channel that leaked secret length on the Authorization fallback path.
- **Verification order**: HMAC signature is now verified **before** the timestamp check. Previously, timestamp validation ran first, allowing an attacker to probe the replay window without a valid signature.
- **Authorization fallback default**: `allowAuthorizationFallback` now defaults to `false` (opt-in). The previous opt-out default silently downgraded HMAC-SHA256 verification to a plaintext token comparison for any request missing `X-Webhook-Signature-256`.
- **Bearer prefix stripping**: The Authorization fallback now strips a `Bearer ` scheme prefix before comparing, so `Authorization: Bearer <secret>` works correctly.

### Fixed
- **Duplicate interface declarations**: `HeartbeatResult`, `HeartbeatOptions`, and `HeartbeatHandle` were declared twice in `src/types.ts`. The duplicate set has been removed.
- **`WebhookHandler` constructor error class**: The constructor now throws `DiscordBotsError` (not `WebhookVerificationError`) when no secret is provided. `WebhookVerificationError` carries an HTTP status code intended for request responses, which was semantically incorrect in a constructor context.
- **`postNow()` error propagation**: `onPosted` errors thrown inside `autoPost().postNow()` are now routed through `onError`, matching the behaviour of the interval-driven `checkAndPost` path.
- **Missing bot ID**: `getBot()`, `syncCommands()`, `checkVote()`, and `postStats()` now throw `DiscordBotsError("No bot ID resolved.", "MISSING_BOT_ID")` when no bot ID can be resolved, instead of silently falling back to list endpoints with incorrect return types.
- **API key format guard**: The `DiscordBots` constructor now rejects strings starting with `Bot ` or `Bearer `, which are Discord bot tokens rather than DiscordBots.in API keys.

### Changed
- **User-Agent version**: `HttpClient` now reads the version from `src/version.ts` (`SDK_VERSION`) instead of the hardcoded `"1.0.0"` string. Update `src/version.ts` on each release.
- **HMAC key caching**: `WebhookHandler` caches the imported `CryptoKey` on first use. `subtle.importKey` is no longer called on every incoming webhook request.
- **`computeHmacSha256Hex` signature**: Now accepts a pre-imported `CryptoKey` instead of a raw secret string, enabling key reuse across requests.
- **Express stream body size**: `readRequestStream` now enforces a 1 MiB default limit. Requests exceeding the limit are rejected with an error that surfaces as HTTP 400. The limit is configurable via `createExpressMiddleware(options, { maxBodyBytes })`.
- **Rate-limit retry**: `HttpClientConfig` accepts an optional `retryOnRateLimit: boolean` flag. When set, a single automatic retry is performed after waiting `retryAfter` seconds (capped at 60 s) on a 429 response.
- **`postStats` overloads**: Explicit TypeScript function overload signatures have been added, giving per-pattern IDE completions.
- **`./webhook` subpath**: Now points to `src/webhooks/index.ts` (a barrel) instead of `handler.ts` directly. Internal utilities (`computeHmacSha256Hex`, `verifyWebhookSignature`, etc.) are no longer part of the public API contract.
- **Main entry (`src/index.ts`)**: Internal helpers (`HttpClient`, `parseRateLimitHeaders`, djs utilities) have been removed from the public main export to reduce the breaking-change surface.

### Added
- `src/version.ts`: Single source of truth for the SDK version string.
- `src/webhooks/index.ts`: Public barrel for `@discordbots/sdk/webhook`.
- `"sideEffects": false` in `package.json` to enable bundler tree-shaking.
- `getServer()` documented in README.
- `poster.postNow()` and `hb.sendNow()` / `hb.stop()` examples added to README.
- Webhook security section in README explaining `allowAuthorizationFallback`.
- `DiscordBotsClient` alias documented in README.

---

## [1.0.8] — prior release

Initial public release series. See repository commit history for details.
