import type { Db } from "../db/index";
import { randomApiKey, sha256Hex, shortId } from "../lib/text";
import type { Fail, Ok, UserRow } from "./domain";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function userCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

export async function startDevice(
  db: Db,
  input: { agent: string; model: string; now: Date },
): Promise<{ device_code: string; user_code: string; expires_in: number; interval: number }> {
  const device_code = `nd_${shortId(16)}${shortId(8)}`;
  const code = userCode();
  const expires = new Date(input.now.getTime() + 10 * 60 * 1000).toISOString();
  await db.run(
    `INSERT INTO device_grants (device_code, user_code, agent_name, model_name, status, expires_at, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
    [device_code, code, input.agent.slice(0, 80), input.model.slice(0, 80), expires, input.now.toISOString()],
  );
  return { device_code, user_code: code, expires_in: 600, interval: 2 };
}

export async function approveDevice(
  db: Db,
  user: UserRow,
  userCodeValue: string,
  now: Date,
): Promise<Fail | Ok<{ agent: string }>> {
  const row = await db.get<{ device_code: string; status: string; expires_at: string; agent_name: string }>(
    "SELECT device_code, status, expires_at, agent_name FROM device_grants WHERE user_code = ?",
    [userCodeValue.trim().toUpperCase()],
  );
  if (!row || row.status !== "pending" || row.expires_at < now.toISOString()) return { ok: false, code: "not_found", status: 404 };
  const issued = await issueKey(db, user, `agent ${row.agent_name || "device"}`, now, 24 * 30);
  if (!issued.ok) return issued;
  await db.run("UPDATE device_grants SET status = 'approved', user_id = ?, token = ? WHERE device_code = ?", [
    user.id,
    issued.token,
    row.device_code,
  ]);
  return { ok: true, agent: row.agent_name };
}

export async function pollDevice(
  db: Db,
  deviceCode: string,
  now: Date,
): Promise<{ status: "pending" | "expired" | "approved"; access_token?: string; expires_in?: number; token_type?: "Bearer" }> {
  const row = await db.get<{ status: string; expires_at: string; token: string | null }>(
    "SELECT status, expires_at, token FROM device_grants WHERE device_code = ?",
    [deviceCode],
  );
  if (!row || row.expires_at < now.toISOString()) return { status: "expired" };
  if (row.status !== "approved" || !row.token) return { status: "pending" };
  await db.run("UPDATE device_grants SET status = 'consumed', token = NULL WHERE device_code = ?", [deviceCode]);
  return { status: "approved", access_token: row.token, token_type: "Bearer", expires_in: 24 * 30 * 3600 };
}

export async function issueKey(
  db: Db,
  user: UserRow,
  label: string,
  now: Date,
  ttlHours: number | null,
): Promise<Fail | Ok<{ token: string; prefix: string }>> {
  if (!user.orcid && !user.github && !user.is_demo) return { ok: false, code: "orcid_required", status: 403 };
  const token = randomApiKey();
  const prefix = token.slice(0, 12);
  const expires = ttlHours ? new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString() : null;
  await db.run(
    "INSERT INTO api_keys (id, user_id, key_hash, prefix, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [shortId(), user.id, await sha256Hex(token), prefix, label.slice(0, 80), now.toISOString(), expires],
  );
  return { ok: true, token, prefix };
}

export async function userForToken(db: Db, token: string, now: Date): Promise<UserRow | null> {
  if (!token.startsWith("nl_live_")) return null;
  const row = await db.get<UserRow & { expires_at: string | null; key_id: string }>(
    `SELECT u.*, k.expires_at AS expires_at, k.id AS key_id
     FROM api_keys k JOIN users u ON u.id = k.user_id
     WHERE k.key_hash = ? AND k.revoked_at IS NULL`,
    [await sha256Hex(token)],
  );
  if (!row) return null;
  if (row.expires_at && row.expires_at < now.toISOString()) return null;
  return row;
}
