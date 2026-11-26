import { HttpClient } from "../core/http.js";
import type {
  BotCategory,
  DirectoryListOptions,
  PaginatedDirectoryResponse,
  PublicBot,
  PublicDirectoryOptions,
  PublicServer,
  RequestOptions,
} from "../types.js";

export const DEFAULT_PUBLIC_BASE_URL = "https://discordbots.in/api";

export class PublicDirectoryClient {
  private readonly http: HttpClient;

  constructor(options: PublicDirectoryOptions = {}) {
    this.http = new HttpClient({
      baseUrl: options.baseUrl ?? DEFAULT_PUBLIC_BASE_URL,
      timeoutMs: options.timeoutMs,
      fetch: options.fetch,
    });
  }

  public async getBots(
    options?: DirectoryListOptions,
    requestOptions?: RequestOptions,
  ): Promise<PaginatedDirectoryResponse<PublicBot>> {
    const raw = await this.http.get<unknown>("/bots", {
      ...requestOptions,
      query: toDirectoryQuery(options),
    });
    return normalizePaginated<PublicBot>(raw, "bots");
  }

  public async getBot(
    idOrClientId: string,
    requestOptions?: RequestOptions,
  ): Promise<PublicBot> {
    if (!idOrClientId) {
      throw new Error("idOrClientId is required");
    }
    const raw = await this.http.get<PublicBot | { bot: PublicBot }>(
      `/bots/${encodeURIComponent(idOrClientId)}`,
      requestOptions,
    );
    if (isRecord(raw) && "bot" in raw && isRecord(raw.bot)) {
      return raw.bot as PublicBot;
    }
    return raw as PublicBot;
  }

  public async getServers(
    options?: DirectoryListOptions,
    requestOptions?: RequestOptions,
  ): Promise<PaginatedDirectoryResponse<PublicServer>> {
    const raw = await this.http.get<unknown>("/servers", {
      ...requestOptions,
      query: toDirectoryQuery(options),
    });
    return normalizePaginated<PublicServer>(raw, "servers");
  }

  public async getServer(
    idOrGuildId: string,
    requestOptions?: RequestOptions,
  ): Promise<PublicServer> {
    if (!idOrGuildId) {
      throw new Error("idOrGuildId is required");
    }
    const raw = await this.http.get<PublicServer | { server: PublicServer }>(
      `/servers/${encodeURIComponent(idOrGuildId)}`,
      requestOptions,
    );
    if (isRecord(raw) && "server" in raw && isRecord(raw.server)) {
      return raw.server as PublicServer;
    }
    return raw as PublicServer;
  }

  public async getCategories(requestOptions?: RequestOptions): Promise<BotCategory[]> {
    const raw = await this.http.get<BotCategory[] | { categories: BotCategory[] }>(
      "/categories",
      requestOptions,
    );
    if (Array.isArray(raw)) {
      return raw;
    }
    if (isRecord(raw) && Array.isArray(raw.categories)) {
      return raw.categories as BotCategory[];
    }
    return [];
  }
}

function toDirectoryQuery(
  options?: DirectoryListOptions,
): Record<string, string | number | boolean | undefined> | undefined {
  if (!options) return undefined;
  return {
    page: options.page,
    limit: options.limit,
    search: options.search,
    category: options.category,
    sort: options.sort,
    certified: options.certified,
    featured: options.featured,
  };
}

function normalizePaginated<T>(
  raw: unknown,
  collectionKey: string,
): PaginatedDirectoryResponse<T> {
  if (Array.isArray(raw)) {
    return { items: raw as T[], total: raw.length };
  }
  if (isRecord(raw)) {
    const items = Array.isArray(raw.items)
      ? (raw.items as T[])
      : Array.isArray(raw[collectionKey])
        ? (raw[collectionKey] as T[])
        : [];
    return {
      items,
      total: typeof raw.total === "number" ? raw.total : undefined,
      page: typeof raw.page === "number" ? raw.page : undefined,
      limit: typeof raw.limit === "number" ? raw.limit : undefined,
      totalPages: typeof raw.totalPages === "number" ? raw.totalPages : undefined,
    };
  }
  return { items: [] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
