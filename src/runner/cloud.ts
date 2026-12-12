import type { ReproPackage, ReproRunner, RunResult } from "../lib/repro";

/**
 * Production runner. A Worker cannot execute untrusted Python.
 * The package is stored and the critique stays pending_sandbox.
 * `npm run sandbox` on a machine with Python is what moves it forward.
 * This result is not a pass and not a verification.
 */
export class CloudReproRunner implements ReproRunner {
  readonly name = "cloud-stub";

  async run(_pkg: ReproPackage): Promise<RunResult> {
    return {
      ok: false,
      deferred: true,
      reason: "pending_sandbox",
      logs: "Python was not executed. The submission stays pending_sandbox until the external sandbox runner reproduces it. This is not a verification.",
    };
  }
}
