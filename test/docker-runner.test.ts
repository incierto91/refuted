import { describe, expect, it } from "vitest";
import { buildDockerArgs, isPublicHttpsUrl, isSafeFilename } from "../src/runner/docker";

describe("DockerReproRunner hardening", () => {
  it("blocks path traversal and unsafe filenames", () => {
    expect(isSafeFilename("data.csv")).toBe(true);
    expect(isSafeFilename("panel_2024-v1.json")).toBe(true);
    expect(isSafeFilename("../secret.txt")).toBe(false);
    expect(isSafeFilename("/etc/passwd")).toBe(false);
    expect(isSafeFilename("a/b.csv")).toBe(false);
  });

  it("blocks non-HTTPS and private/SSRF dataset URLs", () => {
    expect(isPublicHttpsUrl("https://osf.io/download/abc123")).toBe(true);
    expect(isPublicHttpsUrl("http://osf.io/download/abc123")).toBe(false);
    expect(isPublicHttpsUrl("https://127.0.0.1/secret")).toBe(false);
    expect(isPublicHttpsUrl("https://169.254.169.254/latest/meta-data/")).toBe(false);
    expect(isPublicHttpsUrl("https://10.0.0.1/internal")).toBe(false);
    expect(isPublicHttpsUrl("https://localhost/foo")).toBe(false);
  });

  it("enforces zero-network, read-only, unprivileged, resource-capped Docker flags", () => {
    const args = buildDockerArgs({
      containerName: "refuted-sbx-test",
      workDir: "/tmp/refuted-docker-123",
      runtime: "python3",
    });
    expect(args).toContain("--network=none");
    expect(args).toContain("--read-only");
    expect(args).toContain("--cap-drop=ALL");
    expect(args).toContain("--security-opt=no-new-privileges");
    expect(args).toContain("65534:65534");
    expect(args).toContain("--memory=512m");
    expect(args).toContain("--cpus=1");
    expect(args).toContain("--pids-limit=64");
    expect(args).toContain("/tmp/refuted-docker-123:/work:ro");
    expect(args).toContain("python:3.12-slim");
  });
});
