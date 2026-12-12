/** Human and pipeline status transitions. Votes never appear here. */

export const STATUSES = [
  "submitted",
  "awaiting_runner",
  "pending_sandbox",
  "misstated",
  "non_original",
  "rejected",
  "awaiting_red_team",
  "red_team_passed",
  "under_review",
  "verified",
  "disputed",
  "published",
] as const;

export type Status = (typeof STATUSES)[number];

export const FLAW_TYPES = [
  "data_error",
  "p_hacking",
  "robustness",
  "identification",
  "survivorship",
  "lookahead",
  "fat_tails",
  "arithmetic",
  "replication",
  "other",
] as const;

export type FlawType = (typeof FLAW_TYPES)[number];

export const EVIDENCE_LEVELS = ["demonstrated", "strong", "conjecture"] as const;

export const GRAVEYARD_STATUSES: Status[] = ["rejected", "misstated", "non_original"];

export const PUBLIC_COUNTER_STATUSES: Status[] = [
  "submitted",
  "awaiting_runner",
  "pending_sandbox",
  "awaiting_red_team",
  "red_team_passed",
  "under_review",
  "verified",
  "disputed",
  "rejected",
  "misstated",
  "non_original",
];

const HUMAN: Record<string, Status[]> = {
  awaiting_red_team: ["under_review", "rejected"],
  red_team_passed: ["under_review", "rejected"],
  under_review: ["verified", "disputed", "rejected"],
  disputed: ["under_review"],
  rejected: ["under_review"],
};

export function canHumanTransition(from: Status, to: Status): boolean {
  return (HUMAN[from] ?? []).includes(to);
}

/** Verification is only reachable from under_review, after the automated gates. */
export function assertReviewDecision(from: Status, to: Status): string | null {
  if (to !== "verified" && to !== "disputed" && to !== "rejected" && to !== "under_review") {
    return "bad_decision";
  }
  if (!canHumanTransition(from, to)) return "illegal_transition";
  return null;
}

export function isFlawType(value: string): value is FlawType {
  return (FLAW_TYPES as readonly string[]).includes(value);
}

export function isEvidenceLevel(value: string): value is (typeof EVIDENCE_LEVELS)[number] {
  return (EVIDENCE_LEVELS as readonly string[]).includes(value);
}
