# @discordbots/sdk

Official TypeScript/JavaScript SDK for [DiscordBots.in](https://discordbots.in) — Bot API, Public Directory, `discord.js` integration, and Webhook verification.

## Installation

```bash
npm install @discordbots/sdk
```

Requires **Node.js 18+**.

## Subpath Exports

| Import                     | Purpose                                                 |
| -------------------------- | ------------------------------------------------------- |
| `@discordbots/sdk`         | Bot API, `discord.js` integration, and public directory |
| `@discordbots/sdk/webhook` | Standalone webhook handler                              |
| `@discordbots/sdk/express` | Express webhook middleware                              |
| `@discordbots/sdk/fastify` | Fastify webhook plugin and route handler                |
| `@discordbots/sdk/types`   | TypeScript types and payload interfaces                 |

---

## Bot API

```ts
import { DiscordBots } from "@discordbots/sdk";

const sdk = new DiscordBots({
  apiKey: process.env.DISCORDBOTS_API_KEY!,
});

// Get bot profile, vote totals, and registered commands
const profile = await sdk.getBot();

// Update server and shard count
await sdk.postStats({ serverCount: 1520, shardCount: 2 });

// Sync slash commands to your public listing
await sdk.syncCommands([
  {
    name: "play",
    description: "Plays a track",
    category: "Music",
    usage: "/play <song>",
  },
  { name: "skip", description: "Skips the current track", category: "Music" },
]);

// Check if a user has an active vote (12-hour cooldown)
const voted = await sdk.hasVoted("123456789012345678");
const voteDetails = await sdk.checkVote("123456789012345678");

// Send a single bot heartbeat (POST https://bot-monitor.discordbots.in/api/v1/heartbeat)
const hb = await sdk.heartbeat(); // { discordbotId: "...", status: "online" }

// Or run automatic 1-minute heartbeats (waits for clientReady if `client` is attached)
const hb = sdk.startHeartbeat({
  onHeartbeat: (res) => console.log(`Heartbeat ${res.status}`),
  onError: (err) => console.error("Heartbeat failed:", err),
});

// Manually trigger a heartbeat or stop the interval:
await hb.sendNow();
hb.stop();
```

---

## `discord.js` Integration

Pass your `discord.js` `Client` directly to `DiscordBots` or to `postStats`, `syncCommands`, and `autoPost`:

```ts
import { Client, GatewayIntentBits } from "discord.js";
import { DiscordBots } from "@discordbots/sdk";

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const sdk = new DiscordBots({
  apiKey: process.env.DISCORDBOTS_API_KEY!,
  client,
});

// Checks every 60s and only posts when serverCount or shardCount changes.
// Posts immediately on initial run once the client is ready.
const poster = sdk.autoPost({
  onPosted: (result) => console.log(`Posted ${result.serverCount} servers`),
  onError: (err) => console.error("Failed to post stats:", err),
});

client.once("clientReady", async () => {
  await sdk.syncCommands(client);
});

client.login(process.env.DISCORD_TOKEN);
```

You can also manually post or stop the auto-poster at any time:

```ts
await sdk.postStats(client);
poster.stop();
await poster.postNow(); // force an immediate post outside the interval
```

---

## Public Directory

Browse public bots, servers, and categories without an API key:

```ts
import { PublicDirectoryClient } from "@discordbots/sdk";

const directory = new PublicDirectoryClient();

const bots = await directory.getBots({ search: "music", page: 1, limit: 10 });
const bot = await directory.getBot("932627636079976489");
const servers = await directory.getServers({ sort: "votes" });
const categories = await directory.getCategories();
```

_(Also available on an authenticated instance via `sdk.directory`.)_

You can also look up a single server:

```ts
const server = await directory.getServer("123456789012345678");
```

---

## Webhooks

All webhook handlers verify `X-Webhook-Signature-256` (HMAC-SHA256 over the raw body), validate `X-Webhook-Timestamp` (5-minute replay window), and support `Authorization` header fallback.

### Standalone (`@discordbots/sdk/webhook`)

Works with Next.js App Router, Cloudflare Workers, Hono, Deno, Bun, or any Web Standard `Request`/`Response` runtime:

```ts
import { WebhookHandler } from "@discordbots/sdk/webhook";

const webhook = new WebhookHandler({
  secret: process.env.DISCORDBOTS_WEBHOOK_SECRET!,
});

webhook.on("botVote", async (payload, context) => {
  console.log(
    `${payload.user.name} (${payload.user.discordId}) voted! Weight: ${payload.vote.weight}`,
  );
});

webhook.on("serverVote", async (payload) => {
  console.log(
    `Server ${payload.server.name} received a vote from ${payload.user.discordId}`,
  );
});

webhook.on("test", async (payload) => {
  console.log("Test webhook received:", payload.message);
});

// Next.js App Router / Cloudflare Workers / Hono
export async function POST(request: Request) {
  return webhook.handleWebRequest(request);
}
```

### Express (`@discordbots/sdk/express`)

Mount before `express.json()`, or pair with `express.raw({ type: "application/json" })`:

```ts
import express from "express";
import { createExpressMiddleware } from "@discordbots/sdk/express";

const app = express();

app.post(
  "/webhook/discordbots",
  express.raw({ type: "application/json" }),
  createExpressMiddleware({
    secret: process.env.DISCORDBOTS_WEBHOOK_SECRET!,
    onBotVote: async (payload) => {
      console.log(`Vote from ${payload.user.discordId}`);
    },
  }),
);

app.listen(3000);
```

### Fastify (`@discordbots/sdk/fastify`)

Use `fastifyWebhookPlugin` (automatically preserves the raw JSON body in an encapsulated scope):

```ts
import Fastify from "fastify";
import { fastifyWebhookPlugin } from "@discordbots/sdk/fastify";

const app = Fastify();

app.register(fastifyWebhookPlugin, {
  path: "/webhook/discordbots",
  secret: process.env.DISCORDBOTS_WEBHOOK_SECRET!,
  onVote: async (payload) => {
    console.log(`Vote received from ${payload.user.discordId}`);
  },
});

await app.listen({ port: 3000 });
```

---

## Webhook Security

All webhook handlers verify `X-Webhook-Signature-256` (HMAC-SHA256) by default.

### Authorization header fallback

`WebhookHandlerOptions` accepts an `allowAuthorizationFallback` option (default: **`false`**). When set to `true`, requests that omit the HMAC signature header are accepted if they carry a matching `Authorization` header value instead. This is a **legacy compatibility mode** — the HMAC signature path is significantly more secure. Only enable this if your delivery source cannot send the signature header.

```ts
const webhook = new WebhookHandler({
  secret: process.env.DISCORDBOTS_WEBHOOK_SECRET!,
  allowAuthorizationFallback: true, // ⚠️ only for legacy integrations
});
```

### `DiscordBotsClient` alias

`DiscordBotsClient` is a stable alias for `DiscordBots`. Both names are interchangeable:

```ts
import { DiscordBotsClient } from "@discordbots/sdk";
const sdk = new DiscordBotsClient({ apiKey: "..." });
```

---

## Error Handling

```ts
import {
  DiscordBotsApiError,
  DiscordBotsError,
  RateLimitError,
  WebhookVerificationError,
} from "@discordbots/sdk";

try {
  await sdk.postStats({ serverCount: 100 });
} catch (err) {
  if (err instanceof RateLimitError) {
    console.error(
      `Rate limited! Retry after ${err.retryAfter}s (limit: ${err.limit})`,
    );
  } else if (err instanceof DiscordBotsApiError) {
    console.error(`API error ${err.status}: ${err.message}`);
  } else if (err instanceof DiscordBotsError) {
    console.error(`SDK error [${err.code}]: ${err.message}`);
  }
}
```
