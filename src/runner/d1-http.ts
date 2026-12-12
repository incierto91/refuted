import type { Db } from "../db/index";

export type D1HttpConfig = {
  accountId: string;
  databaseId: string;
  apiToken: string;
};

type D1ApiResponse = {
  success: boolean;
  errors?: { code?: number; message?: string }[];
  result?: { results?: Record<string, unknown>[]; meta?: { changes?: number } }[];
};

/**
 * Minimal Db adapter over the Cloudflare D1 REST API so the external
 * GitHub Actions sandbox runner settles pending_sandbox rows directly
 * against production D1 without duplicating SQL or status logic.
 */
export class D1HttpDb implements Db {
  private readonly url: string;
  private readonly token: string;

  constructor(cfg: D1HttpConfig) {
    this.url = `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/d1/database/${cfg.databaseId}/query`;
    this.token = cfg.apiToken;
  }

  private async query(sql: string, params: unknown[] = []): Promise<{ results: Record<string, unknown>[]; changes: number }> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
    });
    if (!res.ok) {
      throw new Error(`D1 HTTP ${res.status}: ${await res.text()}`);
    }
    const body = (await res.json()) as D1ApiResponse;
    if (!body.success) {
      throw new Error(`D1 query failed: ${JSON.stringify(body.errors ?? body)}`);
    }
    const first = body.result?.[0];
    return {
      results: first?.results ?? [],
      changes: first?.meta?.changes ?? 0,
    };
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const out = await this.query(sql, params);
    return out.results as T[];
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const rows = await this.all<T>(sql, params);
    return rows[0];
  }

  async run(sql: string, params: unknown[] = []): Promise<void> {
    await this.query(sql, params);
  }

  async exec(sql: string): Promise<void> {
    await this.query(sql, []);
  }
}
