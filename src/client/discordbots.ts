import { DiscordBotsError } from "../core/errors.js";
import { DEFAULT_API_BASE_URL, HttpClient } from "../core/http.js";
import type {
  AutoPosterHandle,
  AutoPosterOptions,
  BotCommand,
  BotProfileData,
  DiscordBotsOptions,
  DiscordJsClientLike,
  DiscordJsShardingManagerLike,
  RequestOptions,
  SyncCommandsResult,
  UpdateStatsInput,
  UpdateStatsResult,
  VoteCheckResult,
} from "../types.js";
import {
  fetchDjsCommands,
  fetchDjsStats,
  isDiscordJsClient,
  isDiscordJsShardingManager,
  startAutoPost,
} from "./djs.js";
import { PublicDirectoryClient } from "./public.js";

export class DiscordBots {
  private readonly http: HttpClient;
  private readonly defaultBotId?: string;
  private readonly djsClient?: DiscordJsClientLike;

  public readonly directory: PublicDirectoryClient;

  constructor(apiKeyOrOptions: string | DiscordBotsOptions) {
    const options: DiscordBotsOptions =
      typeof apiKeyOrOptions === "string" ? { apiKey: apiKeyOrOptions } : apiKeyOrOptions;

    if (!options?.apiKey || typeof options.apiKey !== "string") {
      throw new DiscordBotsError(
        "A valid DiscordBots.in Bot API key is required.",
        "MISSING_API_KEY",
      );
    }

    this.defaultBotId = options.botId;
    this.djsClient = options.client;

    this.http = new HttpClient({
      baseUrl: options.baseUrl ?? DEFAULT_API_BASE_URL,
      apiKey: options.apiKey,
      authHeader: options.authHeader ?? "bearer",
      timeoutMs: options.timeoutMs,
      fetch: options.fetch,
      userAgent: options.userAgent,
    });

    this.directory = new PublicDirectoryClient({
      baseUrl: options.publicBaseUrl,
      timeoutMs: options.timeoutMs,
      fetch: options.fetch,
    });
  }

  public get public(): PublicDirectoryClient {
    return this.directory;
  }

  private resolveBotId(botId?: string): string | undefined {
    return botId ?? this.defaultBotId ?? this.djsClient?.user?.id;
  }

  public getBot(botId?: string, options?: RequestOptions): Promise<BotProfileData> {
    const targetId = this.resolveBotId(botId);
    const path = targetId ? `/bots/${encodeURIComponent(targetId)}` : "/bots";
    return this.http.get<BotProfileData>(path, { ...options, requireAuth: true });
  }

  public getProfile(botId?: string, options?: RequestOptions): Promise<BotProfileData> {
    return this.getBot(botId, options);
  }

  public async syncCommands(
    commandsOrClient: BotCommand[] | DiscordJsClientLike,
    botId?: string,
    options?: RequestOptions,
  ): Promise<SyncCommandsResult> {
    let commands: BotCommand[];
    let inferredBotId = botId;

    if (isDiscordJsClient(commandsOrClient)) {
      commands = await fetchDjsCommands(commandsOrClient);
      inferredBotId = inferredBotId ?? commandsOrClient.user?.id;
    } else if (Array.isArray(commandsOrClient)) {
      commands = commandsOrClient;
    } else {
      throw new DiscordBotsError(
        "syncCommands requires an array of BotCommand objects or a discord.js Client.",
        "INVALID_ARGUMENT",
      );
    }

    const targetId = this.resolveBotId(inferredBotId);
    const path = targetId ? `/bots/${encodeURIComponent(targetId)}/commands` : "/bots/commands";
    return this.http.put<SyncCommandsResult>(path, commands, {
      ...options,
      requireAuth: true,
    });
  }

  public checkVote(
    discordId: string,
    botId?: string,
    options?: RequestOptions,
  ): Promise<VoteCheckResult> {
    if (!discordId || !/^\d{17,20}$/.test(discordId)) {
      throw new DiscordBotsError(
        "A valid Discord user snowflake ID (17-20 digits) is required.",
        "INVALID_DISCORD_ID",
      );
    }

    const targetId = this.resolveBotId(botId);
    const path = targetId
      ? `/bots/${encodeURIComponent(targetId)}/votes/${encodeURIComponent(discordId)}`
      : `/bots/votes/${encodeURIComponent(discordId)}`;

    return this.http.get<VoteCheckResult>(path, { ...options, requireAuth: true });
  }

  public async hasVoted(
    discordId: string,
    botId?: string,
    options?: RequestOptions,
  ): Promise<boolean> {
    const result = await this.checkVote(discordId, botId, options);
    return result.hasVoted;
  }

  public async postStats(
    statsOrClientOrCount?:
      | UpdateStatsInput
      | DiscordJsClientLike
      | DiscordJsShardingManagerLike
      | number,
    shardCountOrBotId?: number | string,
    botIdOrOptions?: string | RequestOptions,
    requestOptions?: RequestOptions,
  ): Promise<UpdateStatsResult> {
    let payload: UpdateStatsInput;
    let targetBotId: string | undefined;
    let reqOpts: RequestOptions | undefined = requestOptions;

    if (statsOrClientOrCount === undefined) {
      if (!this.djsClient) {
        throw new DiscordBotsError(
          "postStats() requires stats, a discord.js Client, or a `client` configured in DiscordBotsOptions.",
          "INVALID_ARGUMENT",
        );
      }
      payload = await fetchDjsStats(this.djsClient);
      targetBotId = this.resolveBotId();
    } else if (typeof statsOrClientOrCount === "number") {
      payload = {
        serverCount: statsOrClientOrCount,
        ...(typeof shardCountOrBotId === "number" ? { shardCount: shardCountOrBotId } : {}),
      };
      targetBotId = typeof botIdOrOptions === "string" ? botIdOrOptions : undefined;
      if (typeof botIdOrOptions === "object") reqOpts = botIdOrOptions;
    } else if (isDiscordJsShardingManager(statsOrClientOrCount)) {
      payload = await fetchDjsStats(statsOrClientOrCount);
      targetBotId = typeof shardCountOrBotId === "string" ? shardCountOrBotId : undefined;
      if (typeof botIdOrOptions === "object") reqOpts = botIdOrOptions;
    } else if (isDiscordJsClient(statsOrClientOrCount)) {
      payload = await fetchDjsStats(statsOrClientOrCount);
      targetBotId =
        typeof shardCountOrBotId === "string"
          ? shardCountOrBotId
          : statsOrClientOrCount.user?.id;
      if (typeof botIdOrOptions === "object") reqOpts = botIdOrOptions;
    } else {
      payload = statsOrClientOrCount;
      targetBotId = typeof shardCountOrBotId === "string" ? shardCountOrBotId : undefined;
      if (typeof botIdOrOptions === "object") reqOpts = botIdOrOptions;
    }

    if (!Number.isInteger(payload.serverCount) || payload.serverCount < 0) {
      throw new DiscordBotsError(
        "serverCount must be a non-negative integer.",
        "INVALID_STATS",
      );
    }
    if (
      payload.shardCount !== undefined &&
      (!Number.isInteger(payload.shardCount) || payload.shardCount < 0)
    ) {
      throw new DiscordBotsError(
        "shardCount must be a non-negative integer.",
        "INVALID_STATS",
      );
    }

    const resolvedId = this.resolveBotId(targetBotId);
    const path = resolvedId ? `/bots/${encodeURIComponent(resolvedId)}/stats` : "/bots/stats";
    return this.http.post<UpdateStatsResult>(path, payload, {
      ...reqOpts,
      requireAuth: true,
    });
  }

  public autoPost(
    clientOrOptions?: DiscordJsClientLike | AutoPosterOptions,
    options?: AutoPosterOptions,
  ): AutoPosterHandle {
    let targetClient: DiscordJsClientLike | undefined;
    let resolvedOptions: AutoPosterOptions | undefined = options;

    if (isDiscordJsClient(clientOrOptions)) {
      targetClient = clientOrOptions;
    } else {
      targetClient = this.djsClient;
      resolvedOptions = clientOrOptions ?? options;
    }

    if (!targetClient) {
      throw new DiscordBotsError(
        "autoPost requires a discord.js Client either as an argument or in DiscordBotsOptions.",
        "INVALID_DJS_CLIENT",
      );
    }

    return startAutoPost(
      (stats, botId) => this.postStats(stats, botId),
      targetClient,
      resolvedOptions,
    );
  }
}
