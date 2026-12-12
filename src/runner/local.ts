import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { judgeRun, parseResultLine, type ReproPackage, type ReproRunner, type RunResult } from "../lib/repro";
import { judgeDiscovery } from "../lib/discovery";

const TIMEOUT_MS = 8000;

/** Dev and the external sandbox only. Do not import this from the Worker. */
export class LocalReproRunner implements ReproRunner {
  readonly name = "local";

  async run(pkg: ReproPackage): Promise<RunResult> {
    const started = Date.now();
    const dir = await mkdtemp(path.join(tmpdir(), "refuted-repro-"));
    try {
      for (const file of pkg.data) {
        if (file.url && !file.content) {
          return { ok: false, deferred: true, reason: "pending_sandbox", logs: `Input ${file.filename} is a URL plus SHA-256. It is not downloaded here.` };
        }
        await writeFile(path.join(dir, file.filename), file.content, { encoding: "utf8" });
      }
      if (pkg.runtime === "r") {
        return { ok: false, deferred: true, reason: "pending_sandbox", logs: "R packages run in the external sandbox image r-base:4.4-tidyverse, not in this process." };
      }
      await writeFile(path.join(dir, "critique.py"), pkg.script, { encoding: "utf8" });
      const exec = await runPython(dir);
      const actual = parseResultLine(exec.stdout);
      const logs = [exec.stdout, exec.stderr].filter(Boolean).join("\n").slice(0, 8000);
      if (exec.timedOut) {
        return { ok: false, reason: "timeout", logs, durationMs: Date.now() - started, ...actual };
      }
      if (exec.code !== 0) {
        return { ok: false, reason: "script_failed", logs, durationMs: Date.now() - started, ...actual };
      }
      const judged = pkg.mode === "discovery"
        ? judgeDiscovery(pkg.discoveryClaims ?? [], actual.values)
        : judgeRun(pkg.claims, actual);
      return {
        ok: judged.ok,
        reason: judged.reason,
        logs,
        durationMs: Date.now() - started,
        original: actual.original,
        corrected: actual.corrected,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "runner_error";
      if (/ENOENT|python/i.test(message)) {
        return { ok: false, deferred: true, reason: "python_missing", logs: message };
      }
      return { ok: false, deferred: true, reason: "runner_error", logs: message };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

function runPython(cwd: string): Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn("python3", ["-I", "-B", "critique.py"], {
      cwd,
      env: {
        PATH: process.env.PATH ?? "/usr/bin",
        LANG: "C.UTF-8",
        PYTHONDONTWRITEBYTECODE: "1",
        HOME: cwd,
        TMPDIR: cwd,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, TIMEOUT_MS);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      if (stdout.length < 40_000) stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 20_000) stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: 1, stdout, stderr: `${stderr}\n${error.message}`, timedOut });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}
