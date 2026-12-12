import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { judgeRun, parseResultLine, type ReproPackage, type ReproRunner, type RunResult } from "../lib/repro";
import { judgeDiscovery } from "../lib/discovery";

const TIMEOUT_MS = 60_000;
const MAX_DATA_BYTES = 25 * 1024 * 1024; // 25 MiB per dataset file

const PINNED_IMAGES: Record<string, string> = {
  python3: "python:3.12-slim",
  r: "rocker/r-ver:4.4.1",
};

export function isSafeFilename(name: string): boolean {
  if (!name || name.length > 120) return false;
  if (name.includes("/") || name.includes("\\") || name.includes("..")) return false;
  return /^[A-Za-z0-9._-]+$/.test(name);
}

export function isPublicHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h.endsWith(".local") ||
      h.endsWith(".internal") ||
      /^127\./.test(h) ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^169\.254\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      h === "::1" ||
      h === "[::1]"
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function sandboxImage(runtime: "python3" | "r"): string {
  if (runtime === "python3" && process.env.REFUTED_PYTHON_IMAGE) return process.env.REFUTED_PYTHON_IMAGE;
  return PINNED_IMAGES[runtime] ?? PINNED_IMAGES.python3;
}

export function buildDockerArgs(opts: {
  containerName: string;
  workDir: string;
  runtime: "python3" | "r";
}): string[] {
  const image = sandboxImage(opts.runtime);
  const cmd = opts.runtime === "r"
    ? ["Rscript", "--vanilla", "/work/critique.R"]
    : ["python3", "-I", "-B", "/work/critique.py"];
  return [
    "run",
    "--rm",
    "--name", opts.containerName,
    "--network=none",
    "--read-only",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m",
    "--memory=512m",
    "--cpus=1",
    "--pids-limit=64",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--user", "65534:65534",
    "-e", "HOME=/tmp",
    "-e", "TMPDIR=/tmp",
    "-e", "PYTHONDONTWRITEBYTECODE=1",
    "-e", "OPENBLAS_NUM_THREADS=1",
    "-e", "OMP_NUM_THREADS=1",
    "-v", `${opts.workDir}:/work:ro`,
    "-w", "/work",
    image,
    ...cmd,
  ];
}

async function fetchVerifiedData(url: string, expectedSha256: string): Promise<{ ok: true; bytes: Buffer } | { ok: false; reason: string; detail: string }> {
  if (!isPublicHttpsUrl(url)) {
    return { ok: false, reason: "invalid_dataset_url", detail: `Refused non-public or non-HTTPS dataset URL: ${url}` };
  }
  const cleanHash = expectedSha256.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanHash)) {
    return { ok: false, reason: "missing_data_hash", detail: "Dataset URL requires a 64-char hex sha256." };
  }
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) {
    return { ok: false, reason: "dataset_fetch_failed", detail: `Dataset fetch returned HTTP ${res.status}` };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength > MAX_DATA_BYTES) {
    return { ok: false, reason: "dataset_too_large", detail: `Dataset exceeds ${MAX_DATA_BYTES} bytes` };
  }
  const actualHash = createHash("sha256").update(buf).digest("hex");
  if (actualHash !== cleanHash) {
    return { ok: false, reason: "data_hash_mismatch", detail: `SHA-256 mismatch: expected ${cleanHash}, got ${actualHash}` };
  }
  return { ok: true, bytes: buf };
}

/**
 * Hardened, critic-proof Docker sandbox runner.
 * - Downloads and SHA-256 verifies datasets BEFORE starting Docker.
 * - Executes untrusted agent scripts with --network=none, --read-only,
 *   --cap-drop=ALL, unprivileged UID 65534, strict CPU/RAM/PID caps, and zero secrets.
 */
export class DockerReproRunner implements ReproRunner {
  readonly name = "docker";

  async run(pkg: ReproPackage): Promise<RunResult> {
    const started = Date.now();
    const dir = await mkdtemp(path.join(tmpdir(), "refuted-docker-"));
    await chmod(dir, 0o755);
    const containerName = `refuted-sbx-${randomBytes(6).toString("hex")}`;
    try {
      const verifiedHashes: Record<string, string> = {};
      for (const file of pkg.data) {
        if (!isSafeFilename(file.filename)) {
          return { ok: false, reason: "invalid_filename", logs: `Unsafe filename: ${file.filename}`, durationMs: Date.now() - started };
        }
        const dest = path.join(dir, file.filename);
        if (file.url) {
          const fetched = await fetchVerifiedData(file.url, file.sha256 ?? "");
          if (!fetched.ok) {
            return { ok: false, reason: fetched.reason, logs: fetched.detail, durationMs: Date.now() - started };
          }
          await writeFile(dest, fetched.bytes);
          await chmod(dest, 0o444);
          verifiedHashes[file.filename] = (file.sha256 ?? "").toLowerCase();
        } else {
          const bytes = Buffer.from(file.content ?? "", "utf8");
          await writeFile(dest, bytes);
          await chmod(dest, 0o444);
          verifiedHashes[file.filename] = createHash("sha256").update(bytes).digest("hex");
        }
      }

      const runtime: "python3" | "r" = pkg.runtime === "r" ? "r" : "python3";
      const scriptFile = runtime === "r" ? "critique.R" : "critique.py";
      const scriptPath = path.join(dir, scriptFile);
      await writeFile(scriptPath, pkg.script, "utf8");
      await chmod(scriptPath, 0o444);

      const args = buildDockerArgs({ containerName, workDir: dir, runtime });
      const exec = await runDocker(args, containerName);
      const actual = parseResultLine(exec.stdout);
      const header = `[sandbox=docker image=${sandboxImage(runtime)} network=none hashes=${JSON.stringify(verifiedHashes)}]`;
      const logs = [header, exec.stdout, exec.stderr].filter(Boolean).join("\n").slice(0, 8000);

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
      const message = error instanceof Error ? error.message : "docker_runner_error";
      return { ok: false, deferred: true, reason: "runner_error", logs: message, durationMs: Date.now() - started };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

function runDocker(args: string[], containerName: string): Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn("docker", args, {
      env: { PATH: process.env.PATH ?? "/usr/bin:/bin" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
      spawn("docker", ["rm", "-f", containerName], { stdio: "ignore" });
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
