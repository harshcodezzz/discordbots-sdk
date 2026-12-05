import { DiscordBotsError } from "../core/errors.js";
import type {
  AutoPosterHandle,
  AutoPosterOptions,
  BotCommand,
  DiscordJsClientLike,
  DiscordJsCommandLike,
  DiscordJsShardingManagerLike,
  UpdateStatsInput,
  UpdateStatsResult,
} from "../types.js";

const DEFAULT_AUTO_POST_INTERVAL_MS = 60 * 1000;
const MIN_AUTO_POST_INTERVAL_MS = 60 * 1000;

export function isDiscordJsClient(value: unknown): value is DiscordJsClientLike {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const guilds = candidate.guilds as Record<string, unknown> | undefined;
  const cache = guilds?.cache as Record<string, unknown> | undefined;
  return typeof guilds === "object" && guilds !== null && typeof cache?.size === "number";
}

export function isDiscordJsShardingManager(
  value: unknown,
): value is DiscordJsShardingManagerLike {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return typeof candidate.fetchClientValues === "function";
}

function sumGuildCounts(values: unknown[]): number {
  let total = 0;
  for (const val of values) {
    if (typeof val === "number" && Number.isFinite(val)) {
      total += val;
    }
  }
  return total;
}

export function extractDjsStats(client: DiscordJsClientLike): UpdateStatsInput {
  if (!isDiscordJsClient(client)) {
    throw new DiscordBotsError(
      "Invalid discord.js client: expected `client.guilds.cache.size`.",
      "INVALID_DJS_CLIENT",
    );
  }

  const serverCount = client.guilds.cache.size;
  let shardCount: number | undefined;

  if (typeof client.shard?.count === "number" && client.shard.count >= 0) {
    shardCount = client.shard.count;
  } else if (typeof client.ws?.shards?.size === "number" && client.ws.shards.size > 0) {
    shardCount = client.ws.shards.size;
  }

  return shardCount !== undefined ? { serverCount, shardCount } : { serverCount };
}

export async function fetchDjsStats(
  client: DiscordJsClientLike | DiscordJsShardingManagerLike,
): Promise<UpdateStatsInput> {
  if (isDiscordJsShardingManager(client)) {
    const counts = await client.fetchClientValues("guilds.cache.size");
    const serverCount = sumGuildCounts(counts);
    const shardCount =
      typeof client.shards?.size === "number"
        ? client.shards.size
        : typeof client.totalShards === "number"
          ? client.totalShards
          : counts.length;
    return { serverCount, shardCount };
  }

  if (!isDiscordJsClient(client)) {
    throw new DiscordBotsError(
      "Invalid discord.js client or ShardingManager.",
      "INVALID_DJS_CLIENT",
    );
  }

  if (typeof client.shard?.fetchClientValues === "function") {
    const counts = await client.shard.fetchClientValues("guilds.cache.size");
    const serverCount = sumGuildCounts(counts);
    const shardCount =
      typeof client.shard.count === "number" && client.shard.count >= 0
        ? client.shard.count
        : counts.length;
    return { serverCount, shardCount };
  }

  return extractDjsStats(client);
}

export function extractDjsCommands(client: DiscordJsClientLike): BotCommand[] {
  const cache = client.application?.commands?.cache;
  if (!cache) {
    return [];
  }
  return mapDjsCommands(cache.values());
}

export async function fetchDjsCommands(client: DiscordJsClientLike): Promise<BotCommand[]> {
  const cached = extractDjsCommands(client);
  if (cached.length > 0) {
    return cached;
  }

  const fetcher = client.application?.commands?.fetch;
  if (typeof fetcher === "function") {
    const fetched = await fetcher.call(client.application!.commands);
    return mapDjsCommands(fetched.values());
  }

  return [];
}

function mapDjsCommands(commands: Iterable<DiscordJsCommandLike>): BotCommand[] {
  const result: BotCommand[] = [];
  for (const cmd of commands) {
    if (!cmd?.name) continue;
    result.push({
      name: cmd.name,
      description: cmd.description && cmd.description.trim().length > 0 ? cmd.description : cmd.name,
    });
  }
  return result;
}

export function startAutoPost(
  postFn: (stats: UpdateStatsInput, botId?: string) => Promise<UpdateStatsResult>,
  client: DiscordJsClientLike,
  options: AutoPosterOptions = {},
): AutoPosterHandle {
  if (!isDiscordJsClient(client)) {
    throw new DiscordBotsError(
      "Invalid discord.js client passed to startAutoPost.",
      "INVALID_DJS_CLIENT",
    );
  }

  const intervalMs = Math.max(
    options.intervalMs ?? DEFAULT_AUTO_POST_INTERVAL_MS,
    MIN_AUTO_POST_INTERVAL_MS,
  );
  const postOnStart = options.postOnStart ?? true;

  let running = true;
  let timer: ReturnType<typeof setInterval> | undefined;
  let readyTriggered = false;
  let lastPosted: UpdateStatsInput | null = null;

  const resolveBotId = (): string | undefined => options.botId ?? client.user?.id;

  const hasChanged = (stats: UpdateStatsInput): boolean =>
    lastPosted === null ||
    stats.serverCount !== lastPosted.serverCount ||
    stats.shardCount !== lastPosted.shardCount;

  const postNow = async (): Promise<UpdateStatsResult> => {
    const stats = await fetchDjsStats(client);
    const result = await postFn(stats, resolveBotId());
    lastPosted = { serverCount: stats.serverCount, shardCount: stats.shardCount };
    // FIX: route onPosted errors through onError to match checkAndPost behaviour.
    // Previously, a throwing onPosted in postNow produced an unhandled rejection,
    // while the same callback was silently swallowed in checkAndPost.
    try {
      options.onPosted?.(result, stats);
    } catch (err) {
      options.onError?.(err);
    }
    return result;
  };

  const checkAndPost = () => {
    void (async () => {
      const stats = await fetchDjsStats(client);
      if (!hasChanged(stats)) {
        return;
      }
      const result = await postFn(stats, resolveBotId());
      lastPosted = { serverCount: stats.serverCount, shardCount: stats.shardCount };
      options.onPosted?.(result, stats);
    })().catch((err) => {
      options.onError?.(err);
    });
  };

  const startInterval = () => {
    if (!running || timer !== undefined) return;
    if (postOnStart) {
      checkAndPost();
    }
    timer = setInterval(checkAndPost, intervalMs);
    if (typeof (timer as unknown as { unref?: () => void }).unref === "function") {
      (timer as unknown as { unref: () => void }).unref();
    }
  };

  const onReady = () => {
    if (readyTriggered || !running) return;
    readyTriggered = true;
    detachReadyListeners();
    startInterval();
  };

  const detachReadyListeners = () => {
    const remove = client.off ?? client.removeListener;
    if (typeof remove === "function") {
      remove.call(client, "clientReady", onReady);
    } else {
      // FIX: warn if the client doesn't expose off/removeListener — the listener
      // cannot be cleaned up and the closure will be retained indefinitely.
      if (typeof console !== "undefined") {
        console.warn(
          "[discordbots/sdk] autoPost: discord.js client does not implement `off` or " +
            "`removeListener`. The clientReady listener cannot be detached — " +
            "ensure the client exposes one of these methods to avoid memory leaks.",
        );
      }
    }
  };

  const isAlreadyReady =
    typeof client.isReady === "function" ? client.isReady() : Boolean(client.user?.id);

  if (isAlreadyReady) {
    startInterval();
  } else if (typeof client.once === "function") {
    client.once("clientReady", onReady);
  } else if (typeof client.on === "function") {
    client.on("clientReady", onReady);
  } else {
    startInterval();
  }

  return {
    get isRunning() {
      return running;
    },
    stop() {
      running = false;
      detachReadyListeners();
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    },
    postNow,
  };
}
