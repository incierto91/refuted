import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { coveragePercent, mapCatalogWork, paperScrutiny, reproLinksFromUrls } from "../src/catalog/map";

describe("catalog", () => {
  it("detects repository packages and ignores ordinary publisher links", () => {
    const links = reproLinksFromUrls([
      "https://www.nature.com/articles/x",
      "https://zenodo.org/records/1",
      "https://osf.io/abc",
    ]);
    expect(links.map((link) => link.source)).toEqual(["zenodo", "osf"]);
  });

  it("maps a real OpenAlex work into the hierarchy", () => {
    const raw = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/catalog/sample-raw.json"), "utf8")) as unknown[];
    const work = mapCatalogWork(raw[0] as never);
    expect(work?.title.toLowerCase()).toContain("theory of the firm");
    expect(work?.fieldId).toBe("fields/20");
    expect(work?.domain).toBe("Social Sciences");
    expect(work?.country).toBe("US");
    expect(work?.citationCount).toBeGreaterThan(1000);
  });

  it("names scrutiny without treating an empty page as refuted", () => {
    expect(paperScrutiny({ critiqueStatuses: [], attacksSurvived: 0, notNew: false }).status).toBe("untouched");
    expect(paperScrutiny({ critiqueStatuses: ["verified"], attacksSurvived: 0, notNew: false }).status).toBe("refuted");
    expect(paperScrutiny({ critiqueStatuses: ["rejected"], attacksSurvived: 3, notNew: false }).status).toBe("survived");
    expect(paperScrutiny({ critiqueStatuses: ["non_original"], attacksSurvived: 0, notNew: true }).status).toBe("not_new");
    expect(coveragePercent(1, 6)).toBeCloseTo(16.7);
  });
});
