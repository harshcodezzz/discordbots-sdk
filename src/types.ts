export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface RateLimitInfo {
  limit?: number;
  remaining?: number;
  reset?: number;
  retryAfter?: number;
}

export interface BotOwner {
  id: string;
  name: string;
  discordId: string;
  avatar: string | null;
}

export interface BotCategory {
  id: string;
  name: string;
  slug: string;
}

export interface BotProfile {
  id: string;
  clientId: string;
  name: string;
  avatar: string | null;
  avatarUrl: string | null;
  prefix: string | null;
  shortDesc: string | null;
  serverCount: number;
  shardCount: number;
  isApproved: boolean;
  isCertified: boolean;
  isFeatured: boolean;
  owner: BotOwner;
  categories: BotCategory[];
}

export interface BotVoteStats {
  total: number;
  weekly: number;
  monthly: number;
  today: number;
}

export interface BotCommand {
  name: string;
  description: string;
  category?: string;
  usage?: string;
}

export interface BotProfileData {
  bot: BotProfile;
  votes: BotVoteStats;
  commands: BotCommand[];
}

export interface SyncCommandsResult {
  botId: string;
  clientId: string;
  count: number;
  updatedAt: string;
  commands: BotCommand[];
}

export interface VoteCheckResult {
  discordId: string;
  userId: string;
  username: string;
  hasVoted: boolean;
  voted: 0 | 1;
  canVote: boolean;
  lastVoteAt: string | null;
  voteWeight?: number;
  expiresAt: string | null;
  remainingMs: number;
  userTotalVotes: number;
}

export interface UpdateStatsInput {
  serverCount: number;
  shardCount?: number;
}

export interface UpdateStatsResult {
  botId: string;
  clientId: string;
  name: string;
  serverCount: number;
  shardCount: number;
  updatedAt: string;
}

export interface HeartbeatResult {
  discordbotId: string;
  status: string;
}

export interface HeartbeatOptions {
  intervalMs?: number;
  sendOnStart?: boolean;
  onHeartbeat?: (result: HeartbeatResult) => void;
  onError?: (error: unknown) => void;
}

export interface HeartbeatHandle {
  readonly isRunning: boolean;
  stop(): void;
  sendNow(): Promise<HeartbeatResult>;
}

export interface HeartbeatResult {
  discordbotId: string;
  status: string;
}

export interface HeartbeatOptions {
  intervalMs?: number;
  sendOnStart?: boolean;
  onHeartbeat?: (result: HeartbeatResult) => void;
  onError?: (error: unknown) => void;
}

export interface HeartbeatHandle {
  readonly isRunning: boolean;
  stop(): void;
  sendNow(): Promise<HeartbeatResult>;
}

export interface DirectoryListOptions {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  sort?: string;
  certified?: boolean;
  featured?: boolean;
}

export interface PaginatedDirectoryResponse<T> {
  items: T[];
  total?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
}

export interface PublicBot {
  id: string;
  clientId: string;
  name: string;
  avatar: string | null;
  avatarUrl?: string | null;
  prefix?: string | null;
  shortDesc?: string | null;
  longDesc?: string | null;
  serverCount: number;
  shardCount?: number;
  votesCount?: number;
  weeklyVotes?: number;
  monthlyVotes?: number;
  isApproved?: boolean;
  isCertified?: boolean;
  isFeatured?: boolean;
  inviteUrl?: string | null;
  supportServer?: string | null;
  website?: string | null;
  github?: string | null;
  owner?: BotOwner;
  categories?: BotCategory[];
  tags?: string[];
  [key: string]: unknown;
}

export interface PublicServer {
  id: string;
  guildId: string;
  name: string;
  icon?: string | null;
  iconUrl?: string | null;
  shortDesc?: string | null;
  longDesc?: string | null;
  memberCount?: number;
  votesCount?: number;
  weeklyVotes?: number;
  monthlyVotes?: number;
  inviteUrl?: string | null;
  categories?: BotCategory[];
  tags?: string[];
  [key: string]: unknown;
}

export interface DiscordJsCommandLike {
  name: string;
  description?: string;
  type?: number;
}

export interface DiscordJsClientLike {
  user?: {
    id: string;
    username?: string;
  } | null;
  guilds: {
    cache: {
      size: number;
    };
  };
  shard?: {
    count: number | null;
    ids?: number[];
    fetchClientValues?: (prop: string) => Promise<unknown[]>;
  } | null;
  ws?: {
    shards?: {
      size: number;
    };
  };
  application?: {
    commands?: {
      cache?: {
        values(): Iterable<DiscordJsCommandLike>;
      };
      fetch?: () => Promise<{
        values(): Iterable<DiscordJsCommandLike>;
      }>;
    } | null;
  } | null;
  isReady?: () => boolean;
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  once?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  off?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => unknown;
}

export interface DiscordJsShardingManagerLike {
  fetchClientValues: (prop: string) => Promise<unknown[]>;
  shards?: {
    size: number;
  };
  totalShards?: number | "auto";
}

export interface AutoPosterOptions {
  intervalMs?: number;
  botId?: string;
  postOnStart?: boolean;
  onPosted?: (result: UpdateStatsResult, stats: UpdateStatsInput) => void;
  onError?: (error: unknown) => void;
}

export interface AutoPosterHandle {
  readonly isRunning: boolean;
  stop(): void;
  postNow(): Promise<UpdateStatsResult>;
}

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface DiscordBotsOptions {
  apiKey: string;
  botId?: string;
  client?: DiscordJsClientLike;
  baseUrl?: string;
  monitorBaseUrl?: string;
  publicBaseUrl?: string;
  authHeader?: "bearer" | "x-api-key";
  timeoutMs?: number;
  fetch?: FetchLike;
  userAgent?: string;
}

export interface PublicDirectoryOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: FetchLike;
}

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export type WebhookEventName = "VOTE" | "TEST";

export interface WebhookVoter {
  id: string;
  discordId: string;
  name: string;
  avatar: string;
}

export interface WebhookVoteInfo {
  id: string;
  weight: number;
  cooldownExpiresAt: string;
}

export interface WebhookBotTarget {
  id: string;
  clientId: string;
  name: string;
  votesCount: number;
  weeklyVotes: number;
  monthlyVotes: number;
}

export interface WebhookServerTarget {
  id: string;
  guildId: string;
  name: string;
  votesCount: number;
  weeklyVotes: number;
  monthlyVotes: number;
}

export interface BotVoteWebhookPayload {
  event: "VOTE";
  type: "BOT_VOTE";
  botId: string;
  bot: WebhookBotTarget;
  user: WebhookVoter;
  vote: WebhookVoteInfo;
  timestamp: string;
}

export interface ServerVoteWebhookPayload {
  event: "VOTE";
  type: "SERVER_VOTE";
  serverId: string;
  server: WebhookServerTarget;
  user: WebhookVoter;
  vote: WebhookVoteInfo;
  timestamp: string;
}

export interface TestWebhookPayload {
  event: "TEST";
  type: "BOT_TEST" | "SERVER_TEST";
  target: {
    id: string;
    name: string;
    type: "BOT" | "SERVER";
  };
  message: string;
  timestamp: string;
}

export type DiscordBotsWebhookPayload =
  | BotVoteWebhookPayload
  | ServerVoteWebhookPayload
  | TestWebhookPayload;

export type WebhookHeadersInput =
  | Headers
  | Record<string, string | string[] | undefined>;

export interface WebhookDeliveryContext {
  eventHeader?: string;
  deliveryId?: string;
  timestamp?: string;
  signature?: string;
  verifiedBy: "hmac-sha256" | "authorization";
}

export type WebhookListener<TPayload = DiscordBotsWebhookPayload> = (
  payload: TPayload,
  context: WebhookDeliveryContext,
) => void | Promise<void>;

export interface WebhookEventMap {
  vote: BotVoteWebhookPayload | ServerVoteWebhookPayload;
  botVote: BotVoteWebhookPayload;
  serverVote: ServerVoteWebhookPayload;
  test: TestWebhookPayload;
  any: DiscordBotsWebhookPayload;
}

export interface WebhookHandlerOptions {
  secret: string;
  maxTimestampAgeMs?: number | false;
  requireTimestamp?: boolean;
  allowAuthorizationFallback?: boolean;
  onVote?: WebhookListener<BotVoteWebhookPayload | ServerVoteWebhookPayload>;
  onBotVote?: WebhookListener<BotVoteWebhookPayload>;
  onServerVote?: WebhookListener<ServerVoteWebhookPayload>;
  onTest?: WebhookListener<TestWebhookPayload>;
  onError?: (error: unknown, payload?: DiscordBotsWebhookPayload) => void | Promise<void>;
}

export interface WebhookHandleResult {
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
  payload?: DiscordBotsWebhookPayload;
  context?: WebhookDeliveryContext;
}
