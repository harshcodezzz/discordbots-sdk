import { DiscordBotsError } from "../core/errors.js";
import type {
  AutoPosterHandle,
  AutoPosterOptions,
  BotCommand,
  DiscordJsClientLike,
  DiscordJsCommandLike,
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
    const stats = extractDjsStats(client);
    const result = await postFn(stats, resolveBotId());
    lastPosted = { serverCount: stats.serverCount, shardCount: stats.shardCount };
    options.onPosted?.(result, stats);
    return result;
  };

  const checkAndPost = () => {
    const stats = extractDjsStats(client);
    if (!hasChanged(stats)) {
      return;
    }
    void postFn(stats, resolveBotId())
      .then((result) => {
        lastPosted = { serverCount: stats.serverCount, shardCount: stats.shardCount };
        options.onPosted?.(result, stats);
      })
      .catch((err) => {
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
      remove.call(client, "ready", onReady);
      remove.call(client, "clientReady", onReady);
    }
  };

  const isAlreadyReady =
    typeof client.isReady === "function" ? client.isReady() : Boolean(client.user?.id);

  if (isAlreadyReady) {
    startInterval();
  } else if (typeof client.once === "function") {
    client.once("ready", onReady);
    client.once("clientReady", onReady);
  } else if (typeof client.on === "function") {
    client.on("ready", onReady);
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
