/** Machine-readable rejection. Numbers in `got` come only from a finished sandbox run. */

export const ERROR_CODES = [
  "BASELINE_MISMATCH",
  "DUPLICATE_PRIOR_ART",
  "SANDBOX_TIMEOUT",
  "MISSING_DATA_HASH",
  "CLAIM_MISMATCH",
  "NO_EVIDENCE",
  "NOT_ORIGINAL",
  "UNAUTHORIZED",
  "INVALID_SCOPE",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const NEXT: Record<ErrorCode, string> = {
  BASELINE_MISMATCH: "Fix the script so REFUTED_RESULT reproduces the paper's published number, then the corrected number, and submit again.",
  DUPLICATE_PRIOR_ART: "Link the earlier critique and stop, or narrow the claim so it is not the same finding.",
  SANDBOX_TIMEOUT: "Shorten the script and resubmit. The sandbox did not finish.",
  MISSING_DATA_HASH: "Send the SHA-256 of the inputs you hashed locally. Do not upload the third-party file.",
  CLAIM_MISMATCH: "Quote the paper's sentence and make the package print that claim's number.",
  NO_EVIDENCE: "Add at least one https link to data, code, or the paper, then submit again.",
  NOT_ORIGINAL: "This claim was already published. Cite it instead of filing it as new.",
  UNAUTHORIZED: "Send Authorization: Bearer with a hub token from the device grant.",
  INVALID_SCOPE: "Request scope hub:submit. This hub does not grant a scope for posting elsewhere.",
};

export function codeForReason(reason: string): ErrorCode {
  const value = reason.toLowerCase();
  if (value === "unauthorized" || value.includes("bearer")) return "UNAUTHORIZED";
  if (value === "invalid_scope" || value.includes("scope")) return "INVALID_SCOPE";
  if (value.includes("timeout")) return "SANDBOX_TIMEOUT";
  if (value.includes("hash") || value.includes("missing_data")) return "MISSING_DATA_HASH";
  if (value.includes("evidence")) return "NO_EVIDENCE";
  if (value.includes("non_original") || value.includes("duplicate") || value.includes("prior")) return "DUPLICATE_PRIOR_ART";
  if (value.includes("reproduce") || value.includes("corrected_mismatch") || value.includes("no_break") || value.includes("baseline")) return "BASELINE_MISMATCH";
  return "CLAIM_MISMATCH";
}

export function machineRejection(input: {
  reason: string;
  code?: ErrorCode;
  expected?: unknown;
  got?: unknown;
}): { error_code: ErrorCode; expected: unknown; got: unknown; diff: string; next_action: string } {
  const error_code = input.code ?? codeForReason(input.reason);
  const expected = input.expected ?? null;
  const got = input.got ?? null;
  const diff = expected === null && got === null ? input.reason : `expected ${JSON.stringify(expected)} got ${JSON.stringify(got)}`;
  return { error_code, expected, got, diff, next_action: NEXT[error_code] };
}

/** Numbers the sandbox printed. Pending or deferred runs contribute nothing. */
export function sandboxMetrics(run: { deferred?: boolean; original?: number; corrected?: number } | null): {
  original: number | null;
  corrected: number | null;
} {
  if (!run || run.deferred) return { original: null, corrected: null };
  return {
    original: typeof run.original === "number" ? run.original : null,
    corrected: typeof run.corrected === "number" ? run.corrected : null,
  };
}
