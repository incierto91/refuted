import { sha256Hex, shortId } from "./text";

export const SHARDS = 64;
/** MVP reviews every package that passes the machine. High-impact claims stay at 100% even if this drops. */
export const REVIEW_SAMPLE_RATE = 1;
export const HIGH_IMPACT_CITATIONS = 1000;

export function shardOf(id: string, shards = SHARDS): number {
  let hash = 2166136261;
  for (const char of id) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % shards;
}

export function taskPriority(input: { citations: number; hasAbstract: boolean; hasClaim: boolean; openAccess: boolean }): {
  impact: number;
  tractability: number;
  dataAvailability: number;
  priority: number;
} {
  const impact = Math.round((Math.log10(Math.max(0, input.citations) + 1) / 4) * 1000) / 1000;
  const tractability = (input.hasAbstract ? 0.6 : 0.2) + (input.hasClaim ? 0.4 : 0);
  const dataAvailability = input.openAccess ? 1 : 0.35;
  const priority = Math.round(impact * tractability * dataAvailability * 1000) / 1000;
  return { impact, tractability, dataAvailability, priority };
}

export async function critiqueFingerprint(parts: {
  paperId: string;
  parentId?: string;
  claim: string;
  flaw: string;
  original: string;
  corrected: string;
}): Promise<string> {
  const claim = parts.claim.toLowerCase().replace(/\s+/g, " ").trim();
  return sha256Hex([parts.paperId, parts.parentId ?? "", claim, parts.flaw, parts.original.trim(), parts.corrected.trim()].join("|"));
}

export async function scriptCacheKey(paperId: string, script: string, data: string): Promise<string> {
  return sha256Hex(`${paperId}|${script}|${data}`);
}

export function needsHumanReview(citations: number, roll: number, rate = REVIEW_SAMPLE_RATE): boolean {
  if (citations >= HIGH_IMPACT_CITATIONS) return true;
  if (rate >= 1) return true;
  if (rate <= 0) return false;
  return roll < rate;
}

export type RunnerTier = "unlinked" | "member" | "reviewer" | "principal";

export function runnerTier(input: { orcid: string | null; isDemo: boolean; reputation: number }): RunnerTier {
  if (!input.orcid && !input.isDemo) return "unlinked";
  if (input.reputation >= 50) return "principal";
  if (input.reputation >= 12) return "reviewer";
  return "member";
}

/** Successful package runs allowed per UTC day. Cache hits on an identical script do not consume a full slot. */
export function dailyRunQuota(tier: RunnerTier): number {
  if (tier === "principal") return 200;
  if (tier === "reviewer") return 80;
  if (tier === "member") return 20;
  return 2;
}

/** Stake locked at submit. Slashed only for bad-faith outcomes, returned otherwise. */
export function stakeFor(reputation: number): number {
  if (reputation < 5) return 0;
  return Math.min(10, Math.round(reputation * 0.05 * 10) / 10);
}

export function burstAnomaly(identicalRecent: number): boolean {
  return identicalRecent >= 5;
}

export function collusionRing(reviewsOfAuthor: number, reviewsBack: number): boolean {
  return reviewsOfAuthor >= 3 && reviewsBack >= 3;
}

export function newAnomalyId(): string {
  return shortId();
}
