import type { Status } from "./status";

export type NumericClaim = { name: string; value: number; tolerance: number };

const RESULT_MARKERS = ["REFUTED_RESULT", "NULLIUS_RESULT"] as const;

export type ReproPackage = {
  kind: "script";
  runtime: "python3" | "r";
  image: string;
  script: string;
  data: { filename: string; content: string; url?: string; sha256?: string }[];
  claims: { original: NumericClaim; corrected: NumericClaim };
  mode?: "break" | "discovery";
  discoveryClaims?: { id: string; statement: string; value: number; tolerance: number; falsifier: string }[];
};

export type RunResult = {
  ok: boolean;
  deferred?: boolean;
  reason?: string;
  original?: number;
  corrected?: number;
  logs: string;
  durationMs?: number;
};

export interface ReproRunner {
  readonly name: string;
  run(pkg: ReproPackage): Promise<RunResult>;
}

const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const BANNED = /\b(subprocess|socket|urllib|requests|ctypes|pty|os\.system|eval\(|exec\(|__import__|shutil|pickle)\b/;
const ALLOWED_IMAGE = /^(python:3\.12-slim|r-base:4\.4-tidyverse)(@sha256:[a-f0-9]{64})?$/;

export function assertsABreak(claims: ReproPackage["claims"]): boolean {
  const gap = Math.abs(claims.original.value - claims.corrected.value);
  const tol = Math.max(claims.original.tolerance, claims.corrected.tolerance, 0);
  return gap > tol;
}

export function judgeRun(
  claims: ReproPackage["claims"],
  actual: { original?: number; corrected?: number },
): { ok: boolean; reason?: string } {
  if (!assertsABreak(claims)) return { ok: false, reason: "no_break" };
  if (typeof actual.original !== "number" || Number.isNaN(actual.original)) {
    return { ok: false, reason: "missing_original_output" };
  }
  if (Math.abs(actual.original - claims.original.value) > claims.original.tolerance) {
    return { ok: false, reason: "failed_to_reproduce_original" };
  }
  if (typeof actual.corrected !== "number" || Number.isNaN(actual.corrected)) {
    return { ok: false, reason: "missing_corrected_output" };
  }
  if (Math.abs(actual.corrected - claims.corrected.value) > claims.corrected.tolerance) {
    return { ok: false, reason: "corrected_mismatch" };
  }
  return { ok: true };
}

export function settleRun(run: RunResult, kind: "critique" | "counter"): { status: Status; rerun: 0 | 1; reason: string } {
  if (run.deferred && run.reason === "pending_sandbox") {
    return { status: "pending_sandbox", rerun: 0, reason: "pending_sandbox" };
  }
  if (run.deferred) return { status: "awaiting_runner", rerun: 0, reason: run.reason ?? "deferred" };
  if (!run.ok) return { status: "rejected", rerun: 0, reason: run.reason ?? "rerun_failed" };
  return { status: kind === "counter" ? "under_review" : "awaiting_red_team", rerun: 1, reason: "" };
}

export function parseResultLine(stdout: string): { original?: number; corrected?: number; values?: Record<string, number> } {
  const line = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .reverse()
    .find((l) => RESULT_MARKERS.some((marker) => l.startsWith(marker)));
  if (!line) return {};
  const marker = RESULT_MARKERS.find((item) => line.startsWith(item)) ?? "REFUTED_RESULT";
  const json = line.slice(marker.length).trim();
  try {
    const parsed = JSON.parse(json) as { original?: unknown; corrected?: unknown; values?: Record<string, unknown> };
    const values: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed.values ?? {})) {
      if (typeof value === "number") values[key] = value;
    }
    return {
      original: typeof parsed.original === "number" ? parsed.original : undefined,
      corrected: typeof parsed.corrected === "number" ? parsed.corrected : undefined,
      values,
    };
  } catch {
    return {};
  }
}

export function validatePackage(input: unknown): { ok: true; pkg: ReproPackage } | { ok: false; reason: string } {
  if (!input || typeof input !== "object") return { ok: false, reason: "package_required" };
  const raw = input as Record<string, unknown>;
  const runtime = raw.runtime === "r" ? "r" : "python3";
  if (raw.runtime && runtime === "python3" && raw.runtime !== "python3") return { ok: false, reason: "bad_runtime" };
  const script = typeof raw.script === "string" ? raw.script : "";
  if (script.trim().length < 10) return { ok: false, reason: "script_required" };
  if (script.length > 60_000) return { ok: false, reason: "script_too_large" };
  if (runtime === "python3" && BANNED.test(script)) return { ok: false, reason: "script_rejected" };
  const dataIn = Array.isArray(raw.data) ? raw.data : [];
  const data: { filename: string; content: string; url?: string; sha256?: string }[] = [];
  let bytes = 0;
  for (const item of dataIn) {
    if (!item || typeof item !== "object") return { ok: false, reason: "bad_data_file" };
    const row = item as { filename?: string; content?: string; url?: string; sha256?: string };
    const filename = String(row.filename ?? "");
    if (!FILE_NAME.test(filename)) return { ok: false, reason: "bad_data_filename" };
    if (row.url) {
      if (!/^https:\/\//.test(row.url) || !/^[a-f0-9]{64}$/i.test(String(row.sha256 ?? ""))) return { ok: false, reason: "missing_data_hash" };
      data.push({ filename, content: "", url: row.url, sha256: String(row.sha256).toLowerCase() });
      continue;
    }
    const content = String(row.content ?? "");
    bytes += content.length;
    if (bytes > 500_000) return { ok: false, reason: "data_too_large" };
    data.push({ filename, content });
  }
  const claims = raw.claims as { original?: NumericClaim; corrected?: NumericClaim } | undefined;
  const original = claims?.original;
  const corrected = claims?.corrected;
  if (!original || !corrected) return { ok: false, reason: "claims_required" };
  if (typeof original.value !== "number" || typeof corrected.value !== "number") {
    return { ok: false, reason: "claims_numeric" };
  }
  const tolO = typeof original.tolerance === "number" ? original.tolerance : 0;
  const tolC = typeof corrected.tolerance === "number" ? corrected.tolerance : 0;
  if (tolO < 0 || tolC < 0 || tolO > 1e6 || tolC > 1e6) return { ok: false, reason: "bad_tolerance" };
  const requested = typeof raw.image === "string" && raw.image.trim() ? raw.image.trim() : runtime === "r" ? "r-4.4-sci" : "python-3.12-sci";
  const image = requested === "python-3.12-sci" ? "python:3.12-slim" : requested === "r-4.4-sci" ? "r-base:4.4-tidyverse" : requested;
  if (!ALLOWED_IMAGE.test(image)) return { ok: false, reason: "bad_image" };
  const pkg: ReproPackage = {
    kind: "script",
    runtime,
    image,
    script,
    data,
    claims: {
      original: { name: String(original.name || "original").slice(0, 80), value: original.value, tolerance: tolO },
      corrected: { name: String(corrected.name || "corrected").slice(0, 80), value: corrected.value, tolerance: tolC },
    },
  };
  if (!assertsABreak(pkg.claims)) return { ok: false, reason: "no_break" };
  return { ok: true, pkg };
}
