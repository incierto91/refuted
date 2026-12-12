import { describe, expect, it } from "vitest";
import { LocalReproRunner } from "../src/runner/runners";
import { AGENT_EXAMPLE } from "../src/agent/protocol";

describe("local runner", () => {
  it("reproduces the starter package", async () => {
    const run = await new LocalReproRunner().run(AGENT_EXAMPLE.package);
    expect(run.ok).toBe(true);
    expect(run.original).toBeCloseTo(2);
    expect(run.corrected).toBeCloseTo(4);
  });
});
