import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Db } from "../db/index";
import { mapCatalogWork, paperScrutiny, type CatalogWork } from "./map";

const samplePath = path.join(path.dirname(fileURLToPath(import.meta.url)), "sample-raw.json");

export async function upsertCatalogWork(db: Db, work: CatalogWork, nowIso: string) {
  await db.run(
    `INSERT INTO catalog_works (
      openalex_id, doi, title, year, language, journal, domain_name, field_name, field_id, subfield,
      topic_name, topic_id, country, institution, citation_count, is_oa, oa_status, oa_url, repro_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(openalex_id) DO UPDATE SET
      doi = excluded.doi, title = excluded.title, year = excluded.year, language = excluded.language,
      journal = excluded.journal, domain_name = excluded.domain_name, field_name = excluded.field_name,
      field_id = excluded.field_id, subfield = excluded.subfield, topic_name = excluded.topic_name,
      topic_id = excluded.topic_id, country = excluded.country, institution = excluded.institution,
      citation_count = excluded.citation_count, is_oa = excluded.is_oa, oa_status = excluded.oa_status,
      oa_url = excluded.oa_url, repro_json = excluded.repro_json, updated_at = excluded.updated_at`,
    [
      work.openalexId,
      work.doi,
      work.title,
      work.year,
      work.language,
      work.journal,
      work.domain,
      work.field,
      work.fieldId,
      work.subfield,
      work.topic,
      work.topicId,
      work.country,
      work.institution,
      work.citationCount,
      work.isOa ? 1 : 0,
      work.oaStatus,
      work.oaUrl,
      JSON.stringify(work.reproLinks),
      nowIso,
    ],
  );
}

export function loadSampleWorks(): CatalogWork[] {
  const raw = JSON.parse(readFileSync(samplePath, "utf8")) as unknown[];
  return raw.map((row) => mapCatalogWork(row as never)).filter((work): work is CatalogWork => Boolean(work));
}

export async function ingestSample(db: Db, now = new Date()): Promise<number> {
  const works = loadSampleWorks();
  const nowIso = now.toISOString();
  for (const work of works) await upsertCatalogWork(db, work, nowIso);
  await refreshScrutiny(db);
  await db.run(
    "INSERT INTO catalog_sync (id, source, note, works_seen, finished_at) VALUES (?, 'openalex-api-sample', ?, ?, ?)",
    [
      `sample-${nowIso}`,
      "Most-cited works in economics, medicine, and physics. A stand-in for the CC0 snapshot, not the full corpus.",
      works.length,
      nowIso,
    ],
  );
  return works.length;
}

export async function refreshScrutiny(db: Db) {
  const critiques = await db.all<{ doi: string; status: string; attacks: number }>(
    `SELECT lower(p.doi) AS doi, c.status AS status, COALESCE(p.attacks_survived, 0) AS attacks
     FROM critiques c JOIN papers p ON p.id = c.paper_id WHERE p.doi IS NOT NULL AND c.kind != 'author_reply'`,
  );
  const byDoi = new Map<string, { statuses: string[]; attacks: number }>();
  for (const row of critiques) {
    const bucket = byDoi.get(row.doi) ?? { statuses: [], attacks: 0 };
    bucket.statuses.push(row.status);
    bucket.attacks = Math.max(bucket.attacks, Number(row.attacks) || 0);
    byDoi.set(row.doi, bucket);
  }
  const works = await db.all<{ openalex_id: string; doi: string | null }>("SELECT openalex_id, doi FROM catalog_works");
  for (const work of works) {
    const bucket = work.doi ? byDoi.get(work.doi.toLowerCase()) : undefined;
    const scrutiny = paperScrutiny({
      critiqueStatuses: bucket?.statuses ?? [],
      attacksSurvived: bucket?.attacks ?? 0,
      notNew: (bucket?.statuses ?? []).includes("non_original"),
    });
    await db.run("UPDATE catalog_works SET scrutiny = ?, attacks_survived = ? WHERE openalex_id = ?", [
      scrutiny.status,
      scrutiny.survived,
      work.openalex_id,
    ]);
  }
}
