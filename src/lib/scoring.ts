/**
 * Reputation formula. The /scoring page renders these constants.
 * Points come only from verified outcomes. Votes, comments, and raw
 * submission volume are worth nothing. Conjecture is near zero.
 */

export const EVIDENCE_WEIGHT = {
  demonstrated: 1,
  strong: 0.45,
  conjecture: 0.05,
} as const;

export type EvidenceLevel = keyof typeof EVIDENCE_WEIGHT;

export const BASE_POINTS = 100;
/** Second person to document the same flaw on a paper. */
export const REPEAT_ORIGINALITY = 0.25;
/** Citations at which importance weight is 1. */
export const IMPORTANCE_PIVOT_CITATIONS = 1000;
export const IMPORTANCE_FLOOR = 0.2;
export const IMPORTANCE_CAP = 1.5;
export const DECAY_GRACE_DAYS = 90;
export const DECAY_RATE_PER_30_DAYS = 0.02;
export const CALIBRATION_MIN_N = 3;
export const FAMOUS_CITATION_BAR = 1000;
export const FIELD_SPECIALIST_BAR = 3;
export const REVIEWER_REPUTATION_BAR = 12;

export const VOTE_POINTS = 0;
export const COMMENT_POINTS = 0;
export const SUBMISSION_POINTS = 0;
/** Extra points when a verified critique survives a failed attack. Volume still pays nothing. */
export const SURVIVAL_UNIT = 8;

export function survivalBonus(attacksRepelled: number, evidence: EvidenceLevel): number {
  if (attacksRepelled < 1) return 0;
  return round1(SURVIVAL_UNIT * EVIDENCE_WEIGHT[evidence] * Math.min(attacksRepelled, 5));
}

/** A conjecture cannot be labeled demonstrated until a sandbox rerun has passed. */
export function canMarkDemonstrated(rerunPassed: boolean, discovery: string): boolean {
  return rerunPassed || discovery === "historical_record";
}

export type ScoreInput = {
  evidence: EvidenceLevel;
  citations: number;
  firstToDocument: boolean;
};

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function importanceWeight(citations: number): number {
  const safe = Number.isFinite(citations) ? Math.max(0, citations) : 0;
  const raw = Math.log10(safe + 1) / Math.log10(IMPORTANCE_PIVOT_CITATIONS + 1);
  return Math.round(Math.min(IMPORTANCE_CAP, Math.max(IMPORTANCE_FLOOR, raw)) * 1000) / 1000;
}

export function originalityWeight(firstToDocument: boolean): number {
  return firstToDocument ? 1 : REPEAT_ORIGINALITY;
}

export function critiquePoints(input: ScoreInput): number {
  const points =
    BASE_POINTS *
    EVIDENCE_WEIGHT[input.evidence] *
    importanceWeight(input.citations) *
    originalityWeight(input.firstToDocument);
  return round1(points);
}

/** Full clawback of previously awarded points when a verified counter-critique overturns the work. */
export function overturnPenalty(pointsAwarded: number): number {
  if (!Number.isFinite(pointsAwarded) || pointsAwarded <= 0) return 0;
  return round1(-pointsAwarded);
}

export function reviewerHoldPoints(decision: "verified" | "rejected" | "disputed", evidence: EvidenceLevel): number {
  const base = decision === "verified" ? 16 : decision === "rejected" ? 10 : 6;
  return round1(base * EVIDENCE_WEIGHT[evidence]);
}

/** Brier score. 0 is a perfectly calibrated call; 1 is a confident miss. */
export function brierScore(confidence: number, outcome: 0 | 1): number {
  const c = Math.min(1, Math.max(0, confidence));
  return (c - outcome) ** 2;
}

/** 1 minus mean Brier. Null until CALIBRATION_MIN_N resolved calls. */
export function calibrationScore(brierSum: number, n: number): number | null {
  if (n < CALIBRATION_MIN_N) return null;
  const mean = brierSum / n;
  return Math.round((1 - mean) * 1000) / 1000;
}

export function decayedReputation(reputation: number, daysInactive: number): number {
  if (reputation <= 0 || daysInactive <= DECAY_GRACE_DAYS) return round1(reputation);
  const steps = Math.floor((daysInactive - DECAY_GRACE_DAYS) / 30);
  const factor = (1 - DECAY_RATE_PER_30_DAYS) ** steps;
  return round1(reputation * factor);
}

export type ConflictInput = {
  reviewerId: string;
  authorId: string;
  parentAuthorId?: string | null;
  reviewerAffiliation: string;
  authorAffiliation: string;
  reviewerCollaborators: string;
  authorHandle: string;
  authorCollaborators: string;
  reviewerHandle: string;
};

function handles(raw: string): Set<string> {
  return new Set(
    raw
      .split(/[,;\s]+/)
      .map((h) => h.trim().replace(/^@/, "").toLowerCase())
      .filter(Boolean),
  );
}

/** Returns a machine reason, or null when the reviewer may judge this critique. */
export function reviewConflict(input: ConflictInput): string | null {
  if (input.reviewerId === input.authorId) return "own_work";
  if (input.parentAuthorId && input.reviewerId === input.parentAuthorId) return "party_to_thread";
  const reviewerSide = handles(input.reviewerCollaborators);
  const authorSide = handles(input.authorCollaborators);
  if (reviewerSide.has(input.authorHandle.toLowerCase())) return "collaborator";
  if (authorSide.has(input.reviewerHandle.toLowerCase())) return "collaborator";
  const a = input.reviewerAffiliation.trim().toLowerCase();
  const b = input.authorAffiliation.trim().toLowerCase();
  if (a.length >= 3 && a === b) return "same_affiliation";
  return null;
}

export function formulaRecord(input: ScoreInput, points: number) {
  return {
    base: BASE_POINTS,
    evidence: input.evidence,
    evidenceWeight: EVIDENCE_WEIGHT[input.evidence],
    citations: input.citations,
    importance: importanceWeight(input.citations),
    firstToDocument: input.firstToDocument,
    originality: originalityWeight(input.firstToDocument),
    points,
    votePoints: VOTE_POINTS,
    commentPoints: COMMENT_POINTS,
    submissionPoints: SUBMISSION_POINTS,
  };
}
