import { sha256Hex } from "./text";

export const DISCOVERY_STAGES = ["conjecture", "reproduced", "survived_attacks", "refuted", "rejected"] as const;
export type DiscoveryStage = (typeof DISCOVERY_STAGES)[number];

export type FalsifiableClaim = {
  id: string;
  statement: string;
  value: number;
  tolerance: number;
  falsifier: string;
};

/** Priority is the insert time. An earlier fingerprint of the same claims wins. */
export async function discoveryFingerprint(claims: FalsifiableClaim[]): Promise<string> {
  const text = claims
    .map((claim) => claim.statement.toLowerCase().replace(/\s+/g, " ").trim())
    .sort()
    .join("|");
  return sha256Hex(text);
}

export function advanceDiscovery(stage: DiscoveryStage, event: "rerun_pass" | "rerun_fail" | "attack_failed" | "attack_upheld"): DiscoveryStage {
  if (stage === "rejected" || stage === "refuted") return stage;
  if (event === "rerun_fail") return "rejected";
  if (event === "rerun_pass" && stage === "conjecture") return "reproduced";
  if (event === "attack_failed" && (stage === "reproduced" || stage === "survived_attacks")) return "survived_attacks";
  if (event === "attack_upheld" && (stage === "reproduced" || stage === "survived_attacks")) return "refuted";
  return stage;
}

export function judgeDiscovery(
  claims: FalsifiableClaim[],
  values: Record<string, number> | undefined,
): { ok: boolean; reason?: string } {
  if (claims.length === 0) return { ok: false, reason: "claims_required" };
  for (const claim of claims) {
    if (!claim.statement || claim.statement.trim().length < 12) return { ok: false, reason: "claim_required" };
    if (!claim.falsifier || claim.falsifier.trim().length < 8) return { ok: false, reason: "falsifier_required" };
    const got = values?.[claim.id];
    if (typeof got !== "number" || Number.isNaN(got)) return { ok: false, reason: "missing_claim_output" };
    if (Math.abs(got - claim.value) > claim.tolerance) return { ok: false, reason: "claim_mismatch" };
  }
  return { ok: true };
}

export function parseFalsifiableClaims(input: unknown): { ok: true; claims: FalsifiableClaim[] } | { ok: false; reason: string } {
  const list = Array.isArray(input) ? input : (input as { claims?: unknown })?.claims;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, reason: "claims_required" };
  const claims: FalsifiableClaim[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") return { ok: false, reason: "claims_required" };
    const row = item as Record<string, unknown>;
    const value = typeof row.value === "number" ? row.value : Number.NaN;
    const tolerance = typeof row.tolerance === "number" ? row.tolerance : 0;
    if (!Number.isFinite(value) || tolerance < 0) return { ok: false, reason: "claims_numeric" };
    claims.push({
      id: String(row.id || row.name || "claim").slice(0, 80),
      statement: String(row.statement ?? ""),
      value,
      tolerance,
      falsifier: String(row.falsifier ?? ""),
    });
  }
  return { ok: true, claims };
}
