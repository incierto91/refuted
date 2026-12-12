import { describe, expect, it } from "vitest";
import {
  brierScore,
  calibrationScore,
  critiquePoints,
  decayedReputation,
  overturnPenalty,
  reviewConflict,
  reviewerHoldPoints,
  VOTE_POINTS,
} from "../src/lib/scoring";
import { buildThread } from "../src/lib/thread";
import { statementFidelity } from "../src/lib/fidelity";
import { judgeRun, validatePackage } from "../src/lib/repro";
import { canHumanTransition } from "../src/lib/status";
import { reconstructAbstract } from "../src/lib/openalex";
import { burstAnomaly, collusionRing, needsHumanReview, shardOf, stakeFor, taskPriority } from "../src/lib/scale";
import { canMarkDemonstrated, survivalBonus } from "../src/lib/scoring";

describe("scoring", () => {
  it("ranks demonstrated above strong above conjecture", () => {
    const base = { citations: 1000, firstToDocument: true };
    const demonstrated = critiquePoints({ ...base, evidence: "demonstrated" });
    const strong = critiquePoints({ ...base, evidence: "strong" });
    const conjecture = critiquePoints({ ...base, evidence: "conjecture" });
    expect(demonstrated).toBeGreaterThan(strong);
    expect(strong).toBeGreaterThan(conjecture);
    expect(conjecture).toBeLessThan(demonstrated * 0.1);
  });

  it("pays the first person more and famous papers more", () => {
    const first = critiquePoints({ evidence: "demonstrated", citations: 50, firstToDocument: true });
    const second = critiquePoints({ evidence: "demonstrated", citations: 50, firstToDocument: false });
    const famous = critiquePoints({ evidence: "demonstrated", citations: 5000, firstToDocument: true });
    expect(first).toBeGreaterThan(second);
    expect(famous).toBeGreaterThan(first);
  });

  it("claws back exactly the awarded points and ignores votes", () => {
    expect(overturnPenalty(12.5)).toBe(-12.5);
    expect(VOTE_POINTS).toBe(0);
    expect(reviewerHoldPoints("verified", "conjecture")).toBeLessThan(reviewerHoldPoints("verified", "demonstrated") / 10);
  });

  it("scores calibration and decay", () => {
    expect(brierScore(1, 1)).toBe(0);
    expect(brierScore(1, 0)).toBe(1);
    expect(calibrationScore(0, 2)).toBeNull();
    expect(calibrationScore(0.3, 3)).toBeCloseTo(0.9);
    expect(decayedReputation(100, 89)).toBe(100);
    expect(decayedReputation(100, 120)).toBe(98);
  });

  it("blocks self, collaborator, and same-lab review", () => {
    const base = {
      reviewerId: "r",
      authorId: "a",
      reviewerAffiliation: "Lab",
      authorAffiliation: "Other",
      reviewerCollaborators: "",
      authorCollaborators: "",
      reviewerHandle: "rev",
      authorHandle: "aut",
    };
    expect(reviewConflict({ ...base, reviewerId: "a" })).toBe("own_work");
    expect(reviewConflict({ ...base, reviewerCollaborators: "aut" })).toBe("collaborator");
    expect(reviewConflict({ ...base, authorAffiliation: "Lab" })).toBe("same_affiliation");
    expect(reviewConflict(base)).toBeNull();
  });
});

describe("gates", () => {
  it("refuses to verify straight from submitted", () => {
    expect(canHumanTransition("submitted", "verified")).toBe(false);
  });

  it("flags an unrelated claim and accepts a real overlap", () => {
    const corpus = "Above 90 percent of GDP, median growth rates fall by one percent and average growth falls considerably more.";
    expect(statementFidelity("dolphin songs predict the stock market every Tuesday", corpus).ok).toBe(false);
    expect(statementFidelity("Above 90 percent of GDP, median growth rates fall by one percent", corpus).ok).toBe(true);
  });

  it("keeps the thread hook under 280 characters and puts the link last", () => {
    const posts = buildThread({
      locale: "en",
      paperTitle: "Growth in a Time of Debt",
      claim: "Above 90 percent of GDP, average growth falls considerably more.",
      flawLabel: "data error",
      plain: "A spreadsheet error and odd weighting produced a mean of -0.1 percent instead of 2.2 percent.",
      original: "-0.1 percent",
      corrected: "2.2 percent",
      evidenceLevel: "Demonstrated",
      status: "verified",
      url: "https://example.org/c/abc",
    });
    expect(posts[0].length).toBeLessThanOrEqual(280);
    expect(posts.at(-1)).toContain("https://example.org/c/abc");
    expect(posts[0]).not.toContain("https://example.org/c/abc");
  });

  it("requires a real break and the original number first", () => {
    expect(judgeRun(
      { original: { name: "m", value: 2, tolerance: 0.01 }, corrected: { name: "m", value: 4, tolerance: 0.01 } },
      { original: 9, corrected: 4 },
    ).reason).toBe("failed_to_reproduce_original");
    expect(validatePackage({
      script: "print('REFUTED_RESULT {\"original\": 1, \"corrected\": 1}')",
      claims: { original: { value: 1, tolerance: 0.1 }, corrected: { value: 1, tolerance: 0.1 } },
    }).ok).toBe(false);
  });

  it("rebuilds an OpenAlex abstract", () => {
    expect(reconstructAbstract({ Hello: [0], world: [1] })).toBe("Hello world");
  });
});

describe("scale", () => {
  it("prioritizes cited, readable, open papers and shards stably", () => {
    const rich = taskPriority({ citations: 4000, hasAbstract: true, hasClaim: true, openAccess: true });
    const thin = taskPriority({ citations: 2, hasAbstract: false, hasClaim: false, openAccess: false });
    expect(rich.priority).toBeGreaterThan(thin.priority);
    expect(shardOf("paper-a")).toBe(shardOf("paper-a"));
    expect(shardOf("paper-a")).toBeGreaterThanOrEqual(0);
  });

  it("keeps human review on famous papers and stakes only after a reputation exists", () => {
    expect(needsHumanReview(5000, 0.99, 0.1)).toBe(true);
    expect(needsHumanReview(10, 0.5, 0.1)).toBe(false);
    expect(needsHumanReview(10, 0.05, 0.1)).toBe(true);
    expect(stakeFor(0)).toBe(0);
    expect(stakeFor(100)).toBeGreaterThan(0);
    expect(burstAnomaly(5)).toBe(true);
    expect(collusionRing(3, 3)).toBe(true);
    expect(collusionRing(3, 1)).toBe(false);
  });

  it("pays for surviving an attack and refuses a demonstrated label without a rerun", () => {
    expect(survivalBonus(0, "demonstrated")).toBe(0);
    expect(survivalBonus(2, "demonstrated")).toBeGreaterThan(survivalBonus(2, "conjecture"));
    expect(canMarkDemonstrated(false, "original")).toBe(false);
    expect(canMarkDemonstrated(true, "original")).toBe(true);
    expect(canMarkDemonstrated(false, "historical_record")).toBe(true);
  });
});
